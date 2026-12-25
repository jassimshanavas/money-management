import React, { useEffect, useMemo, useRef, useState } from 'react';
import { format, subMonths, addMonths, getDaysInMonth } from 'date-fns';
import { useApp } from '../../hooks/useAppContext';
import { forecastNextMonth } from '../../utils/intelligence';
import { getTransactionsForMonth, getCategoryTotals, calculateTotals } from '../../utils/helpers';
import { Link } from '../router';
import { BackLink, Ico, Seg, Toast, WAVE } from '../ui/kit';
import { P } from '../ui/icons';
import { catLook } from '../lib/look';
import { money, moneyShort } from '../lib/finance';
import { OutlookChart } from '../ui/charts';
import { useCountUp } from '../ui/pace';
import { FlowBars, MonthTimeline, PlanBar, Swatch, ARROW_IN, ARROW_OUT } from '../ui/plan';
import { monthPlan, usualUnbudgeted, suggestRepeats, dayKey } from '../lib/plan';

// What this month and next month are likely to leave over. Income and bills
// the person marked as repeating (Recurring) are counted at their own
// frequency, card EMIs at their schedule, and every budget as money that will
// be spent. Below it, the usual month from the last three full months (the
// classic forecastNextMonth, a plain 3-month average) is kept as it was.

const UP = 'M12 19V5M6 11l6-6 6 6';
const DOWN = 'M12 5v14M6 13l6 6 6-6';
const CLOCK = 'M12 7v5l3 2M12 21a9 9 0 1 1 0-18 9 9 0 0 1 0 18z';
const INCOME = '#0D9488';
const SPENDING = '#C2410C';
const pctText = (v) => `${Math.abs(v).toFixed(1)}%`;
const STATUS = {
  recorded: { icon: P.check, bg: '#DDF3EC', fg: '#067647', word: 'recorded' },
  paid: { icon: P.check, bg: '#EEF4F2', fg: '#526663', word: 'marked paid' },
  late: { icon: 'M12 8v5M12 16.5v.01', bg: '#FDE4DD', fg: '#B42318', word: 'not recorded yet' },
  upcoming: { icon: CLOCK, bg: '#EEF4F2', fg: '#37524E', word: 'to come' },
};

