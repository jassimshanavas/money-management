import React, { useEffect, useMemo, useRef, useState } from 'react';
import { format, parseISO, startOfDay, endOfDay, differenceInCalendarDays, eachDayOfInterval, eachMonthOfInterval, isSameDay, isToday, isThisMonth, addMonths } from 'date-fns';
import { useApp } from '../../hooks/useAppContext';
import { getDatePreset, filterByDateRange } from '../../utils/helpers';
import { Link } from '../router';
import { BackLink, Ico, Seg, Sheet, Note, Toast } from '../ui/kit';
import { P } from '../ui/icons';
import { catLook } from '../lib/look';
import { money, compact, sameId } from '../lib/finance';
import { trendCategoryName, matchesType } from '../lib/trends';
import { Donut, TrendChart, TAGS, NEUTRAL } from '../ui/charts';
import RangeCalendar from '../ui/RangeCalendar';

// Category breakdown: where money went, or came from, in a period, grouped by
// category or by tag, with a drill-down of daily totals and the entries behind
// each group. Totals follow the classic breakdown screen exactly: transfers
// between wallets are left out, interest and fees on transfers count as spending.

const PRESETS = [['today', 'Today'], ['week', 'This week'], ['month', 'This month'], ['lastMonth', 'Last month'], ['all', 'All time']];
const counted = (t) => (t.type === 'expense' || t.type === 'income') && (!t.isTransfer || t.transferType === 'interest');
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

function rangeText(preset, range) {
  const now = new Date();
  if (preset === 'today') return 'Today';
  if (preset === 'week') return `${format(range.from, 'd MMM')} – ${format(range.to, 'd MMM')}`;
  if (preset === 'month') return format(now, 'MMMM yyyy');
  if (preset === 'lastMonth') return format(addMonths(now, -1), 'MMMM yyyy');
  const { from, to } = range;
  if (!from && !to) return 'All time';
  if (from && to) return isSameDay(from, to) ? format(from, 'd MMM yyyy') : `${format(from, 'd MMM')} – ${format(to, 'd MMM yyyy')}`;
  if (from) return `From ${format(from, 'd MMM yyyy')}`;
  return `Until ${format(to, 'd MMM yyyy')}`;
}

