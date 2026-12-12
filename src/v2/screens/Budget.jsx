import React, { useEffect, useMemo, useRef, useState } from 'react';
import { format, getDaysInMonth } from 'date-fns';
import { useApp } from '../../hooks/useAppContext';
import { getAvailableMonths, getTransactionsForMonth, getCategoryTotals } from '../../utils/helpers';
import { Link } from '../router';
import { BackLink, Ico, Note, Toast, WAVE } from '../ui/kit';
import { P } from '../ui/icons';
import { catLook } from '../lib/look';
import { money, moneyShort } from '../lib/finance';
import { categoryPace } from '../lib/pace';
import { PACE_ICON } from '../ui/pace';

// Monthly budgets per category. Limits repeat every month and are saved with
// the same setBudget call as the classic Budget Tracker; spending per category
// is the classic getCategoryTotals for the chosen month. Tapping a spending
// category opens its day-by-day pace (CategoryPace).

const BANG = 'M12 8v5M12 16.500v.01';
const LOOK = {
  ok: { status: 'On track', bg: '#DDF3EC', fg: '#075E46', bar: '#0D9488', icon: P.check, border: '#DCE8E5' },
  close: { status: 'Close', bg: '#FDF0D5', fg: '#7A4700', bar: '#D97706', icon: BANG, border: '#F0D597' },
  over: { status: 'Over', bg: '#FDE4DD', fg: '#9F3412', bar: '#C2410C', icon: BANG, border: '#F3C3B3' },
  none: { status: 'No budget', bg: '#EEF4F2', fg: '#37524E', bar: '#9DB2AD', icon: 'M6 12h12', border: '#DCE8E5' },
  income: { status: 'Income', bg: '#E2F5F0', fg: '#0B5A4F', bar: '#0D9488', icon: 'M12 4v16M6 14l6 6 6-6', border: '#DCE8E5' },
};
const clean = (v) => v.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1').replace(/^(\d*\.\d{0,2}).*$/, '$1');

