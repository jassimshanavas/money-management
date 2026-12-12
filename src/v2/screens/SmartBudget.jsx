import React, { useEffect, useMemo, useRef, useState } from 'react';
import { format, subMonths } from 'date-fns';
import { useApp } from '../../hooks/useAppContext';
import { generateBudgetSuggestions } from '../../utils/intelligence';
import { getTransactionsForMonth, getCategoryTotals } from '../../utils/helpers';
import { Link } from '../router';
import { BackLink, Ico, Note, Toast, WAVE } from '../ui/kit';
import { P } from '../ui/icons';
import { catLook } from '../lib/look';
import { money, moneyShort } from '../lib/finance';

// Budget suggestions from the last three full months: the classic
// generateBudgetSuggestions (3-month average plus a 10% buffer), applied with
// the same setBudget call as the classic Smart Budget Assistant.

const UP = 'M12 19V5M6 11l6-6 6 6';
const DOWN = 'M12 5v14M6 13l6 6 6-6';
const kindOf = (categories, name) => (categories.find((c) => c && c.name === name)?.type || 'expense');

export default function SmartBudget() {
  const { transactions = [], budgets = {}, categories = [], currency, setBudget } = useApp();
  const m = (v) => money(v, currency);
  const ms = (v) => moneyShort(v, currency);

  // The three full months the suggestions are built from, oldest first.
  const months = useMemo(() => [3, 2, 1].map((i) => {
    const d = subMonths(new Date(), i);
    return { label: format(d, 'MMM'), totals: getCategoryTotals(getTransactionsForMonth(transactions, d.getFullYear(), d.getMonth())) };
  }), [transactions]);
  const hasHistory = months.some((x) => Object.entries(x.totals).some(([name, v]) => v > 0 && kindOf(categories, name) === 'expense'));

  // Classic suggestions, limited to spending categories: an income category
  // has no spending limit to suggest.
  const live = useMemo(() => {
    const seen = new Set();
    return generateBudgetSuggestions(transactions, budgets, categories).filter((s) => {
      if (seen.has(s.category) || kindOf(categories, s.category) !== 'expense') return false;
      seen.add(s.category);
      return true;
    });
  }, [transactions, budgets, categories]);

  // Once applied, a suggestion stops being suggested (the limit now matches),
  // so the card is kept here to show it was applied and to offer an undo.
  const [applied, setApplied] = useState({});
  const order = (name) => { const i = categories.findIndex((c) => c && c.name === name); return i < 0 ? 999 : i; };
  const cards = useMemo(() => {
    const map = new Map(live.map((s) => [s.category, { ...s, done: false }]));
    Object.values(applied).forEach((a) => map.set(a.s.category, { ...a.s, done: true, previous: a.previous }));
    return [...map.values()].sort((a, b) => order(a.category) - order(b.category));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, applied, categories]);
  const pending = cards.filter((c) => !c.done);

  // Every spending category's limit today, and after the pending suggestions.
  const limitsNow = useMemo(() => {
    const seen = new Set();
    return categories.reduce((sum, c) => {
      if (!c || !c.name || seen.has(c.name) || (c.type || 'expense') !== 'expense') return sum;
      seen.add(c.name);
      return sum + (Number(budgets[c.name]) || 0);
    }, 0);
  }, [categories, budgets]);
  const limitsAfter = limitsNow + pending.reduce((s, c) => s + (c.suggestedBudget - c.currentBudget), 0);

  const [busy, setBusy] = useState(null);
  const [error, setError] = useState('');
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);
  useEffect(() => () => clearTimeout(toastTimer.current), []);
  const say = (title, detail, undo) => {
    clearTimeout(toastTimer.current);
    setToast({ title, detail, undo, at: Date.now() });
    toastTimer.current = setTimeout(() => setToast(null), 6000);
  };

  const applyList = async (list) => {
    const done = [];
    setError('');
    try {
      for (let i = 0; i < list.length; i++) {
        const s = list[i];
        setBusy({ name: list.length > 1 ? 'all' : s.category, at: i + 1, of: list.length });
        // Sequential on purpose: each save looks up the category's stored budget first.
        // eslint-disable-next-line no-await-in-loop
        await setBudget(s.category, s.suggestedBudget);
        done.push({ s, previous: s.currentBudget });
        setApplied((a) => ({ ...a, [s.category]: { s, previous: s.currentBudget } }));
      }
    } catch (err) {
      console.error('Spentro: applying a budget suggestion failed', err);
      setError(done.length ? `Saved ${done.length} of ${list.length}. The rest couldn't be saved. Check your connection and try again.` : "Couldn't save the limit. Check your connection and try again.");
    } finally {
      setBusy(null);
    }
    if (!done.length) return;
    if (done.length === 1) say(`${done[0].s.category} limit set`, `${m(done[0].s.suggestedBudget)} a month`, done);
    else say(`${done.length} limits updated`, `Monthly limits now total ${m(limitsNow + done.reduce((t, d) => t + d.s.suggestedBudget - d.previous, 0))}`, done);
  };

  const undo = async (done) => {
    setToast(null);
    setError('');
    try {
      for (const d of done) {
        // eslint-disable-next-line no-await-in-loop
        await setBudget(d.s.category, d.previous);
        setApplied((a) => { const next = { ...a }; delete next[d.s.category]; return next; });
      }
      say(done.length === 1 ? `${done[0].s.category} limit restored` : `${done.length} limits restored`, done.length === 1 ? (done[0].previous > 0 ? `Back to ${m(done[0].previous)} a month` : 'No limit again') : 'Back to the limits you had');
    } catch (err) {
      console.error('Spentro: undoing a budget suggestion failed', err);
      setError("Couldn't undo. Check your connection, or change the limit in Budget.");
    }
  };

  const span = `${months[0].label} to ${months[2].label}`;
  let subline = `Based on ${span}`;
  if (cards.length) subline = pending.length ? `${pending.length} suggestion${pending.length === 1 ? '' : 's'} from 3 months` : 'All suggestions applied';

  return (
    <>
      <div className="sp-topbar">
        <BackLink to="/menu" label="Back" />
        <Link to="/budget" className="sp-btn sp-btn-ghost sp-btn-sm" style={{ height: 46, padding: '0 16px' }}><Ico d={P.target} size={16} stroke={2.2} color="#0F766E" />Budget</Link>
      </div>
      <header className="sp-rise" style={{ padding: '10px 24px 0', fontFamily: 'var(--sp-display)', letterSpacing: '-0.025em' }}>
        <h1 style={{ margin: 0, fontSize: 34, fontWeight: 600 }}>Smart budget</h1>
        <p style={{ margin: 0, fontSize: 20, color: '#6B807C' }}>{subline}</p>
      </header>

      {cards.length > 0 && (
        <section className="sp-hero sp-rise sp-d1" aria-label="If you apply the suggestions">
          <img className="sp-wave" src={WAVE} alt="" />
          <div style={{ padding: '0 12px 4px' }}>
            <div style={{ fontSize: 12, color: '#C6EEE4' }}>{pending.length ? `Monthly limits if you apply ${pending.length === 1 ? 'it' : `all ${pending.length}`}` : 'Your monthly limits now total'}</div>
            <div style={{ display: 'flex', alignItems: 'baseline', flexWrap: 'wrap', gap: '0 10px' }}>
              <span style={{ fontFamily: 'var(--sp-display)', fontSize: 46, lineHeight: 1.1, fontWeight: 600, letterSpacing: '-0.04em', whiteSpace: 'nowrap' }}>{ms(limitsAfter)}</span>
              {pending.length > 0 && limitsNow > 0 && Math.round(limitsNow) !== Math.round(limitsAfter) && (
                <span style={{ fontSize: 14, color: '#9FD9CB', textDecoration: 'line-through', whiteSpace: 'nowrap' }}><span className="sp-sr">Now </span>{ms(limitsNow)}</span>
              )}
            </div>
            <p style={{ margin: '8px 0 0', fontSize: 13, lineHeight: 1.5, color: '#C6EEE4' }}>Each suggestion is your average from {span} plus a 10% buffer for unusual months.</p>
          </div>
          {pending.length > 1 && (
            <button type="button" className="sp-btn" disabled={!!busy} onClick={() => applyList(pending)} style={{ width: '100%', background: '#FFFFFF', color: '#0A1F1C' }}>
              {busy && busy.name === 'all' ? `Applying ${busy.at} of ${busy.of}…` : `Apply all ${pending.length}`}
            </button>
          )}
        </section>
      )}

      {error && <div style={{ padding: '12px 16px 0' }}><Note tone="error">{error}</Note></div>}

      {cards.length === 0 && (
        <div className="sp-card sp-empty sp-rise sp-d1">
          <span className="sp-ic" style={{ width: 64, height: 64, background: '#EEF5F3', color: '#0F766E' }}><Ico d={hasHistory ? P.check : P.sparkle} size={26} /></span>
          <strong style={{ fontSize: 16, fontWeight: 600 }}>{hasHistory ? 'Your limits already fit' : 'Not enough data for suggestions yet'}</strong>
          <span style={{ fontSize: 13, color: '#526663', lineHeight: 1.5 }}>
            {hasHistory
              ? `Every limit is within 10% of what you usually spend, based on ${span}.`
              : 'Suggestions come from your last 3 full months of spending. Add more entries and they will show up here.'}
          </span>
          <Link to={hasHistory ? '/budget' : '/add'} className="sp-btn sp-btn-dark" style={{ marginTop: 6 }}>{hasHistory ? 'Open Budget' : 'Add an entry'}</Link>
        </div>
      )}

      <section className="sp-stagger" style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '14px 16px 0' }}>
        {cards.map((c) => {
          const look = catLook(c.category, categories);
          const isNew = !(c.currentBudget > 0);
          const change = isNew ? 0 : ((c.suggestedBudget - c.currentBudget) / c.currentBudget) * 100;
          const up = c.suggestedBudget > c.currentBudget;
          const hist = months.map((x) => x.totals[c.category] || 0);
          let reason;
          if (isNew) reason = `No limit yet. You usually spend about ${ms(c.averageSpending)}`;
          else if (hist[0] > 0 && hist[0] < hist[1] && hist[1] < hist[2]) reason = up ? 'Rose in each of the last 3 months' : 'Rising each month, but still under this limit';
          else if (hist[2] < hist[1] && hist[1] < hist[0]) reason = up ? 'Falling each month, but still above this limit' : 'Fell in each of the last 3 months';
          else reason = up ? 'You usually spend more than this limit' : 'You usually spend well under this limit';
          const top = Math.max(c.currentBudget, c.averageSpending, c.suggestedBudget, 1);
          const bars = [
            ['Current limit', c.currentBudget, '#B5C7C3', isNew ? 'None' : ms(c.currentBudget)],
            ['3-month avg', c.averageSpending, '#6FC3B2', ms(c.averageSpending)],
            ['Suggested', c.suggestedBudget, '#0D9488', ms(c.suggestedBudget)],
          ];
          const working = busy && (busy.name === c.category || busy.name === 'all');
          return (
            <article key={c.category} aria-label={`${c.category} suggestion`} style={{ padding: 16, borderRadius: 26, background: '#FFFFFF', border: `1px solid ${c.done ? '#9ADFC9' : '#DCE8E5'}`, display: 'flex', flexDirection: 'column', gap: 12, transition: 'border-color .3s ease' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <span className="sp-ic" style={{ width: 42, height: 42, fontSize: 19, background: look.tint, color: look.ink }}>{look.emoji || <Ico d={look.d} size={19} />}</span>
                <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <strong style={{ fontSize: 16, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.category}</strong>
                  <span style={{ fontSize: 12, color: '#526663', lineHeight: 1.4 }}>{reason}</span>
                </div>
                {isNew
                  ? <span className="sp-badge" style={{ background: '#E7F5F1', color: '#0B5A4F' }}><Ico d={P.plus} size={12} stroke={3} />New limit</span>
                  : <span className="sp-badge" style={{ background: up ? '#FDF0D5' : '#DDF3EC', color: up ? '#7A4700' : '#075E46' }}><Ico d={up ? UP : DOWN} size={12} stroke={3} /><span className="sp-sr">{up ? 'Up' : 'Down'} </span>{Math.abs(change).toFixed(0)}%</span>}
              </div>
              <div role="img" aria-label={`${c.category}: current limit ${isNew ? 'none' : m(c.currentBudget)}, 3-month average ${m(c.averageSpending)}, suggested ${m(c.suggestedBudget)}`} style={{ display: 'grid', gridTemplateColumns: 'auto minmax(0, 1fr) auto', alignItems: 'center', gap: '8px 12px', fontSize: 12 }}>
                {bars.map(([k, v, color, text]) => (
                  <React.Fragment key={k}>
                    <span style={{ color: '#526663', whiteSpace: 'nowrap' }}>{k}</span>
                    <span style={{ height: 8, borderRadius: 4, background: '#EEF4F2', overflow: 'hidden' }}><span className="sp-fillx" style={{ display: 'block', height: '100%', width: `${(v / top) * 100}%`, borderRadius: 4, background: color }} /></span>
                    <strong style={{ fontWeight: k === 'Suggested' ? 700 : 600, textAlign: 'right', whiteSpace: 'nowrap', color: k === 'Current limit' && isNew ? '#6B807C' : '#0A1F1C' }}>{text}</strong>
                  </React.Fragment>
                ))}
              </div>
              <div style={{ fontSize: 11, color: '#6B807C' }}>{months.map((x, i) => `${x.label} ${ms(hist[i])}`).join(' · ')}</div>
              {c.done ? (
                <div className="sp-rise" style={{ minHeight: 52, padding: '0 6px 0 16px', borderRadius: 18, background: '#E7F5F1', display: 'flex', alignItems: 'center', gap: 8, color: '#075E46', fontSize: 13, fontWeight: 600 }}>
                  <Ico d={P.check} size={16} stroke={2.8} />
                  <span style={{ flex: 1, minWidth: 0 }}>Applied · {ms(c.suggestedBudget)} a month</span>
                  <button type="button" disabled={!!busy} onClick={() => undo([{ s: c, previous: c.previous }])} aria-label={`Undo ${c.category} suggestion`} style={{ height: 44, padding: '0 14px', borderRadius: 14, color: '#0B5A4F', fontWeight: 700 }}>Undo</button>
                </div>
              ) : (
                <button type="button" className="sp-btn sp-btn-dark" disabled={!!busy} onClick={() => applyList([c])} aria-label={`Apply ${m(c.suggestedBudget)} to ${c.category}`} style={{ width: '100%' }}>
                  {working && busy.name === c.category ? 'Saving…' : `Apply ${ms(c.suggestedBudget)}`}
                </button>
              )}
            </article>
          );
        })}
      </section>
      {cards.length > 0 && <p style={{ margin: '16px 28px 0', fontSize: 12, lineHeight: 1.5, color: '#526663', textAlign: 'center' }}>Limits repeat every month. You can change any of them later in Budget.</p>}
      <div className="sp-spacer" />
      {toast && <Toast key={toast.at} title={toast.title} detail={toast.detail} action={toast.undo ? 'Undo' : undefined} onAction={() => undo(toast.undo)} />}
    </>
  );
}
