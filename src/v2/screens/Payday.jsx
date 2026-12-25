import React, { useMemo, useState } from 'react';
import { format, differenceInCalendarDays } from 'date-fns';
import { useApp } from '../../hooks/useAppContext';
import { Link, navigate } from '../router';
import { BackLink, Ico, Note, WAVE } from '../ui/kit';
import { P } from '../ui/icons';
import { money, moneyShort } from '../lib/finance';
import { freqOf, ruleOf, ruleLabel, suggestRepeats, kindOf, statusOf } from '../lib/plan';
import { useNotRepeats } from '../lib/notRepeats';
import { paydays } from '../lib/payday';
import { PaydayChart, SERIES } from '../ui/charts';
import useBillingSync from '../lib/useBillingSync';

// What each pay leaves once the credit card bills it has to cover are paid.
// The pay is the income marked as repeating in Recurring, on its own day (the
// month's last working day, for example). Each pay covers the card bills due
// from that day up to the next pay. Nothing here is saved, apart from marking
// a salary found in the history as repeating, which the person asks for.

const BILLS = SERIES[1];
const LEFT = SERIES[0];
const stripes = (c) => `repeating-linear-gradient(135deg, ${c} 0 2.5px, ${c}4D 2.5px 5px)`;
const KIND = {
  made: { word: 'Statement made', bg: '#FDF0D5', fg: '#7A4700' },
  open: { word: 'Cycle open', bg: '#E4ECFD', fg: '#1E40AF' },
  later: { word: 'Coming cycle', bg: '#EEF4F2', fg: '#37524E' },
};
const readLikely = () => { try { return localStorage.getItem('spentro.payday.likely') !== 'off'; } catch { return true; } };