export default function Budget() {
  const { transactions = [], currency, categories = [], budgets = {}, setBudget } = useApp();
  const now = new Date();
  const currentKey = `${now.getFullYear()}-${now.getMonth()}`;
  const m = (v) => money(v, currency);
  const ms = (v) => moneyShort(v, currency);
  const symbol = money(0, currency).replace(/[\d.,\s]/g, '') || '';

  // Months that have entries, plus this month even before anything is spent.
  const months = useMemo(() => {
    const list = getAvailableMonths(transactions);
    if (!list.some((x) => x.value === currentKey)) {
      const d = new Date();
      list.push({ year: d.getFullYear(), month: d.getMonth(), label: format(d, 'MMMM yyyy'), value: currentKey });
    }
    return list.sort((a, b) => b.year - a.year || b.month - a.month);
  }, [transactions, currentKey]);
  const [selected, setSelected] = useState(currentKey);
  const active = months.find((x) => x.value === selected) || months.find((x) => x.value === currentKey) || months[0];
  const monthName = format(new Date(active.year, active.month, 1), 'MMMM');
  const monthTx = useMemo(() => getTransactionsForMonth(transactions, active.year, active.month), [transactions, active.year, active.month]);
  const totals = useMemo(() => getCategoryTotals(monthTx), [monthTx]);

  // Every expense category, in the order the person keeps them, plus any other
  // category that already has a limit so no saved budget is ever hidden.
  const rows = useMemo(() => {
    const seen = new Set();
    const out = [];
    categories.forEach((c) => {
      if (!c || !c.name || seen.has(c.name)) return;
      const kind = c.type || 'expense';
      const budget = Number(budgets[c.name]) || 0;
      if (kind !== 'expense' && budget <= 0) return;
      seen.add(c.name);
      const spent = totals[c.name] || 0;
      const pct = budget > 0 ? (spent / budget) * 100 : 0;
      let state = budget <= 0 ? 'none' : pct >= 100 ? 'over' : pct >= 80 ? 'close' : 'ok';
      if (kind !== 'expense') state = 'income';
      out.push({ name: c.name, kind, budget, spent, pct, state });
    });
    return out;
  }, [categories, budgets, totals]);

  const spending = rows.filter((r) => r.kind === 'expense');
  const totalBudget = spending.reduce((s, r) => s + r.budget, 0);
  const totalSpent = spending.reduce((s, r) => s + r.spent, 0);
  const remain = totalBudget - totalSpent;
  const overall = totalBudget > 0 ? (totalSpent / totalBudget) * 100 : 0;
  const okCount = spending.filter((r) => r.state === 'ok').length;
  const careCount = spending.filter((r) => r.state === 'close' || r.state === 'over').length;
  const isCurrent = active.value === currentKey;
  const isFuture = new Date(active.year, active.month, 1) > now;
  const left = getDaysInMonth(now) - now.getDate() + 1;
  // Share of this month gone by the end of today: where an even pace would be.
  const monthGone = now.getDate() / getDaysInMonth(now);

  // Spending categories that went over a daily limit today (best month,
  // budget or highest month), worked out the same way as on the pace screen.
  const todayAlerts = useMemo(() => {
    const out = {};
    if (!isCurrent) return out;
    rows.forEach((r) => {
      if (r.kind !== 'expense') return;
      const p = categoryPace({ transactions, name: r.name, year: active.year, month: active.month, budget: r.budget });
      const T = p.todayLimits;
      if (!T || (T.tone !== 'warn' && T.tone !== 'alert')) return;
      const over = T.rows.filter((x) => T.spend > x.limit + 0.005);
      const worst = over[over.length - 1];
      let goal = 'daily budget limit';
      if (worst.key === 'best') goal = `limit to ${p.onlyMonth ? 'stay below' : 'beat'} ${worst.month.label}`;
      if (worst.key === 'highest') goal = `limit to stay below ${worst.month.label}`;
      out[r.name] = { tone: T.tone, key: worst.key, spend: T.spend, limit: worst.limit, over: over.length, of: T.rows.length, text: `Today ${ms(T.spend)} · over the ${ms(worst.limit)} ${goal}` };
    });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, transactions, active.year, active.month, isCurrent, currency]);
  const daysText = isCurrent ? `${left} day${left === 1 ? '' : 's'} left` : isFuture ? 'Not started' : 'Month closed';

  let subline = 'Set limits to stay on track';
  if (totalBudget > 0) subline = remain >= 0 ? `${ms(remain)} left for ${monthName}` : `${ms(-remain)} over in ${monthName}`;

  // Inline editing of one category's limit.
  const [edit, setEdit] = useState(null);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);
  useEffect(() => () => clearTimeout(toastTimer.current), []);
  const say = (title, detail) => {
    clearTimeout(toastTimer.current);
    setToast({ title, detail, at: Date.now() });
    toastTimer.current = setTimeout(() => setToast(null), 4000);
  };
  const toggleEdit = (r) => {
    setError('');
    if (edit === r.name) { setEdit(null); return; }
    setEdit(r.name);
    setDraft(r.budget > 0 ? String(r.budget) : '');
  };
  const save = async (r) => {
    const amount = parseFloat(draft);
    if (draft.trim() === '' || Number.isNaN(amount) || amount < 0) { setError('Enter an amount, or 0 to remove the limit.'); return; }
    setSaving(true); setError('');
    try {
      await setBudget(r.name, amount);
      setEdit(null);
      say(amount > 0 ? 'Budget saved' : 'Limit removed', amount > 0 ? `${r.name} · ${m(amount)} a month` : `${r.name} has no limit now`);
    } catch (err) {
      console.error('Spentro: budget save failed', err);
      setError("Couldn't save the budget. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div className="sp-topbar">
        <BackLink to="/menu" label="Back to all features" />
        <div style={{ display: 'flex', gap: 8, minWidth: 0 }}>
          <Link to="/smart-budget" className="sp-btn sp-btn-ghost sp-btn-sm" style={{ height: 46, padding: '0 16px' }}><Ico d={P.sparkle} size={16} stroke={2.2} color="#0F766E" />Suggest</Link>
          <label style={{ position: 'relative', height: 46, padding: '0 14px 0 16px', borderRadius: 999, background: '#FFFFFF', border: '1px solid #DCE8E5', display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap' }}>
            {format(new Date(active.year, active.month, 1), 'MMM yyyy')}
            <Ico d={P.down} size={14} stroke={2.4} />
            <select aria-label="Month" value={active.value} onChange={(e) => { setSelected(e.target.value); setEdit(null); }} style={{ position: 'absolute', inset: 0, width: '100%', opacity: 0, cursor: 'pointer' }}>
              {months.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}
            </select>
          </label>
        </div>
      </div>
      <header className="sp-rise" style={{ padding: '10px 24px 0', fontFamily: 'var(--sp-display)', letterSpacing: '-0.025em' }}>
        <h1 style={{ margin: 0, fontSize: 34, fontWeight: 600 }}>Budget</h1>
        <p style={{ margin: 0, fontSize: 20, color: '#6B807C' }}>{subline}</p>
      </header>

      <section className="sp-hero sp-rise sp-d1" aria-label="Budget summary">
        <img className="sp-wave" src={WAVE} alt="" />
        <div style={{ padding: '0 12px' }}>
          <div style={{ fontSize: 12, color: '#C6EEE4' }}>{totalBudget > 0 ? `Spent of ${ms(totalBudget)}` : `Spent in ${monthName}`}</div>
          <div style={{ fontFamily: 'var(--sp-display)', fontSize: 46, lineHeight: 1.1, fontWeight: 600, letterSpacing: '-0.04em', whiteSpace: 'nowrap' }}>{ms(totalSpent)}</div>
          {totalBudget > 0 ? (
            <>
              <div role="img" aria-label={`${overall.toFixed(0)} percent of the total budget used`} style={{ marginTop: 14, height: 12, borderRadius: 6, background: 'rgba(255,255,255,.18)', overflow: 'hidden' }}>
                <span className="sp-fillx" style={{ display: 'block', height: '100%', width: `${Math.min(100, overall)}%`, borderRadius: 6, background: overall >= 100 ? 'linear-gradient(90deg,#FDBA74,#FFE4D2)' : 'linear-gradient(90deg,#8CF3DA,#FFFFFF)', transition: 'width .6s var(--sp-out)' }} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8, fontSize: 12, color: '#C6EEE4' }}><span>{overall.toFixed(1)}% used</span><span>{daysText}</span></div>
            </>
          ) : (
            <p style={{ margin: '8px 0 0', fontSize: 13, lineHeight: 1.5, color: '#C6EEE4' }}>No limits set yet. Tap the pencil on a category below to add one.</p>
          )}
        </div>
        <div className="sp-tiles" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
          <div className="sp-tile"><div className="sp-k">{remain >= 0 ? 'Remaining' : 'Over budget'}</div><strong style={{ fontSize: 15, whiteSpace: 'nowrap', color: totalBudget === 0 ? '#526663' : remain >= 0 ? '#0B7A5C' : '#9F3412' }}>{ms(Math.abs(remain))}</strong></div>
          <div className="sp-tile"><div className="sp-k">On track</div><strong style={{ fontSize: 15 }}>{okCount}</strong></div>
          <div className="sp-tile"><div className="sp-k">Need care</div><strong style={{ fontSize: 15, color: careCount ? '#9F3412' : '#0A1F1C' }}>{careCount}</strong></div>
        </div>
      </section>

      <div className="sp-label">By category</div>
      {rows.length === 0 && (
        <div className="sp-card sp-empty" style={{ marginTop: 0 }}>
          <span className="sp-ic" style={{ width: 64, height: 64, background: '#EEF5F3', color: '#0F766E' }}><Ico d={P.target} size={26} /></span>
          <strong style={{ fontSize: 16, fontWeight: 600 }}>No expense categories yet</strong>
          <span style={{ fontSize: 13, color: '#526663' }}>Add categories in Settings, then give each one a monthly limit here.</span>
          <Link to="/settings" className="sp-btn sp-btn-dark" style={{ marginTop: 6 }}>Open Settings</Link>
        </div>
      )}
      <section className="sp-stagger" style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '0 16px' }}>
        {rows.map((r) => {
          const look = catLook(r.name, categories);
          const L = LOOK[r.state];
          const editing = edit === r.name;
          const income = r.kind !== 'expense';
          let line;
          if (income) line = `${ms(r.spent)} received of ${ms(r.budget)}`;
          else if (r.budget > 0) line = `${ms(r.spent)} of ${ms(r.budget)}`;
          else line = r.spent > 0 ? `${ms(r.spent)} spent · no limit` : 'No limit set';
          // Ahead of or behind an even spread of the budget, this month only.
          let paceText = '';
          if (isCurrent && !income && r.budget > 0 && r.spent <= r.budget) {
            const diff = r.spent - r.budget * monthGone;
            if (Math.abs(diff) < r.budget * 0.03) paceText = 'on pace';
            else paceText = diff < 0 ? `${ms(-diff)} below pace` : `${ms(diff)} above pace`;
          }
          const paceLink = `/budget/category?name=${encodeURIComponent(r.name)}&month=${active.value}`;
          const head = (
            <>
              <span className="sp-ic" style={{ width: 42, height: 42, fontSize: 19, background: look.tint, color: look.ink }}>{look.emoji || <Ico d={look.d} size={19} />}</span>
              <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                <strong style={{ fontSize: 15, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 4, minWidth: 0 }}>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.name}</span>
                  {!income && <Ico d={P.chevron} size={14} stroke={2.4} color="#7D928E" style={{ flex: 'none' }} />}
                </strong>
                <span style={{ fontSize: 12, color: '#526663' }}>{line}</span>
              </div>
            </>
          );
          let leftText;
          if (income) leftText = r.spent >= r.budget ? 'Target met' : `${ms(r.budget - r.spent)} to go`;
          else leftText = r.spent > r.budget ? `${ms(r.spent - r.budget)} over` : `${ms(r.budget - r.spent)} left`;
          return (
            <article key={r.name} style={{ padding: 16, borderRadius: 26, background: '#FFFFFF', border: `1px solid ${editing ? '#14B8A6' : L.border}`, display: 'flex', flexDirection: 'column', gap: 12, transition: 'border-color .3s ease' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                {income
                  ? <div style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 12 }}>{head}</div>
                  : <Link to={paceLink} aria-label={`${r.name}: ${line}. Open spending pace`} style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 12, color: 'inherit', textDecoration: 'none', borderRadius: 16 }}>{head}</Link>}
                <span className="sp-badge" style={{ background: L.bg, color: L.fg }}><Ico d={L.icon} size={12} stroke={3} />{L.status}</span>
                <button type="button" onClick={() => toggleEdit(r)} aria-expanded={editing} aria-label={`Edit ${r.name} budget`} style={{ flex: 'none', width: 44, height: 44, borderRadius: 999, background: editing ? '#0B3F38' : '#EEF5F3', color: editing ? '#FFFFFF' : '#0A1F1C', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Ico d={editing ? P.close : P.pencil} size={16} stroke={2.2} />
                </button>
              </div>
              {editing && (
                <form className="sp-rise" onSubmit={(e) => { e.preventDefault(); save(r); }} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <label style={{ position: 'relative', flex: 1, minWidth: 0 }}>
                      <span className="sp-sr">Monthly budget for {r.name}</span>
                      <span aria-hidden="true" style={{ position: 'absolute', left: 16, top: 15, fontWeight: 600, color: '#526663' }}>{symbol}</span>
                      <input className="sp-input" autoFocus type="text" inputMode="decimal" placeholder="0" value={draft} onChange={(e) => setDraft(clean(e.target.value))} style={{ paddingLeft: 18 + symbol.length * 10 }} />
                    </label>
                    <button type="submit" disabled={saving} aria-label={`Save ${r.name} budget`} style={{ flex: 'none', width: 52, height: 52, borderRadius: 16, background: saving ? '#EEF4F2' : '#0B3F38', color: saving ? '#7D928E' : '#FFFFFF', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <Ico d={P.check} size={20} stroke={2.6} />
                    </button>
                  </div>
                  <span className="sp-help">{income ? 'A monthly target for this income category.' : 'Applies to every month.'} Save 0 to remove the limit.</span>
                  {error && <Note tone="error">{error}</Note>}
                </form>
              )}
              {todayAlerts[r.name] && (() => {
                const a = todayAlerts[r.name];
                const red = a.tone === 'alert';
                const fill = a.spend > 0 ? Math.min(100, (a.limit / a.spend) * 100) : 0;
                return (
                  <div role="note" aria-label={a.text} className="sp-pop" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 12px 7px 7px', borderRadius: 999, background: red ? '#FDE4DD' : '#FDF0D5', color: red ? '#9F3412' : '#7A4700' }}>
                    <span className="sp-ic" aria-hidden="true" style={{ width: 26, height: 26, background: red ? '#DC2626' : '#D97706', color: '#FFFFFF' }}><Ico d={PACE_ICON[a.key]} size={13} stroke={2.6} /></span>
                    <span aria-hidden="true" style={{ flex: 1, minWidth: 0, height: 6, borderRadius: 3, background: red ? '#F6B9A8' : '#F3D49A', overflow: 'hidden', position: 'relative' }}>
                      <span className="sp-fillx" style={{ position: 'absolute', inset: 0, background: red ? '#DC2626' : '#D97706' }} />
                      <i style={{ position: 'absolute', top: 0, bottom: 0, left: `calc(${fill}% - 1px)`, width: 2, background: '#FFFFFF' }} />
                    </span>
                    <strong aria-hidden="true" className="sp-money" style={{ fontSize: 13, whiteSpace: 'nowrap' }}>{ms(a.spend)}<span style={{ fontWeight: 500, opacity: 0.7 }}> / {ms(a.limit)} today</span></strong>
                  </div>
                );
              })()}
              {r.budget > 0 && (
                <>
                  <div className="sp-track" role="img" aria-label={`${r.name}: ${r.pct.toFixed(0)} percent of ${income ? 'target' : 'budget'} ${income ? 'received' : 'used'}${paceText ? `, ${paceText}` : ''}`} style={{ position: 'relative' }}>
                    <span style={{ width: `${Math.min(100, r.pct)}%`, background: L.bar }} />
                    {isCurrent && !income && <i aria-hidden="true" title="Even pace for today" style={{ position: 'absolute', top: 0, bottom: 0, left: `calc(${monthGone * 100}% - 1px)`, width: 2, background: '#0A1F1C', opacity: 0.4 }} />}
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 12 }}>
                    <span style={{ color: '#526663' }}>{r.pct.toFixed(0)}% {income ? 'received' : 'used'}{paceText ? ` · ${paceText}` : ''}</span>
                    <strong style={{ fontWeight: 600, color: !income && r.spent > r.budget ? '#9F3412' : '#0A1F1C' }}>{leftText}</strong>
                  </div>
                </>
              )}
            </article>
          );
        })}
      </section>
      <p style={{ margin: '16px 28px 0', fontSize: 12, lineHeight: 1.5, color: '#526663', textAlign: 'center' }}>Budgets repeat every month. Close means 80% or more is used. The thin mark on a bar is where an even pace would be today. A coloured pill means today went past a daily limit. Tap a category to see its day-by-day pace.</p>
      <div className="sp-spacer" />
      {toast && <Toast key={toast.at} title={toast.title} detail={toast.detail} />}
    </>
  );
}