export default function Forecast() {
  const { transactions = [], currency, categories = [], recurringTransactions = [], emiLoans = [], budgets = {}, addRecurringTransaction } = useApp();
  const m = (v) => money(v, currency);
  const ms = (v) => moneyShort(v, currency);
  const now = new Date();
  const monthKey = `${now.getFullYear()}-${now.getMonth()}`;

  // ---- The plan for this month and next ----
  const [which, setWhich] = useState('this');
  const plans = useMemo(() => {
    const at = new Date();
    const next = addMonths(new Date(at.getFullYear(), at.getMonth(), 1), 1);
    const base = { transactions, recurring: recurringTransactions, emiLoans, budgets, categories, now: at };
    return {
      this: monthPlan({ ...base, year: at.getFullYear(), month: at.getMonth() }),
      next: monthPlan({ ...base, year: next.getFullYear(), month: next.getMonth() }),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transactions, recurringTransactions, emiLoans, budgets, categories, monthKey]);
  const plan = plans[which];
  const usual = useMemo(() => usualUnbudgeted({ transactions, budgets, categories, now: new Date() }), [transactions, budgets, categories]);
  const ideas = useMemo(() => suggestRepeats({ transactions, recurring: recurringTransactions, now: new Date() }), [transactions, recurringTransactions]);
  const saved = useCountUp(Math.abs(plan.savings));
  const [picked, setPicked] = useState(null);
  useEffect(() => setPicked(null), [which]);

  const [toast, setToast] = useState(null);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState('');
  const toastTimer = useRef(null);
  useEffect(() => () => clearTimeout(toastTimer.current), []);
  const mark = async (s) => {
    setBusy(s.key); setError('');
    try {
      await addRecurringTransaction({ type: s.kind === 'income' ? 'income' : 'expense', description: s.description, category: s.category, amount: s.amount, frequency: s.f.id, nextDue: dayKey(s.next), reminder: s.kind !== 'income', sourceId: String(s.sourceId), ...(s.dayRule ? { dayRule: s.dayRule } : {}) });
      clearTimeout(toastTimer.current);
      setToast({ title: `${s.description} repeats ${s.f.every}`, detail: 'Counted in the forecast from now on', at: Date.now() });
      toastTimer.current = setTimeout(() => setToast(null), 4000);
    } catch (err) {
      console.error('Spentro: mark repeat failed', err);
      setError("Couldn't save it. Check your connection and try again.");
    } finally { setBusy(null); }
  };

  const days = getDaysInMonth(plan.start);
  const daysLeft = plan.isCurrent ? days - plan.today + 1 : days;
  const perDay = plan.spending.budgetLeft / Math.max(1, daysLeft);
  const short = plan.savings < 0;
  const unbudgetedExtra = Math.max(0, usual.total - plan.cats.filter((c) => !c.budget).reduce((a, c) => a + c.spent + c.fixed, 0));
  const legend = [
    ['received', plan.income.received], ['coming', plan.income.coming],
    ['spent', plan.spending.spent], ['fixed', plan.spending.fixed], ['budgets', plan.spending.budgetLeft],
    [short ? 'short' : 'saved', Math.abs(plan.savings)],
  ].filter(([, v]) => v > 0.5);
  const legendName = { received: plan.isCurrent ? 'in so far' : 'in already', coming: 'to come in', spent: 'spent', fixed: 'fixed to come', budgets: 'left in budgets', saved: 'saved', short: 'short' };
  const scaleCat = Math.max(1, ...plan.cats.map((c) => c.expected));
  const pickedEvent = plan.events.find((e) => e.key === picked);
  const flowLabel = `${plan.label}: ${m(plan.income.total)} coming in, ${m(plan.spending.total)} going out, ${short ? `${m(-plan.savings)} short` : `${m(plan.savings)} saved`}. Out is ${m(plan.spending.spent)} spent, ${m(plan.spending.fixed)} fixed still to come and ${m(plan.spending.budgetLeft)} left in budgets.`;

  // ---- The usual month: last three full months ----
  const fc = useMemo(() => forecastNextMonth(transactions), [transactions]);
  const past = useMemo(() => [3, 2, 1].map((i) => {
    const d = subMonths(new Date(), i);
    const tx = getTransactionsForMonth(transactions, d.getFullYear(), d.getMonth());
    const totals = calculateTotals(tx);
    return { label: format(d, 'MMM'), long: format(d, 'MMMM yyyy'), income: totals.income, expenses: totals.expenses, cats: getCategoryTotals(tx.filter((t) => t.type === 'expense')) };
  }), [transactions]);
  const current = useMemo(() => {
    const d = new Date();
    const tx = getTransactionsForMonth(transactions, d.getFullYear(), d.getMonth());
    return { expenses: calculateTotals(tx).expenses, cats: getCategoryTotals(tx.filter((t) => t.type === 'expense')) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transactions, monthKey]);
  const rows = useMemo(() => {
    const names = new Set(past.flatMap((p) => Object.keys(p.cats)));
    return [...names]
      .map((name) => {
        const amount = Math.round(past.reduce((s, p) => s + (p.cats[name] || 0), 0) / 3);
        const last = past[2].cats[name] || 0;
        return { name, amount, last, change: last > 0 ? ((amount - last) / last) * 100 : null, soFar: current.cats[name] || 0 };
      })
      .filter((r) => r.amount > 0)
      .sort((a, b) => b.amount - a.amount);
  }, [past, current]);
  const hasData = past.some((p) => p.income > 0 || p.expenses > 0);
  const monthName = format(now, 'MMMM');
  const span = `${past[0].label} to ${past[2].label}`;
  const spendTrend = Number.isFinite(fc.trends.expenses) ? fc.trends.expenses : null;
  const incomeTrend = Number.isFinite(fc.trends.income) ? fc.trends.income : null;
  const left = fc.income - fc.expenses;
  const day = now.getDate();
  const used = fc.expenses > 0 ? (current.expenses / fc.expenses) * 100 : 0;
  const top = Math.max(1, ...rows.map((r) => r.amount));
  const points = [
    ...past.map((p) => ({ label: p.label, long: p.long, values: { income: p.income, expenses: p.expenses } })),
    { label: format(now, 'MMM'), long: format(now, 'MMMM yyyy'), forecast: true, values: { income: fc.income, expenses: fc.expenses } },
  ];
  const series = [{ key: 'income', name: 'Income', color: INCOME }, { key: 'expenses', name: 'Spending', color: SPENDING }];
  let incomeNote = 'No change';
  if (incomeTrend === null) incomeNote = `Average of ${span}`;
  else if (Math.abs(incomeTrend) >= 0.05) incomeNote = `${incomeTrend > 0 ? 'Up' : 'Down'} ${pctText(incomeTrend)} since ${past[0].label}`;

  const counts = { in: plan.events.filter((e) => e.kind === 'income').length, out: plan.events.filter((e) => e.kind === 'expense').length };

  return (
    <>
      <div className="sp-topbar">
        <BackLink to="/menu" label="Back" />
        <Link to="/trends" className="sp-btn sp-btn-ghost sp-btn-sm" style={{ height: 46, padding: '0 16px' }}><Ico d={P.trend} size={16} stroke={2.2} color="#0F766E" />By category</Link>
      </div>
      <header className="sp-rise" style={{ padding: '10px 24px 0', fontFamily: 'var(--sp-display)', letterSpacing: '-0.025em' }}>
        <h1 style={{ margin: 0, fontSize: 34, fontWeight: 600 }}>Forecast</h1>
        <p style={{ margin: 0, fontSize: 20, color: '#6B807C' }}>{format(now, 'MMMM yyyy')} outlook</p>
      </header>

      <div style={{ padding: '16px 16px 0' }}>
        <Seg label="Month" value={which} onChange={setWhich} options={[{ id: 'this', label: plans.this.label }, { id: 'next', label: plans.next.label }]} />
      </div>

      <section className="sp-hero sp-rise sp-d1" aria-label={`${plan.label} savings`} style={{ marginTop: 12 }}>
        <img className="sp-wave" src={WAVE} alt="" />
        <div style={{ padding: '0 12px', display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <div style={{ fontSize: 11, letterSpacing: '.08em', textTransform: 'uppercase', fontWeight: 700, color: short ? '#FECACA' : '#9FE3D4' }}>{short ? 'Likely short' : 'Likely saved'}</div>
            <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '4px 10px' }}>
              <strong className="sp-money" data-savings={Math.round(plan.savings)} style={{ fontSize: 46, lineHeight: 1.1, color: short ? '#FED7D7' : '#FFFFFF', whiteSpace: 'nowrap' }}>{short ? '−' : ''}{ms(saved)}</strong>
              {(short || plan.rate !== null) && (
                <span key={which} className="sp-badge sp-pop" style={{ animationDelay: '.6s', background: short ? 'rgba(252,165,165,.2)' : 'rgba(94,234,212,.18)', color: short ? '#FECACA' : '#CCFBF1' }}>
                  {short ? 'out is more than in' : `${Math.round(plan.rate * 100)}% of income`}
                </span>
              )}
            </div>
          </div>
          <FlowBars key={which} plan={plan} label={flowLabel} />
          <div aria-hidden="true" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '8px 10px' }}>
            {legend.map(([k, v]) => (
              <div key={k} style={{ display: 'flex', flexDirection: 'column', gap: 1, minWidth: 0 }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 10, color: '#C6EEE4', whiteSpace: 'nowrap' }}><Swatch k={k} />{legendName[k]}</span>
                <strong className="sp-money" style={{ fontSize: 14, color: '#FFFFFF', whiteSpace: 'nowrap' }}>{ms(v)}</strong>
              </div>
            ))}
          </div>
        </div>
        <div className="sp-tiles" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
          {[
            { k: 'in', v: ms(plan.income.total), icon: ARROW_IN, color: '#0B7A5C' },
            { k: 'out', v: ms(plan.spending.total), icon: ARROW_OUT },
            { k: 'a day', v: ms(perDay), icon: P.calendar, sub: 'in budgets' },
          ].map((t) => (
            <div key={t.k} className="sp-tile" style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 5, color: '#526663' }}><Ico d={t.icon} size={13} stroke={2.6} /><span className="sp-k">{t.k}</span></span>
              <strong className="sp-money" style={{ fontSize: 17, whiteSpace: 'nowrap', color: t.color || '#0A1F1C' }}>{t.v}</strong>
              {t.sub && <span style={{ fontSize: 10, color: '#7D928E' }}>{t.sub}</span>}
            </div>
          ))}
        </div>
      </section>

      {(plan.marked.income === 0 || Object.values(budgets || {}).every((v) => !(Number(v) > 0))) && (
        <section className="sp-card" aria-label="Sharpen the forecast" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, padding: 14 }}>
          <span className="sp-ic" style={{ width: 34, height: 34, background: '#FDF0D5', color: '#9A5B00' }}><Ico d={P.sparkle} size={16} /></span>
          <span style={{ flex: 1, minWidth: 120, fontSize: 13, fontWeight: 600 }}>{plan.marked.income === 0 ? 'No regular income marked' : 'No budgets yet'}</span>
          {plan.marked.income === 0 && <Link to="/recurring?add=income" className="sp-btn sp-btn-dark sp-btn-sm" style={{ height: 40 }}><Ico d={P.plus} size={14} stroke={2.6} />Income</Link>}
          {Object.values(budgets || {}).every((v) => !(Number(v) > 0)) && <Link to="/budget" className="sp-btn sp-btn-ghost sp-btn-sm" style={{ height: 40 }}>Budgets</Link>}
        </section>
      )}

      <section className="sp-card sp-rise sp-d2" aria-label={`What repeats in ${plan.label}`} style={{ padding: '18px 14px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '0 4px 12px' }}>
          <h2 className="sp-h2">Repeats</h2>
          <span style={{ display: 'flex', gap: 6 }}>
            <span className="sp-badge" style={{ background: '#DDF3EC', color: '#075E46' }}><Ico d={ARROW_IN} size={11} stroke={3} />{counts.in}</span>
            <span className="sp-badge" style={{ background: '#FDF0D5', color: '#7A4700' }}><Ico d={ARROW_OUT} size={11} stroke={3} />{counts.out}</span>
          </span>
        </div>
        {plan.events.length > 0 ? (
          <>
            <MonthTimeline key={which} days={days} today={plan.isCurrent ? plan.today : null} events={plan.events} picked={picked} onPick={setPicked} label={`${plan.events.length} repeating items in ${plan.label}`} />
            <ul style={{ listStyle: 'none', margin: '12px 0 0', padding: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
              {plan.events.map((e) => {
                const st = STATUS[e.status];
                const on = picked === e.key;
                const dim = e.status === 'recorded' || e.status === 'paid';
                return (
                  <li key={e.key}>
                    <button type="button" onClick={() => setPicked(on ? null : e.key)} aria-pressed={on} aria-label={`${e.name}, ${e.kind === 'income' ? 'income' : 'spending'} ${m(e.amount)}${e.date ? ` on ${format(e.date, 'd MMMM')}` : ''}, ${st.word}`} style={{ width: '100%', display: 'grid', gridTemplateColumns: '40px minmax(0, 1fr) auto 26px', alignItems: 'center', gap: 10, padding: '8px 6px', borderRadius: 16, background: on ? '#F1F7F5' : 'transparent', textAlign: 'left', color: 'inherit', opacity: dim ? 0.62 : 1 }}>
                      <span style={{ width: 40, height: 40, borderRadius: 12, background: e.kind === 'income' ? '#DDF3EC' : '#FDF0D5', color: e.kind === 'income' ? '#075E46' : '#7A4700', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', lineHeight: 1.05 }}>
                        <strong style={{ fontSize: 14 }}>{e.date ? format(e.date, 'd') : '–'}</strong>
                        <span style={{ fontSize: 9 }}>{e.date ? format(e.date, 'EEE') : ''}</span>
                      </span>
                      <span style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}>
                        <strong style={{ fontSize: 14, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{e.name}</strong>
                        <span className="sp-k" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{e.source === 'emi' ? `EMI ${e.sub}` : e.freq.every}</span>
                      </span>
                      <strong className="sp-money" style={{ fontSize: 15, color: e.kind === 'income' ? '#0B7A5C' : '#0A1F1C', textDecoration: dim ? 'line-through' : 'none' }}>{e.kind === 'income' ? '+' : ''}{ms(e.amount)}</strong>
                      <span className="sp-ic" aria-hidden="true" style={{ width: 26, height: 26, background: st.bg, color: st.fg }}><Ico d={st.icon} size={13} stroke={2.6} /></span>
                    </button>
                  </li>
                );
              })}
            </ul>
            {pickedEvent && <p className="sp-k sp-fade" aria-live="polite" style={{ margin: '8px 6px 0' }}>{pickedEvent.name} · {STATUS[pickedEvent.status].word}</p>}
          </>
        ) : (
          <p className="sp-k" style={{ margin: '0 4px 4px' }}>Nothing marked repeats in {plan.label}.</p>
        )}
        <div style={{ display: 'flex', gap: 6, marginTop: 12, padding: '0 4px' }}>
          <Link to="/recurring?add=income" className="sp-chip" style={{ height: 38, textDecoration: 'none' }}><Ico d={P.plus} size={13} stroke={2.6} />Income</Link>
          <Link to="/recurring?add=expense" className="sp-chip" style={{ height: 38, textDecoration: 'none' }}><Ico d={P.plus} size={13} stroke={2.6} />Bill</Link>
          <Link to="/recurring" className="sp-chip" style={{ height: 38, textDecoration: 'none', marginLeft: 'auto' }}>All<Ico d={P.arrow} size={13} stroke={2.4} /></Link>
        </div>
      </section>

      {ideas.length > 0 && (
        <section className="sp-card" aria-label="Looks like it repeats" style={{ padding: '18px 14px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '0 4px 10px' }}>
            <Ico d={P.sparkle} size={16} color="#7C5CDB" />
            <h2 className="sp-h2" style={{ fontSize: 16 }}>Found in your history</h2>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {ideas.map((s) => (
              <div key={s.key} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 6px' }}>
                <span className="sp-ic" style={{ width: 34, height: 34, background: s.kind === 'income' ? '#DDF3EC' : '#FDF0D5', color: s.kind === 'income' ? '#075E46' : '#7A4700' }}><Ico d={s.kind === 'income' ? ARROW_IN : ARROW_OUT} size={15} stroke={2.6} /></span>
                <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
                  <strong style={{ fontSize: 14, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.description} <span className="sp-money" style={{ color: s.kind === 'income' ? '#0B7A5C' : '#0A1F1C' }}>{s.kind === 'income' ? '+' : ''}{ms(s.amount)}</span></strong>
                  <span className="sp-k">{s.f.every}{s.dayRule === 'last-working-day' ? ' · last working day' : ''} · seen {s.count}×</span>
                </span>
                <button type="button" className="sp-btn sp-btn-dark sp-btn-sm" disabled={busy === s.key} onClick={() => mark(s)} aria-label={`Mark ${s.description} as repeating ${s.f.every}`} style={{ height: 38 }}>
                  <Ico d={P.repeat} size={13} stroke={2.6} />{busy === s.key ? 'Saving…' : 'Mark'}
                </button>
              </div>
            ))}
          </div>
          {error && <p style={{ margin: '8px 6px 0', fontSize: 12, color: '#9F3412' }}>{error}</p>}
        </section>
      )}

      {plan.cats.length > 0 && (
        <section className="sp-card" aria-label={`${plan.label} spending plan`} style={{ padding: '18px 14px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '0 4px 6px' }}>
            <h2 className="sp-h2">Spending plan</h2>
            <strong className="sp-money" style={{ fontSize: 15 }}>{ms(plan.spending.total)}</strong>
          </div>
          <div aria-hidden="true" style={{ display: 'flex', gap: 12, padding: '0 4px 12px', fontSize: 11, color: '#526663' }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}><span style={{ width: 10, height: 10, borderRadius: 3, background: '#0B3F38' }} />spent</span>
            <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}><span style={{ width: 10, height: 10, borderRadius: 3, background: 'repeating-linear-gradient(135deg, #D97706 0 3px, rgba(217,119,6,.4) 3px 6px)' }} />fixed</span>
            <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}><span style={{ width: 10, height: 10, borderRadius: 3, background: 'rgba(13,148,136,.28)' }} />budget left</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {plan.cats.map((c, i) => {
              const look = catLook(c.name, categories);
              return (
                <div key={c.name} data-cat={c.name} role="img" aria-label={`${c.name}: ${m(c.expected)} expected. ${m(c.spent)} spent${c.fixed ? `, ${m(c.fixed)} fixed to come` : ''}${c.room ? `, ${m(c.room)} left in its budget` : ''}${c.budget ? '' : ', no budget'}${c.over ? ', over budget' : ''}.`} style={{ display: 'grid', gridTemplateColumns: '32px minmax(0, 1fr)', gap: '4px 10px', alignItems: 'center', padding: '0 4px' }}>
                  <span className="sp-ic" style={{ gridRow: 'span 2', width: 32, height: 32, fontSize: 15, background: look.tint, color: look.ink }}>{look.emoji || <Ico d={look.d} size={15} />}</span>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                    <strong style={{ fontSize: 13, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.name}</strong>
                    {!c.budget && <span className="sp-badge" style={{ background: '#EEF4F2', color: '#526663', padding: '2px 7px', fontSize: 10 }}>no budget</span>}
                    {c.over && <span className="sp-badge" style={{ background: '#FDE4DD', color: '#9F3412', padding: '2px 7px', fontSize: 10 }}>over</span>}
                    <strong className="sp-money" style={{ marginLeft: 'auto', fontSize: 14 }}>{ms(c.expected)}</strong>
                  </span>
                  <PlanBar key={which} cat={c} scale={scaleCat} delay={0.05 * i} />
                </div>
              );
            })}
          </div>
          {unbudgetedExtra > 1 && (
            <Link to="/budget" style={{ marginTop: 14, display: 'flex', alignItems: 'center', gap: 8, padding: '10px 12px', borderRadius: 14, background: '#FDF0D5', color: '#7A4700', fontSize: 12, fontWeight: 600, textDecoration: 'none' }}>
              <Ico d="M12 8v5M12 16.5v.01" size={14} stroke={2.8} />
              <span style={{ flex: 1 }}>Usually +{ms(unbudgetedExtra)} on categories without a budget</span>
              <Ico d={P.arrow} size={14} stroke={2.4} />
            </Link>
          )}
        </section>
      )}

      <div className="sp-label">Your usual month</div>
      {!hasData ? (
        <div className="sp-card sp-empty">
          <span className="sp-ic" style={{ width: 64, height: 64, background: '#EEF5F3', color: '#0F766E' }}><Ico d={P.forecast} size={26} /></span>
          <strong style={{ fontSize: 16, fontWeight: 600 }}>Not enough history yet</strong>
          <span style={{ fontSize: 13, color: '#526663', lineHeight: 1.5 }}>The usual month averages your last 3 full months ({span}). Once those months have entries, it shows up here.</span>
          <Link to="/add" className="sp-btn sp-btn-dark" style={{ marginTop: 6 }}>Add an entry</Link>
        </div>
      ) : (
        <>
          <section className="sp-card" aria-label={`${monthName} forecast`} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div>
              <div className="sp-k">Predicted spending</div>
              <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '0 10px' }}>
                <span className="sp-money" data-usual-spend style={{ fontSize: 32, lineHeight: 1.15, fontWeight: 600, whiteSpace: 'nowrap' }}>{ms(fc.expenses)}</span>
                {spendTrend !== null && Math.abs(spendTrend) >= 0.05 && (
                  <span className="sp-badge" style={{ background: '#EEF4F2', color: '#37524E' }}>
                    <Ico d={spendTrend > 0 ? UP : DOWN} size={12} stroke={3} /><span className="sp-sr">{spendTrend > 0 ? 'Up' : 'Down'} </span>{pctText(spendTrend)}
                  </span>
                )}
              </div>
              <div className="sp-k">Average of {span}</div>
            </div>
            {fc.expenses > 0 && (
              <div>
                <div role="img" aria-label={`${m(current.expenses)} spent so far, ${used.toFixed(0)} percent of the usual month, on day ${day} of ${getDaysInMonth(now)}`} style={{ position: 'relative', height: 10, borderRadius: 5, background: '#EEF4F2' }}>
                  <span className="sp-fillx" style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${Math.min(100, used)}%`, borderRadius: 5, background: used > 100 ? '#C2410C' : '#0D9488' }} />
                  <span aria-hidden="true" style={{ position: 'absolute', top: -4, bottom: -4, left: `calc(${(day / getDaysInMonth(now)) * 100}% - 1px)`, width: 2, borderRadius: 1, background: '#0A1F1C', opacity: 0.45 }} />
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, marginTop: 6, fontSize: 12, color: '#526663' }}>
                  <span>{ms(current.expenses)} spent so far</span><span style={{ whiteSpace: 'nowrap' }}>Day {day} of {getDaysInMonth(now)}</span>
                </div>
              </div>
            )}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
              <div style={{ padding: 12, borderRadius: 16, background: '#F6FAF9' }}>
                <div className="sp-k">Predicted income</div>
                <strong className="sp-money" style={{ display: 'block', fontSize: 17, whiteSpace: 'nowrap', color: '#0B7A5C' }}>{ms(fc.income)}</strong>
                <span style={{ display: 'block', fontSize: 11, color: '#526663' }}>{incomeNote}</span>
              </div>
              <div style={{ padding: 12, borderRadius: 16, background: '#F6FAF9' }}>
                <div className="sp-k">{left >= 0 ? 'Likely left over' : 'Likely short'}</div>
                <strong className="sp-money" style={{ display: 'block', fontSize: 17, whiteSpace: 'nowrap', color: left >= 0 ? '#0A1F1C' : '#9F3412' }}>{ms(Math.abs(left))}</strong>
                <span style={{ display: 'block', fontSize: 11, color: '#526663' }}>{fc.income > 0 ? `${Math.round((Math.abs(left) / fc.income) * 100)}% of income` : 'No income expected'}</span>
              </div>
            </div>
          </section>

          <section className="sp-card" aria-label="Income and spending">
            <h2 className="sp-h2" style={{ margin: '0 0 12px' }}>Income and spending</h2>
            <OutlookChart
              points={points}
              series={series}
              format={ms}
              label={`Income and spending for ${span}, and the usual-month forecast: income ${m(fc.income)}, spending ${m(fc.expenses)}`}
            />
            <p style={{ margin: '8px 4px 0', fontSize: 12, color: '#526663' }}>Dotted lines and hollow points are the forecast. Hover or tap a month for its figures.</p>
          </section>

          {rows.length > 0 && (
            <section className="sp-card" aria-label={`${monthName} by category`}>
              <h2 className="sp-h2" style={{ margin: 0 }}>Usual month by category</h2>
              <p style={{ margin: '2px 0 12px', fontSize: 13, color: '#526663' }}>Average spend, largest first</p>
              <div className="sp-stagger" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {rows.map((r) => {
                  const look = catLook(r.name, categories);
                  let note = `None in ${past[2].label}`;
                  if (r.change !== null) note = Math.abs(r.change) < 0.5 ? `Same as ${past[2].label}` : `${r.change > 0 ? '+' : '−'}${Math.abs(r.change).toFixed(0)}% vs ${past[2].label}`;
                  return (
                    <div key={r.name} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <span className="sp-ic" style={{ width: 34, height: 34, fontSize: 16, background: look.tint, color: look.ink }}>{look.emoji || <Ico d={look.d} size={16} />}</span>
                        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
                          <strong style={{ fontSize: 14, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.name}</strong>
                          <span style={{ fontSize: 11, color: '#526663', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{note}{r.soFar > 0 ? ` · ${ms(r.soFar)} so far` : ''}</span>
                        </div>
                        <strong className="sp-money" style={{ fontSize: 15, fontWeight: 700, whiteSpace: 'nowrap' }}>{ms(r.amount)}</strong>
                      </div>
                      <div className="sp-track" role="img" aria-label={`${r.name}: ${m(r.amount)} predicted`}><span style={{ width: `${(r.amount / top) * 100}%`, background: '#0D9488' }} /></div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </>
      )}

      <section className="sp-card" style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
        <span className="sp-ic" style={{ width: 42, height: 42, flex: 'none', background: '#E7F5F1', color: '#0F766E' }}><Ico d={P.calendar} size={19} /></span>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <strong style={{ fontSize: 15, fontWeight: 600 }}>How the forecast works</strong>
          <span style={{ fontSize: 13, lineHeight: 1.5, color: '#526663' }}>
            Savings count what's already in and out, the income and bills you marked as repeating (at their own frequency), card EMIs still to post, and each budget as money you'll spend. Categories without a budget only count what's spent or marked. The usual month averages your last 3 full months ({span}). Moving money between your own wallets isn't counted.
          </span>
        </div>
      </section>
      <div className="sp-spacer" />
      {toast && <Toast key={toast.at} title={toast.title} detail={toast.detail} />}
    </>
  );
}