export default function Categories() {
  const { transactions = [], currency, categories = [], wallets = [], filterWallet = 'All', setFilterWallet, deleteTransaction } = useApp();
  const [type, setType] = useState('expense');
  const [tab, setTab] = useState('category');
  const [preset, setPreset] = useState('month');
  const [range, setRange] = useState(() => getDatePreset('month'));
  const [showCal, setShowCal] = useState(false);
  // ?open=Food opens that category's entries for this month (used by AI insights).
  const [open, setOpen] = useState(() => { try { return new URLSearchParams(window.location.search).get('open'); } catch { return null; } });
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);
  const m = (v) => money(v, currency);

  useEffect(() => () => clearTimeout(toastTimer.current), []);
  const say = (title, detail) => {
    clearTimeout(toastTimer.current);
    setToast({ title, detail, at: Date.now() });
    toastTimer.current = setTimeout(() => setToast(null), 5000);
  };

  const walletTx = useMemo(() => (filterWallet === 'All' ? transactions : transactions.filter((t) => sameId(t.walletId, filterWallet))), [transactions, filterWallet]);
  const scoped = useMemo(() => filterByDateRange(walletTx, range).filter((t) => matchesType(t, type) && counted(t)), [walletTx, range, type]);
  // Tags keep the same colour whatever the wallet or period: they take a slot by name.
  const allTags = useMemo(() => [...new Set(transactions.filter((t) => t.tag && matchesType(t, type) && counted(t)).map((t) => t.tag))].sort((a, b) => a.localeCompare(b)), [transactions, type]);

  const groups = useMemo(() => {
    const map = new Map();
    scoped.forEach((t) => {
      const key = tab === 'category' ? trendCategoryName(t) : t.tag;
      if (!key) return;
      const g = map.get(key) || { name: key, amount: 0, entries: [] };
      g.amount += t.amount;
      g.entries.push(t);
      map.set(key, g);
    });
    return [...map.values()].sort((a, b) => b.amount - a.amount);
  }, [scoped, tab]);

  const lookOf = (name) => {
    if (tab === 'tag') {
      const i = allTags.indexOf(name);
      const color = i >= 0 && i < TAGS.length ? TAGS[i] : NEUTRAL;
      return { d: P.tag, ink: '#37524E', tint: `${color}26`, color, bar: color };
    }
    const look = catLook(name, categories);
    const cat = categories.find((c) => c.name === name);
    return { ...look, color: (cat && cat.color) || look.ink, bar: look.ink };
  };
  const show = (name) => (tab === 'tag' ? `#${name}` : name);

  const total = groups.reduce((s, g) => s + g.amount, 0);
  const top = groups[0];
  const word = type === 'expense' ? 'spending' : 'income';
  const label = rangeText(preset, range);
  let subline;
  if (!top) subline = tab === 'tag' ? `No tagged ${word} here` : `No ${word} ${preset === 'all' ? 'yet' : 'in this range'}`;
  else if (groups.length === 1) subline = `All of it is ${show(top.name)}`;
  else {
    const pct = Math.round((top.amount / total) * 100);
    subline = type === 'income' && tab === 'category' ? `${top.name} is ${pct}% of income` : `${show(top.name)} leads at ${pct}%`;
  }

  const pickPreset = (p) => { setPreset(p); setRange(getDatePreset(p)); };
  const walletName = filterWallet === 'All' ? 'All wallets' : (wallets.find((w) => sameId(w.id, filterWallet)) || {}).name || 'Wallet';
  const drill = open ? groups.find((g) => g.name === open) : null;

  return (
    <>
      <div className="sp-topbar">
        <BackLink to="/menu" label="Back to all features" />
        <label style={{ position: 'relative', height: 46, maxWidth: '62%', padding: '0 14px 0 16px', borderRadius: 999, background: '#FFFFFF', border: '1px solid #DCE8E5', display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600 }}>
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{walletName}</span>
          <Ico d={P.down} size={14} stroke={2.4} />
          <select aria-label="Wallet" value={String(filterWallet)} onChange={(e) => setFilterWallet(e.target.value)} style={{ position: 'absolute', inset: 0, width: '100%', opacity: 0, cursor: 'pointer' }}>
            <option value="All">All wallets</option>
            {wallets.map((w) => <option key={w.id} value={String(w.id)}>{w.name}</option>)}
          </select>
        </label>
      </div>
      <header className="sp-rise" style={{ padding: '10px 24px 0', fontFamily: 'var(--sp-display)', letterSpacing: '-0.025em' }}>
        <h1 style={{ margin: 0, fontSize: 34, fontWeight: 600 }}>Categories</h1>
        <p style={{ margin: 0, fontSize: 20, color: '#6B807C' }}>{subline}</p>
      </header>

      <div className="sp-rise sp-d1" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8, padding: '20px 16px 0' }}>
        <Seg label="Expenses or income" value={type} onChange={(v) => { setType(v); setOpen(null); }} options={[{ id: 'expense', label: 'Expenses' }, { id: 'income', label: 'Income' }]} />
        <Seg label="Group by" value={tab} onChange={(v) => { setTab(v); setOpen(null); }} options={[{ id: 'category', label: 'Category' }, { id: 'tag', label: 'Tag' }]} />
      </div>
      <div role="group" aria-label="Date range" className="sp-hscroll sp-rise sp-d1" style={{ gap: 6, padding: '10px 16px 2px' }}>
        {PRESETS.map(([id, text]) => <button key={id} type="button" className="sp-chip" aria-pressed={preset === id} onClick={() => pickPreset(id)}>{text}</button>)}
        <button type="button" className="sp-chip" aria-pressed={preset === 'custom'} aria-expanded={showCal} onClick={() => setShowCal(!showCal)}><Ico d={P.calendar} size={15} stroke={2.2} />{preset === 'custom' ? label : 'Pick dates'}</button>
      </div>
      {showCal && (
        <RangeCalendar
          entries={walletTx}
          range={range}
          onChange={(r) => { setRange(r); setPreset(r.from || r.to ? 'custom' : 'all'); }}
        />
      )}

      <section className="sp-card sp-rise sp-d2" aria-label="Distribution" style={{ marginTop: 16, padding: '24px 16px 12px' }}>
        {total > 0 ? (
          <>
            <Donut
              key={`${type}-${tab}-${label}-${filterWallet}`}
              slices={groups.map((g) => ({ id: g.name, name: show(g.name), amount: g.amount, color: lookOf(g.name).color }))}
              format={m}
              onPick={setOpen}
              label={`${type === 'expense' ? 'Spending' : 'Income'} by ${tab} for ${label}: ${groups.map((g) => `${show(g.name)} ${((g.amount / total) * 100).toFixed(1)}%`).join(', ')}`}
              center={(
                <>
                  <span style={{ fontSize: 12, color: '#526663' }}>{type === 'expense' ? 'Total spent' : 'Total received'}</span>
                  <span className="sp-money sp-pop" style={{ fontSize: total >= 1e7 ? 22 : 28, whiteSpace: 'nowrap' }}>{m(total)}</span>
                  <span style={{ fontSize: 12, color: '#526663' }}>{label}</span>
                </>
              )}
            />
            <div className="sp-stagger" style={{ marginTop: 18, display: 'flex', flexDirection: 'column' }}>
              {groups.map((g) => {
                const look = lookOf(g.name);
                const share = (g.amount / total) * 100;
                return (
                  <button key={g.name} type="button" onClick={() => setOpen(g.name)} aria-label={`${show(g.name)}, ${m(g.amount)}, ${share.toFixed(1)} percent, ${plural(g.entries.length, 'entry', 'entries')}. Show entries`} style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 8, padding: '12px 8px', borderBottom: '1px solid #EDF3F1', color: '#0A1F1C', textAlign: 'left' }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%' }}>
                      <span className="sp-ic" style={{ width: 40, height: 40, fontSize: 18, background: look.tint, color: look.ink }}>{look.emoji || <Ico d={look.d} size={19} />}</span>
                      <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                        <strong style={{ fontSize: 14, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{show(g.name)}</strong>
                        <span style={{ fontSize: 12, color: '#526663', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{share.toFixed(1)}% · {plural(g.entries.length, 'entry', 'entries')}</span>
                      </span>
                      <span className="sp-money" style={{ fontSize: 16, whiteSpace: 'nowrap' }}>{m(g.amount)}</span>
                      <Ico d={P.chevron} size={14} stroke={2.4} color="#526663" />
                    </span>
                    <span className="sp-track" style={{ width: '100%', height: 6 }}><span style={{ width: `${(g.amount / top.amount) * 100}%`, background: look.color }} /></span>
                  </button>
                );
              })}
            </div>
            {tab === 'tag' && <p style={{ margin: '12px 8px 4px', fontSize: 12, color: '#526663' }}>Only tagged entries appear here. Add a tag when you record an entry.</p>}
          </>
        ) : (
          <div className="sp-empty" style={{ padding: '24px 12px' }}>
            <span className="sp-ic" style={{ width: 64, height: 64, background: '#EEF5F3', color: '#0F766E' }}><Ico d={tab === 'tag' ? P.tag : P.pie} size={26} /></span>
            <strong style={{ fontSize: 16, fontWeight: 600 }}>{tab === 'tag' ? `No tagged ${word} in this range` : `No ${word} in this range`}</strong>
            <span style={{ fontSize: 13, color: '#526663' }}>{tab === 'tag' ? `Add a tag when you record ${type === 'expense' ? 'an expense' : 'income'} to see it here.` : `Try a wider range${filterWallet === 'All' ? '' : ' or another wallet'}, or add ${type === 'expense' ? 'an expense' : 'income'}.`}</span>
            <Link to={`/add?type=${type}`} className="sp-btn sp-btn-dark" style={{ marginTop: 6 }}>Add {type === 'expense' ? 'an expense' : 'income'}</Link>
          </div>
        )}
        {tab === 'category' && (
          <Link to="/settings" style={{ margin: '8px 0 4px', minHeight: 44, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, fontSize: 13, fontWeight: 600 }}>
            <Ico d={P.pencil} size={15} />Add or edit categories
          </Link>
        )}
      </section>
      <div className="sp-spacer" />

      {open && drill && (
        <Drill
          key={`${tab}-${type}-${open}`}
          name={open}
          title={show(open)}
          group={drill}
          kind={tab}
          type={type}
          range={range}
          label={label}
          look={lookOf(open)}
          currency={currency}
          wallets={wallets}
          deleteTransaction={deleteTransaction}
          onClose={() => setOpen(null)}
          onDeleted={(t) => say('Entry deleted', `${t.description || trendCategoryName(t)} · ${m(t.amount)}`)}
        />
      )}
      {toast && <Toast key={toast.at} title={toast.title} detail={toast.detail} />}
    </>
  );
}

// One category or tag: its daily (or, for long periods, monthly) totals, a
// strip of days to pick from, and the entries behind them.
function Drill({ name, title, group, kind, type, range, label, look, currency, wallets, deleteTransaction, onClose, onDeleted }) {
  const entries = useMemo(() => (group ? [...group.entries].sort((a, b) => new Date(b.date) - new Date(a.date)) : []), [group]);
  const amount = group ? group.amount : 0;
  const [pick, setPick] = useState(null);
  const [ask, setAsk] = useState(null);
  const [leaving, setLeaving] = useState(null);
  const [error, setError] = useState('');
  const strip = useRef(null);
  const m = (v) => money(v, currency);
  const word = type === 'expense' ? 'spending' : 'income';

  // The period on show: the chosen range, or from the first entry to today for "all time".
  const span = useMemo(() => {
    const times = entries.map((t) => parseISO(t.date).getTime()).filter((n) => !Number.isNaN(n));
    const now = Date.now();
    const from = startOfDay(range.from || new Date(times.length ? Math.min(...times) : now));
    const to = endOfDay(range.to || new Date(Math.max(now, ...times)));
    return { from, to };
    // Fixed when the sheet opens, so deleting an entry does not reshape the chart.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range]);
  const daily = differenceInCalendarDays(span.to, span.from) < 62;
  const keyOf = (d) => format(d, daily ? 'yyyy-MM-dd' : 'yyyy-MM');

  const buckets = useMemo(() => {
    const sums = new Map();
    entries.forEach((t) => { const k = keyOf(parseISO(t.date)); sums.set(k, (sums.get(k) || 0) + t.amount); });
    const dates = daily ? eachDayOfInterval({ start: span.from, end: span.to }) : eachMonthOfInterval({ start: span.from, end: span.to });
    return dates.map((d) => ({ key: keyOf(d), date: d, amount: sums.get(keyOf(d)) || 0, label: format(d, daily ? 'EEE d MMM yyyy' : 'MMMM yyyy'), tick: format(d, daily ? 'd MMM' : "MMM ''yy") }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entries, span, daily]);
  const selected = pick ? buckets.findIndex((b) => b.key === pick) : -1;
  const max = Math.max(0, ...buckets.map((b) => b.amount));
  const shown = pick ? entries.filter((t) => keyOf(parseISO(t.date)) === pick) : entries;
  const chosen = selected >= 0 ? buckets[selected] : null;

  // Start the strip at today (or this month), else at the end of the period.
  useEffect(() => {
    const box = strip.current;
    if (!box) return;
    const el = box.querySelector('[data-now="true"]') || box.lastElementChild;
    if (el) box.scrollLeft = Math.max(0, el.offsetLeft - box.clientWidth / 2 + el.offsetWidth / 2);
  }, []);
  useEffect(() => {
    if (!pick || !strip.current) return;
    const el = strip.current.querySelector(`[data-key="${pick}"]`);
    if (el && el.scrollIntoView) el.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
  }, [pick]);

  const remove = (t) => {
    setAsk(null); setError('');
    setLeaving(t.id);
    setTimeout(async () => {
      try {
        await deleteTransaction(t.id);
        onDeleted(t);
      } catch (err) {
        console.error('Spentro: delete failed', err);
        setError("Couldn't delete that entry. Check your connection and try again.");
      } finally {
        setLeaving(null);
      }
    }, 320);
  };

  return (
    <Sheet label={`${title} details`} onClose={onClose} gap={14}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <span className="sp-ic" style={{ background: look.tint, color: look.ink }}>{look.emoji || <Ico d={look.d} size={21} />}</span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h2 className="sp-h2" style={{ fontSize: 22, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{title}</h2>
          <div style={{ fontSize: 12, color: '#526663' }}>{label} · {m(amount)}</div>
        </div>
        <button type="button" onClick={onClose} aria-label="Close" style={{ flex: 'none', width: 44, height: 44, borderRadius: 999, background: '#EEF5F3', color: '#0A1F1C', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Ico d={P.close} size={16} stroke={2.4} /></button>
      </div>

      <div style={{ padding: '14px 10px 10px', borderRadius: 24, background: '#F5F9F8' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '0 6px 10px', fontSize: 12 }}>
          <strong style={{ fontWeight: 600 }}>{daily ? 'Daily' : 'Monthly'} {word}</strong>
          <span style={{ color: '#526663' }}>Highest {m(max)}</span>
        </div>
        <TrendChart
          points={buckets}
          kind="bar"
          selected={selected >= 0 ? selected : null}
          onSelect={(i) => setPick(buckets[i] && buckets[i].key !== pick ? buckets[i].key : null)}
          format={m}
          color={look.bar}
          height={160}
          unit={daily ? 'day' : 'month'}
          label={`${title} ${word} by ${daily ? 'day' : 'month'}, ${label}`}
          animKey={`${name}-${label}`}
        />
      </div>

      <div ref={strip} role="group" aria-label={daily ? 'Days' : 'Months'} className="sp-hscroll" style={{ flex: 'none', gap: 6, margin: '0 -22px', padding: '0 22px', scrollSnapType: 'none' }}>
        <button type="button" className="sp-chip" aria-pressed={!pick} onClick={() => setPick(null)} style={{ height: 64, borderRadius: 18 }}>All {daily ? 'days' : 'months'}</button>
        {buckets.map((b) => {
          const on = pick === b.key;
          const now = daily ? isToday(b.date) : isThisMonth(b.date);
          return (
            <button
              key={b.key}
              type="button"
              data-key={b.key}
              data-now={now ? 'true' : undefined}
              aria-pressed={on}
              aria-label={`${b.label}, ${m(b.amount)}`}
              onClick={() => setPick(on ? null : b.key)}
              style={{ flex: 'none', width: daily ? 52 : 60, height: 64, borderRadius: 18, border: `1.5px solid ${on ? '#0B3F38' : now ? '#14B8A6' : '#DCE8E5'}`, background: on ? '#0B3F38' : '#FFFFFF', color: on ? '#FFFFFF' : '#0A1F1C', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2 }}
            >
              <span style={{ fontSize: 10, opacity: 0.8 }}>{format(b.date, daily ? 'EEE' : 'yyyy')}</span>
              <strong style={{ fontSize: 15 }}>{format(b.date, daily ? 'd' : 'MMM')}</strong>
              <span style={{ fontSize: 9, fontWeight: 700, color: on ? '#8CF3DA' : b.amount ? (type === 'income' ? '#0B7A5C' : '#B23C17') : '#7D928E' }}>{b.amount ? compact(b.amount) : '–'}</span>
            </button>
          );
        })}
      </div>

      {error && <Note tone="error">{error}</Note>}
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        {shown.map((t) => {
          const wallet = wallets.find((w) => sameId(w.id, t.walletId));
          const what = t.description || trendCategoryName(t);
          const when = format(parseISO(t.date), 'd MMM yyyy');
          const extra = kind === 'tag' ? trendCategoryName(t) : t.tag && t.tag !== 'transfer' ? `#${t.tag}` : '';
          return (
            <div key={t.id} className={leaving === t.id ? 'sp-collapse' : ''} style={{ borderBottom: '1px solid #EDF3F1' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 2px' }}>
                <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <strong style={{ fontSize: 14, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{what}</strong>
                  <span style={{ fontSize: 12, color: '#526663', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{[when, wallet ? wallet.name : 'No wallet', extra].filter(Boolean).join(' · ')}</span>
                </span>
                <span className="sp-money" style={{ flex: 'none', fontSize: 15, color: type === 'income' ? '#0B7A5C' : '#0A1F1C' }}>{type === 'income' ? '+' : '−'}{m(t.amount)}</span>
                <button type="button" onClick={() => setAsk(ask === t.id ? null : t.id)} aria-expanded={ask === t.id} aria-label={`Delete ${what} on ${when}`} style={{ flex: 'none', width: 44, height: 44, borderRadius: 999, background: ask === t.id ? '#C2410C' : '#FFF4F0', color: ask === t.id ? '#FFFFFF' : '#A33412', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Ico d={P.trash} size={17} /></button>
              </div>
              {ask === t.id && (
                <div className="sp-rise" role="group" aria-label={`Delete ${what}?`} style={{ padding: '2px 2px 14px', display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <span style={{ fontSize: 13, color: '#37524E' }}>Delete this entry? This can't be undone.</span>
                  {t.paymentId && <Note tone="warn">This is part of a card bill payment. Deleting it also deletes the matching entry and removes the payment from the card.</Note>}
                  {!t.paymentId && t.isTransfer && <Note tone="warn">This is the fee on a transfer. Only the fee is deleted; the transfer itself stays.</Note>}
                  {t.isEmiConverted && <Note tone="warn">This purchase was converted to EMI. Deleting it does not delete the EMI loan.</Note>}
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button type="button" className="sp-btn sp-btn-ghost sp-btn-sm" onClick={() => setAsk(null)} style={{ flex: 1 }}>Keep it</button>
                    <button type="button" className="sp-btn sp-btn-sm" onClick={() => remove(t)} style={{ flex: 1, background: '#C2410C', color: '#FFFFFF' }}>Delete</button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
        {shown.length === 0 && <p style={{ margin: '8px 2px', fontSize: 13, color: '#526663' }}>{entries.length ? `Nothing recorded ${daily ? 'on this day' : 'in this month'}.` : `No ${title} entries left in this range.`}</p>}
      </div>
      <div style={{ fontSize: 12, color: '#526663' }}>{plural(shown.length, 'entry', 'entries')}{chosen ? ` on ${chosen.label}` : ` · ${label}`}</div>
    </Sheet>
  );
}