export default function Payday() {
  useBillingSync();
  const { wallets = [], transactions = [], emiLoans = [], recurringTransactions = [], currency } = useApp();
  const notRepeats = useNotRepeats();
  const m = (v) => money(v, currency);
  const ms = (v) => moneyShort(v, currency);
  const [likely, setLikelyState] = useState(readLikely);
  const setLikely = (v) => { setLikelyState(v); try { localStorage.setItem('spentro.payday.likely', v ? 'on' : 'off'); } catch { /* not kept */ } };
  const plan = useMemo(() => paydays({ wallets, transactions, emiLoans, recurring: recurringTransactions, now: new Date(), likely }), [wallets, transactions, emiLoans, recurringTransactions, likely]);
  const [picked, setPicked] = useState(null);

  const windows = plan.windows;
  const index = Math.max(0, windows.findIndex((w) => w.key === picked));
  const w = windows[index] || null;
  const pay = plan.pay;

  // No pay set up yet: point to the income found in the entries, which is
  // set up (how often, which day, how long) in Recurring.
  const found = useMemo(() => (pay ? [] : suggestRepeats({ transactions, recurring: recurringTransactions, dismissed: notRepeats.list, now: new Date(), limit: 12 }).filter((s) => s.kind === 'income' && s.f.months).slice(0, 2)), [pay, transactions, recurringTransactions, notRepeats.list]);
  const resting = pay ? null : (recurringTransactions || []).find((r) => r && kindOf(r) === 'income' && statusOf(r) !== 'active');

  const top = (
    <>
      <div className="sp-topbar">
        <BackLink to="/menu" label="Back" />
        <Link to="/recurring" className="sp-btn sp-btn-ghost sp-btn-sm" style={{ height: 46, padding: '0 16px' }}><Ico d={P.repeat} size={16} stroke={2.2} color="#0F766E" />Pay day</Link>
      </div>
      <header className="sp-rise" style={{ padding: '10px 24px 0', fontFamily: 'var(--sp-display)', letterSpacing: '-0.025em' }}>
        <h1 style={{ margin: 0, fontSize: 34, fontWeight: 600 }}>After card bills</h1>
        <p style={{ margin: 0, fontSize: 17, color: '#6B807C' }}>What each pay leaves once your card bills are paid</p>
      </header>
    </>
  );

  if (!pay) {
    return (
      <>
        {top}
        <section className="sp-card sp-empty sp-rise sp-d1" style={{ marginTop: 18 }}>
          <span className="sp-ic" style={{ width: 64, height: 64, background: '#DDF3EC', color: '#075E46' }}><Ico d={P.calendar} size={26} /></span>
          <strong style={{ fontSize: 16, fontWeight: 600 }}>{resting ? `${resting.description} is ${statusOf(resting) === 'paused' ? 'paused' : 'ended'}` : 'No repeating income yet'}</strong>
          <span style={{ fontSize: 13, color: '#526663', lineHeight: 1.5 }}>{resting
            ? `${statusOf(resting) === 'paused' ? 'Resume' : 'Start'} it in Recurring to work out what each pay leaves.`
            : "Set up your salary in Recurring: how often it comes and on which day, such as the month's last working day. Each pay here is worked out from it."}</span>
          {found.map((s) => (
            <div key={s.key} style={{ alignSelf: 'stretch', padding: '12px 14px', borderRadius: 18, background: '#F1F7F5', display: 'flex', alignItems: 'center', gap: 10, textAlign: 'left' }}>
              <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                <span style={{ fontSize: 11, fontWeight: 600, color: '#4B3A9E' }}>Found in your entries</span>
                <strong style={{ fontSize: 14, fontWeight: 600 }}>{s.description} <span className="sp-money" style={{ color: '#0B7A5C' }}>+{ms(s.amount)}</span></strong>
                <span style={{ fontSize: 12, color: '#526663' }}>{s.f.every}{s.dayRule === 'last-working-day' ? ', on the last working day' : ''} · seen {s.count} times</span>
              </span>
              <button type="button" className="sp-btn sp-btn-dark sp-btn-sm" onClick={() => navigate(`/recurring?suggest=${encodeURIComponent(s.key)}`)} style={{ flex: 'none', height: 40 }}>Set up</button>
            </div>
          ))}
          <button type="button" className={found.length || resting ? 'sp-btn sp-btn-ghost' : 'sp-btn sp-btn-dark'} onClick={() => navigate(resting ? '/recurring' : '/recurring?add=income')} style={{ marginTop: 4 }}>
            <Ico d={resting ? P.repeat : P.plus} size={15} stroke={2.4} />{resting ? 'Open Recurring' : 'Add income'}
          </button>
        </section>
        <div className="sp-spacer" />
      </>
    );
  }

  const short = w && w.left < 0;
  const billsAll = w ? w.cardTotal : 0;
  const scale = w ? Math.max(1, w.incomeTotal, billsAll) : 1;
  const chartPoints = windows.map((x) => ({
    key: x.key,
    tick: format(x.start, 'd MMM'),
    sub: format(x.start, 'EEE'),
    label: `${x.received ? 'Pay of' : 'Pay on'} ${format(x.start, 'EEE d MMM yyyy')}`,
    income: x.incomeTotal,
    known: x.cardTotal - x.estimate,
    estimate: x.estimate,
  }));
  const rule = ruleOf(pay);

  return (
    <>
      {top}

      <div role="group" aria-label="Pay" className="sp-hscroll" style={{ gap: 8, padding: '16px 16px 0' }}>
        {windows.map((x, i) => (
          <button key={x.key} type="button" className="sp-chip" aria-pressed={i === index} onClick={() => setPicked(x.key)} style={{ height: 'auto', minHeight: 52, padding: '6px 14px', flexDirection: 'column', alignItems: 'flex-start', gap: 1 }}>
            <span style={{ fontSize: 13, fontWeight: 600 }}>{format(x.start, 'EEE d MMM')}</span>
            <span style={{ fontSize: 11, opacity: 0.8 }}>{x.left < 0 ? `${ms(-x.left)} short` : `${ms(x.left)} left`}</span>
          </button>
        ))}
      </div>

      {w && (
        <section className="sp-hero sp-rise sp-d1" aria-label="Left from this pay" style={{ marginTop: 12 }}>
          <img className="sp-wave" src={WAVE} alt="" />
          <div style={{ padding: '0 12px', display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div>
              <div style={{ fontSize: 11, letterSpacing: '.08em', textTransform: 'uppercase', fontWeight: 700, color: short ? '#FECACA' : '#9FE3D4' }}>
                {short ? 'Short' : 'Left'} from {w.received ? 'the pay of' : 'your pay on'} {format(w.start, 'd MMM')}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '4px 10px' }}>
                <strong className="sp-money" data-left={Math.round(w.left)} style={{ fontSize: 44, lineHeight: 1.1, color: short ? '#FED7D7' : '#FFFFFF', whiteSpace: 'nowrap' }}>{short ? '−' : ''}{ms(Math.abs(w.left))}</strong>
                <span key={w.key} className="sp-badge sp-pop" style={{ animationDelay: '.5s', background: short ? 'rgba(252,165,165,.2)' : 'rgba(94,234,212,.18)', color: short ? '#FECACA' : '#CCFBF1' }}>
                  {short ? 'card bills are more than the pay' : `${Math.round((w.left / Math.max(1, w.incomeTotal)) * 100)}% of it`}
                </span>
              </div>
            </div>
            <div role="img" aria-label={`Pay ${m(w.incomeTotal)}, card bills ${m(billsAll)}${w.estimate > 0 ? ` (${m(w.estimate)} of it usual spending, estimated)` : ''}, ${short ? 'short' : 'left'} ${m(Math.abs(w.left))}`} style={{ display: 'flex', gap: 2, height: 18, borderRadius: 7, background: 'rgba(255,255,255,.07)', overflow: 'hidden' }}>
              {[['bills', billsAll - w.estimate, '#FDBA74'], ['likely', w.estimate, stripes('#FDBA74')], ['left', Math.max(0, w.left), 'rgba(94,234,212,.9)']].filter(([, v]) => v > 0).map(([k, v, bg]) => (
                <span key={`${w.key}-${k}`} style={{ flex: 'none', width: `${(v / scale) * 100}%`, minWidth: 3, height: '100%', borderRadius: 5, background: bg, transformOrigin: 'left', animation: 'sp-fillx 1s var(--sp-out) both' }} />
              ))}
            </div>
            <div aria-hidden="true" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '8px 10px' }}>
              {[['Pay', w.incomeTotal, 'rgba(255,255,255,.25)'], ['Card bills', billsAll, '#FDBA74'], [short ? 'Short' : 'Left', Math.abs(w.left), short ? '#FCA5A5' : '#5EEAD4']].map(([k, v, c]) => (
                <div key={k} style={{ display: 'flex', flexDirection: 'column', gap: 1, minWidth: 0 }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 10, color: '#C6EEE4', whiteSpace: 'nowrap' }}><span style={{ width: 10, height: 10, borderRadius: 3, background: c }} />{k}</span>
                  <strong className="sp-money" style={{ fontSize: 14, color: '#FFFFFF', whiteSpace: 'nowrap' }}>{ms(v)}</strong>
                </div>
              ))}
            </div>
          </div>
          <div className="sp-tiles" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
            {[
              { k: 'bills', v: String(w.bills.length), sub: w.bills.length ? `due by ${format(w.bills[w.bills.length - 1].dueDate, 'd MMM')}` : 'none due' },
              { k: 'estimated', v: ms(w.estimate), sub: likely ? 'usual spending' : 'turned off' },
              { k: 'next pay', v: format(w.end, 'd MMM'), sub: `in ${Math.max(0, differenceInCalendarDays(w.end, new Date()))} days` },
            ].map((t) => (
              <div key={t.k} className="sp-tile" style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                <span className="sp-k">{t.k}</span>
                <strong className="sp-money" style={{ fontSize: 17, whiteSpace: 'nowrap' }}>{t.v}</strong>
                <span style={{ fontSize: 10, color: '#7D928E', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{t.sub}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {plan.cards === 0 && <Note tone="info" style={{ margin: '14px 16px 0' }}>No credit cards yet, so nothing is taken off your pay. Add one in Wallets.</Note>}

      <section className="sp-card sp-rise sp-d2" aria-label="Pay by pay" style={{ padding: '18px 14px', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div>
          <h2 className="sp-h2" style={{ margin: 0 }}>Pay by pay</h2>
          <div style={{ fontSize: 12, color: '#526663' }}>{pay.description || 'Salary'} · {ms(pay.amount)} {freqOf(pay.frequency).every}{rule !== 'same' ? `, on the ${ruleLabel(pay).toLowerCase()}` : ''}</div>
        </div>
        <PaydayChart points={chartPoints} selected={index} onSelect={(i) => setPicked(windows[i].key)} format={m} label={`Card bills and what is left from the next ${windows.length} pays`} colors={{ bills: BILLS, left: LEFT }} />
        <div aria-label="Legend" style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 14px', fontSize: 12, color: '#37524E' }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: 3, background: BILLS }} />Card bills</span>
          {likely && <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: 3, background: stripes(BILLS) }} />Usual spending, estimated</span>}
          <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: 3, background: LEFT }} />Left</span>
        </div>
        <label style={{ display: 'flex', alignItems: 'flex-start', gap: 12, padding: '10px 12px', borderRadius: 16, background: '#F1F7F5', cursor: 'pointer' }}>
          <input type="checkbox" checked={likely} onChange={(e) => setLikely(e.target.checked)} style={{ flex: 'none', width: 22, height: 22, marginTop: 1, accentColor: '#0F766E' }} />
          <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span style={{ fontSize: 14, fontWeight: 600 }}>Count usual card spending</span>
            <span style={{ fontSize: 12, color: '#526663', lineHeight: 1.45 }}>Bills not made yet get the card's usual purchases (the average of its last 3 statements), less what is already spent or set to repeat on it.</span>
          </span>
        </label>
      </section>

      {w && (
        <section className="sp-stagger" aria-label={`Card bills paid from the pay of ${format(w.start, 'd MMM')}`} style={{ padding: '0 16px', display: 'flex', flexDirection: 'column', gap: 12, marginTop: 18 }}>
          <h2 className="sp-h2" style={{ margin: '0 4px' }}>Paid from this pay</h2>
          {w.bills.length === 0 && (
            <div className="sp-card sp-empty" style={{ margin: 0 }}>
              <strong style={{ fontSize: 15, fontWeight: 600 }}>No card bills due before {format(w.end, 'd MMM')}</strong>
              <span style={{ fontSize: 13, color: '#526663' }}>The whole pay is left.</span>
            </div>
          )}
          {w.bills.map((b) => <Bill key={b.key} b={b} m={m} ms={ms} />)}

          {(w.income.length > 0 || w.others.length > 0) && (
            <div className="sp-card" style={{ margin: 0, padding: 16, display: 'flex', flexDirection: 'column', gap: 8 }}>
              {w.income.length > 0 && (
                <>
                  <h3 style={{ margin: 0, fontSize: 13, fontWeight: 600 }}>Other income before the next pay</h3>
                  {w.income.map((x) => <Row key={`${x.name}${x.date.getTime()}`} date={x.date} name={x.name} value={`+${m(x.amount)}`} color="#0B7A5C" />)}
                </>
              )}
              {w.others.length > 0 && (
                <>
                  <h3 style={{ margin: w.income.length ? '8px 0 0' : 0, fontSize: 13, fontWeight: 600 }}>Other repeats due before the next pay</h3>
                  {w.others.map((x) => <Row key={`${x.id}${x.date.getTime()}`} date={x.date} name={x.name} value={m(x.amount)} />)}
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '10px 12px', marginTop: 4, borderRadius: 14, background: w.leftAfterAll < 0 ? '#FDE4DD' : '#E2F5F0', fontSize: 13 }}>
                    <span>{w.leftAfterAll < 0 ? 'Short after these too' : 'Left after these too'}</span>
                    <strong className="sp-money" style={{ color: w.leftAfterAll < 0 ? '#9F3412' : '#075E46' }}>{w.leftAfterAll < 0 ? '−' : ''}{m(Math.abs(w.leftAfterAll))}</strong>
                  </div>
                </>
              )}
            </div>
          )}
          <p style={{ margin: '0 4px', fontSize: 12, lineHeight: 1.5, color: '#526663' }}>
            A bill is paid from the last pay before it is due. EMI instalments are on the statement made the day they post; the GST on their interest is on the next one.
          </p>
        </section>
      )}
      <div className="sp-spacer" style={{ flexBasis: 100 }} />
    </>
  );
}

function Row({ date, name, value, color }) {
  return (
    <div style={{ display: 'flex', gap: 10, padding: '7px 0', borderTop: '1px solid #EDF3F1', fontSize: 12 }}>
      <span style={{ width: 78, flex: 'none', color: '#526663', whiteSpace: 'nowrap' }}>{format(date, 'EEE d MMM')}</span>
      <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</span>
      <strong className="sp-money" style={{ color: color || '#0A1F1C' }}>{value}</strong>
    </div>
  );
}

function Bill({ b, m, ms }) {
  const k = KIND[b.kind];
  const overdue = b.kind === 'made' && differenceInCalendarDays(b.dueDate, new Date()) < 0;
  const parts = b.kind === 'made' ? [] : [
    ['sofar', 'Spent so far', b.parts.sofar, BILLS],
    ['emi', 'EMI instalments', b.parts.emi, BILLS],
    ['fees', 'EMI fees to add', b.parts.fees, BILLS],
    ['repeats', 'Repeats on the card', b.parts.repeats, BILLS],
    ['likely', 'Usual spending, estimated', b.parts.likely, stripes(BILLS)],
  ].filter(([, , v]) => v > 0.005);
  return (
    <article className="sp-card" aria-label={`${b.card.name} bill due ${format(b.dueDate, 'd MMM')}`} style={{ margin: 0, padding: 16, display: 'flex', flexDirection: 'column', gap: 10, border: `1.5px solid ${overdue ? '#E8A48E' : '#DCE8E5'}` }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
        <div style={{ minWidth: 0 }}>
          <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{b.card.name}</h3>
          <div style={{ fontSize: 12, color: '#526663' }}>Statement {format(b.statementDate, 'd MMM')} · due <strong style={{ color: overdue ? '#9F3412' : '#37524E' }}>{format(b.dueDate, 'EEE d MMM')}</strong>{overdue ? ' · overdue' : ''}</div>
        </div>
        <span className="sp-badge" style={{ flex: 'none', background: overdue ? '#FDE4DD' : k.bg, color: overdue ? '#9F3412' : k.fg }}>{overdue ? 'Overdue' : k.word}</span>
      </div>
      <strong className="sp-money" style={{ fontFamily: 'var(--sp-display)', fontSize: 28, fontWeight: 600, letterSpacing: '-0.03em' }}>{b.kind === 'made' ? '' : '≈ '}{m(b.total)}</strong>
      {parts.length > 0 && (
        <>
          <div aria-hidden="true" style={{ display: 'flex', gap: 2, height: 10, borderRadius: 999, overflow: 'hidden' }}>
            {[['known', b.total - b.parts.likely, BILLS], ['likely', b.parts.likely, stripes(BILLS)]].filter(([, v]) => v > 0.005).map(([id, v, bg]) => <span key={id} style={{ flex: `${v} 0 0`, minWidth: 3, background: bg }} />)}
          </div>
          {parts.map(([id, name, v, bg]) => (
            <div key={id} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 13 }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#37524E' }}><span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: 3, background: bg }} />{name}</span>
              <strong className="sp-money">{m(v)}</strong>
            </div>
          ))}
          {b.items.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2, paddingTop: 2 }}>
              {b.items.slice(0, 6).map((x, i) => (
                <div key={i} style={{ display: 'flex', gap: 8, fontSize: 11, color: '#526663' }}>
                  <span style={{ width: 44, flex: 'none' }}>{format(x.date, 'd MMM')}</span>
                  <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{x.name}</span>
                  <span className="sp-money">{m(x.amount)}</span>
                </div>
              ))}
            </div>
          )}
        </>
      )}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {b.kind === 'made' && <button type="button" className="sp-btn sp-btn-dark sp-btn-sm" onClick={() => navigate(`/add?type=bill&card=${encodeURIComponent(b.card.id)}&amount=${b.total}`)}>Pay {ms(b.total)}</button>}
        <button type="button" className="sp-btn sp-btn-ghost sp-btn-sm" onClick={() => navigate(`/wallets/billing?card=${encodeURIComponent(b.card.id)}`)}>Billing history</button>
      </div>
    </article>
  );
}
