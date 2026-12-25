import React, { useMemo, useState } from 'react';
import { format, addDays, differenceInCalendarDays, parseISO } from 'date-fns';
import { Ico } from '../ui/kit';
import { P } from '../ui/icons';
import { catLook } from '../lib/look';
import { money, moneyShort, statementParts, chargeKind, STATEMENT_PARTS } from '../lib/finance';
import { StatementChart, SERIES, NEUTRAL } from '../ui/charts';

// Billing history as pictures: one stacked bar per statement (what each bill
// was made of), the average bill, and for the statement picked, how much was
// paid, what is in it, where the purchases went and the biggest ones.
// Statements are named by the month they were made in, as the bank names them.

// Fixed colours in a fixed order, checked together for colour blindness and
// contrast: purchases, EMI principal, interest and GST, EMI fees.
const COLOR = { buy: SERIES[0], emi: SERIES[2], interest: SERIES[1], fees: SERIES[3] };
const PARTS = STATEMENT_PARTS.map((p) => ({ ...p, color: COLOR[p.id] }));
const UP = 'M12 19V5M6 11l6-6 6 6';
const DOWN = 'M12 5v14M6 13l6 6 6-6';
const stripes = (c) => `repeating-linear-gradient(135deg, ${c} 0 2.5px, ${c}4D 2.5px 5px)`;

export default function StatementTrends({ history, currency, categories, look, onOpen }) {
  const m = (v) => money(v, currency);
  const ms = (v) => moneyShort(v, currency);

  // Oldest first, for the chart.
  const all = useMemo(() => history.slice().reverse().map((c) => {
    const detail = statementParts(c);
    return {
      key: c.billingDate.toISOString(),
      cycle: c,
      tick: format(c.nextBillingDate, 'MMM'),
      year: format(c.nextBillingDate, 'yyyy'),
      label: c.isCurrent ? `This cycle · statement on ${format(c.nextBillingDate, 'd MMM')}` : `${format(c.nextBillingDate, 'MMMM yyyy')} statement`,
      parts: detail.parts,
      credits: detail.credits,
      total: c.billedAmount,
      open: c.isCurrent,
      detail,
    };
  }), [history]);

  const ranges = all.length > 12 ? [6, 12, 0] : all.length > 6 ? [6, 0] : [];
  const [range, setRange] = useState(12);
  const [view, setView] = useState('chart');
  const shownRange = ranges.length ? (ranges.includes(range) ? range : 0) : 0;
  const points = shownRange ? all.slice(-shownRange) : all;

  const closed = points.filter((p) => !p.open && p.total > 0);
  const average = closed.length >= 2 ? closed.reduce((s, p) => s + p.total, 0) / closed.length : null;
  const highest = closed.reduce((best, p) => (!best || p.total > best.total ? p : best), null);
  const creditCost = points.reduce((s, p) => s + p.parts.interest + p.parts.fees, 0);

  const fallback = (() => {
    for (let i = points.length - 1; i >= 0; i--) if (!points[i].open && points[i].total > 0) return points[i].key;
    return points.length ? points[points.length - 1].key : null;
  })();
  const [picked, setPicked] = useState(null);
  const selectedKey = points.some((p) => p.key === picked) ? picked : fallback;
  const selected = points.findIndex((p) => p.key === selectedKey);
  const point = selected >= 0 ? points[selected] : null;

  if (!all.length) return null;

  const present = PARTS.filter((s) => points.some((p) => p.parts[s.id] > 0));
  const series = present.length ? present : PARTS.slice(0, 1);
  const anyCredits = points.some((p) => p.credits > 0);
  const anyOpen = points.some((p) => p.open);
  const rangeName = (r) => (r === 6 ? '6 months' : r === 12 ? '1 year' : `All ${all.length}`);
  const chartLabel = `${points.length} statements, ${points[0].tick} ${points[0].year} to ${points[points.length - 1].tick} ${points[points.length - 1].year}${average ? `, average ${ms(average)}` : ''}`;

  return (
    <section className="sp-card sp-rise sp-d2" aria-label="Statements by month" style={{ margin: '18px 16px 0', padding: '18px 14px', display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
        <div style={{ minWidth: 0 }}>
          <h2 className="sp-h2" style={{ margin: 0 }}>Statements by month</h2>
          <div style={{ fontSize: 12, color: '#526663' }}>What each bill was made of</div>
        </div>
        <button type="button" className="sp-chip" aria-pressed={view === 'table'} onClick={() => setView(view === 'table' ? 'chart' : 'table')} style={{ flex: 'none', height: 38, fontSize: 12 }}>
          <Ico d={view === 'table' ? P.bars : P.report} size={13} stroke={2.4} />{view === 'table' ? 'Chart' : 'Table'}
        </button>
      </div>

      {ranges.length > 0 && (
        <div role="group" aria-label="How far back" style={{ display: 'flex', gap: 6 }}>
          {ranges.map((r) => <button key={r} type="button" className="sp-chip" aria-pressed={shownRange === r} onClick={() => setRange(r)} style={{ height: 36, fontSize: 12 }}>{rangeName(r)}</button>)}
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6 }}>
        {[
          ['Average bill', average ? ms(average) : '—', average ? `${closed.length} statements` : 'needs 2 statements'],
          ['Highest', highest ? ms(highest.total) : '—', highest ? format(highest.cycle.nextBillingDate, 'MMM yyyy') : 'no bills yet'],
          ['Cost of credit', ms(creditCost), creditCost > 0 ? 'interest and fees' : 'no interest or fees'],
        ].map(([k, v, sub]) => (
          <div key={k} style={{ padding: '10px 10px', borderRadius: 16, background: '#F1F7F5', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span className="sp-k" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{k}</span>
            <strong className="sp-money" style={{ fontSize: 15, whiteSpace: 'nowrap' }}>{v}</strong>
            <span style={{ fontSize: 10, color: '#6B807C', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{sub}</span>
          </div>
        ))}
      </div>

      {view === 'chart' ? (
        <>
          <StatementChart
            points={points}
            series={series}
            selected={selected >= 0 ? selected : null}
            onSelect={(i) => setPicked(points[i].key)}
            format={m}
            average={average}
            label={chartLabel}
            animKey={shownRange}
          />
          <div aria-label="Legend" style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 14px', fontSize: 12, color: '#37524E' }}>
            {series.map((s) => <span key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 6 }}><span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: 3, background: s.color }} />{s.name}</span>)}
            {anyCredits && <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: 3, background: NEUTRAL }} />Credits</span>}
            {anyOpen && <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: 3, background: stripes('#526663') }} />So far</span>}
            {average && <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><span aria-hidden="true" style={{ width: 14, borderTop: '1.5px dashed #526663' }} />Average</span>}
          </div>
        </>
      ) : (
        <Table points={points} m={m} />
      )}

      {point && <Detail key={point.key} point={point} previous={previousOf(all, point)} look={look} categories={categories} m={m} ms={ms} onOpen={onOpen} />}
    </section>
  );
}

// The closed statement before this one, to compare with.
function previousOf(all, point) {
  const i = all.findIndex((p) => p.key === point.key);
  for (let k = i - 1; k >= 0; k--) if (!all[k].open) return all[k];
  return null;
}

function Table({ points, m }) {
  const rows = points.slice().reverse();
  const cell = { padding: '9px 8px', textAlign: 'right', whiteSpace: 'nowrap', borderBottom: '1px solid #EDF3F1' };
  return (
    <div style={{ overflowX: 'auto', margin: '0 -4px' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
        <caption style={{ textAlign: 'left', fontSize: 11, color: '#526663', padding: '0 4px 6px' }}>Newest first. The bill is the charges less credits.</caption>
        <thead>
          <tr style={{ color: '#526663' }}>
            <th scope="col" style={{ ...cell, textAlign: 'left', fontWeight: 600 }}>Statement</th>
            {PARTS.map((s) => <th key={s.id} scope="col" style={{ ...cell, fontWeight: 600 }}>{s.short}</th>)}
            <th scope="col" style={{ ...cell, fontWeight: 600 }}>Credits</th>
            <th scope="col" style={{ ...cell, fontWeight: 700, color: '#0A1F1C' }}>Bill</th>
            <th scope="col" style={{ ...cell, fontWeight: 600 }}>Paid</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => (
            <tr key={p.key}>
              <th scope="row" style={{ ...cell, textAlign: 'left', fontWeight: 600 }}>{format(p.cycle.nextBillingDate, 'MMM yyyy')}{p.open ? ' · so far' : ''}</th>
              {PARTS.map((s) => <td key={s.id} className="sp-money" style={{ ...cell, color: p.parts[s.id] ? '#0A1F1C' : '#9AAEAA' }}>{p.parts[s.id] ? m(p.parts[s.id]) : '—'}</td>)}
              <td className="sp-money" style={{ ...cell, color: p.credits ? '#0B7A5C' : '#9AAEAA' }}>{p.credits ? `−${m(p.credits)}` : '—'}</td>
              <td className="sp-money" style={{ ...cell, fontWeight: 700 }}>{m(p.total)}</td>
              <td className="sp-money" style={{ ...cell, color: p.cycle.totalPayments ? '#0B7A5C' : '#9AAEAA' }}>{p.cycle.totalPayments ? m(p.cycle.totalPayments) : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Detail({ point, previous, look, categories, m, ms, onOpen }) {
  const c = point.cycle;
  const d = point.detail;
  const st = look(c);
  const total = point.total;
  const paid = c.totalPayments || 0;
  const left = Math.max(0, st.balance);
  // The bar is split by the two figures printed under it.
  const paidShare = paid + left > 0 ? Math.min(1, paid / (paid + left)) : 1;
  const lastSpendDay = addDays(c.nextBillingDate, -1);
  const toStatement = differenceInCalendarDays(c.nextBillingDate, new Date());
  const diff = previous && !point.open ? total - previous.total : null;
  const pct = diff !== null && previous.total > 0 ? Math.round((Math.abs(diff) / previous.total) * 100) : null;

  const rows = PARTS.filter((s) => d.parts[s.id] > 0);
  const entriesOf = (id) => (c.transactions || []).filter((t) => t.type === 'expense' && !t.excludeFromBilling && (!t.isTransfer || t.transferType === 'interest') && chargeKind(t) === id);
  const cats = Object.entries(d.byCategory).sort((a, b) => b[1] - a[1]);
  const topCats = cats.slice(0, 5);
  const restCats = cats.slice(5);
  if (restCats.length) topCats.push([`${restCats.length} more`, restCats.reduce((s, [, v]) => s + v, 0), true]);
  const catMax = Math.max(1, ...topCats.map(([, v]) => v));
  const buyTotal = d.parts.buy - d.setup;
  // Bills are whole amounts; the paise are carried into the next bill.
  const rounding = total - (d.charges - d.credits);

  return (
    <div className="sp-rise" aria-live="polite" style={{ marginTop: 2, padding: 16, borderRadius: 24, border: `1.5px solid ${st.status[3]}`, display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
        <div style={{ minWidth: 0 }}>
          <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>{point.label}</h3>
          <div style={{ fontSize: 12, color: '#526663' }}>Spends {format(c.billingDate, 'd MMM')} – {format(lastSpendDay, 'd MMM')} · due {format(c.dueDate, 'd MMM yyyy')}</div>
        </div>
        <span className="sp-badge" style={{ flex: 'none', background: st.status[1], color: st.status[2], padding: '6px 12px' }}>{st.status[0]}</span>
      </div>

      <div style={{ display: 'flex', alignItems: 'baseline', flexWrap: 'wrap', gap: '4px 10px' }}>
        <strong className="sp-money" style={{ fontFamily: 'var(--sp-display)', fontSize: 34, fontWeight: 600, letterSpacing: '-0.03em', lineHeight: 1.1 }}>{m(total)}</strong>
        {point.open ? (
          <span style={{ fontSize: 12, color: '#526663' }}>so far · {toStatement > 0 ? `${toStatement} ${toStatement === 1 ? 'day' : 'days'} to the statement` : 'statement today'}</span>
        ) : diff !== null && Math.abs(diff) >= 1 ? (
          <span className="sp-badge" style={{ background: '#F1F7F5', color: '#37524E' }}>
            <Ico d={diff > 0 ? UP : DOWN} size={11} stroke={2.8} />{ms(Math.abs(diff))}{pct !== null ? ` · ${pct}%` : ''} {diff > 0 ? 'more' : 'less'} than {format(previous.cycle.nextBillingDate, 'MMM')}
          </span>
        ) : diff !== null ? <span style={{ fontSize: 12, color: '#526663' }}>same as {format(previous.cycle.nextBillingDate, 'MMM')}</span> : null}
      </div>

      {!point.open && total > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div role="img" aria-label={`Paid ${m(paid)} of ${m(total)}${left > 0 ? `, ${m(left)} left` : ''}`} style={{ height: 10, borderRadius: 999, background: '#EDF3F1', overflow: 'hidden' }}>
            <span style={{ display: 'block', height: '100%', width: `${paidShare * 100}%`, borderRadius: 999, background: '#0B7A5C', transformOrigin: 'left', animation: 'sp-fillx .9s var(--sp-out) both' }} />
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
            <span style={{ color: '#526663' }}>Paid <strong style={{ color: '#0B7A5C' }}>{m(paid)}</strong></span>
            <span style={{ color: '#526663' }}>{left > 0 ? <>Left <strong style={{ color: '#B23C17' }}>{m(left)}</strong></> : st.settled ? 'Paid in full' : ''}</span>
          </div>
        </div>
      )}

      {rows.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <h4 style={{ margin: 0, fontSize: 13, fontWeight: 600 }}>What's in it</h4>
          <div aria-hidden="true" style={{ display: 'flex', gap: 2, height: 12, borderRadius: 999, overflow: 'hidden' }}>
            {rows.map((s) => <span key={s.id} style={{ flex: `${d.parts[s.id]} 0 0`, minWidth: 3, background: point.open ? stripes(s.color) : s.color }} />)}
          </div>
          {rows.map((s) => {
            const entries = s.id === 'buy' ? [] : entriesOf(s.id);
            return (
              <div key={s.id} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                  <span aria-hidden="true" style={{ flex: 'none', width: 10, height: 10, borderRadius: 3, background: s.color }} />
                  <span style={{ flex: 1, minWidth: 0 }}>{s.name}</span>
                  <span style={{ fontSize: 11, color: '#6B807C' }}>{Math.round((d.parts[s.id] / Math.max(1, d.charges)) * 100)}%</span>
                  <strong className="sp-money" style={{ minWidth: 78, textAlign: 'right' }}>{m(d.parts[s.id])}</strong>
                </div>
                {s.id === 'buy' && d.setup > 0 && <span style={{ marginLeft: 18, fontSize: 11, color: '#6B807C' }}>Includes {m(d.setup)} debt at setup</span>}
                {entries.slice(0, 3).map((t) => (
                  <div key={t.id} style={{ marginLeft: 18, display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 11, color: '#526663' }}>
                    <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.description || t.category}</span>
                    <span className="sp-money" style={{ flex: 'none' }}>{m(t.amount)}</span>
                  </div>
                ))}
                {entries.length > 3 && <span style={{ marginLeft: 18, fontSize: 11, color: '#6B807C' }}>and {entries.length - 3} more</span>}
              </div>
            );
          })}
          {d.credits > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
              <span aria-hidden="true" style={{ flex: 'none', width: 10, height: 10, borderRadius: 3, background: NEUTRAL }} />
              <span style={{ flex: 1 }}>Credits and refunds</span>
              <strong className="sp-money" style={{ minWidth: 78, textAlign: 'right', color: '#0B7A5C' }}>−{m(d.credits)}</strong>
            </div>
          )}
          {Math.abs(rounding) >= 0.01 && Math.abs(rounding) < 1.5 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: '#526663' }}>
              <span aria-hidden="true" style={{ flex: 'none', width: 10 }} />
              <span style={{ flex: 1 }}>Rounding to a whole amount (the rest carries to the next bill)</span>
              <strong className="sp-money" style={{ minWidth: 78, textAlign: 'right', color: '#37524E' }}>{rounding > 0 ? '+' : '−'}{m(Math.abs(rounding))}</strong>
            </div>
          )}
        </div>
      )}

      {topCats.length > 0 && buyTotal > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
          <h4 style={{ margin: 0, fontSize: 13, fontWeight: 600 }}>Purchases by category</h4>
          {topCats.map(([name, v, rest]) => {
            const lk = rest ? { d: P.bars, ink: '#526663', tint: '#EEF4F2' } : catLook(name, categories);
            return (
              <div key={name} style={{ display: 'grid', gridTemplateColumns: '28px minmax(0, 1fr) auto', alignItems: 'center', gap: '3px 10px' }}>
                <span className="sp-ic" style={{ gridRow: 'span 2', width: 28, height: 28, fontSize: 14, background: lk.tint, color: lk.ink }}>{lk.emoji || <Ico d={lk.d} size={14} />}</span>
                <span style={{ fontSize: 13, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</span>
                <strong className="sp-money" style={{ fontSize: 13, textAlign: 'right' }}>{m(v)}</strong>
                <span aria-hidden="true" style={{ height: 6, borderRadius: 999, background: '#EDF3F1', overflow: 'hidden' }}>
                  <span style={{ display: 'block', height: '100%', width: `${(v / catMax) * 100}%`, borderRadius: 999, background: COLOR.buy, transformOrigin: 'left', animation: 'sp-fillx .8s var(--sp-out) both' }} />
                </span>
                <span style={{ fontSize: 11, color: '#6B807C', textAlign: 'right' }}>{Math.round((v / buyTotal) * 100)}%</span>
              </div>
            );
          })}
        </div>
      )}

      {d.purchases.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <h4 style={{ margin: '0 0 4px', fontSize: 13, fontWeight: 600 }}>Biggest purchases</h4>
          {d.purchases.slice(0, 3).map((t) => (
            <div key={t.id} style={{ display: 'flex', gap: 10, padding: '7px 0', borderTop: '1px solid #EDF3F1', fontSize: 12 }}>
              <span style={{ width: 44, flex: 'none', color: '#526663' }}>{format(parseISO(t.date), 'd MMM')}</span>
              <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.description || t.category || 'Purchase'}</span>
              <strong className="sp-money">{m(t.amount)}</strong>
            </div>
          ))}
        </div>
      )}

      {total === 0 && rows.length === 0 && <span style={{ fontSize: 13, color: '#526663' }}>Nothing was charged to the card in this cycle.</span>}

      <button type="button" className="sp-btn sp-btn-ghost sp-btn-sm" onClick={() => onOpen(c)} style={{ alignSelf: 'flex-start' }}>
        <Ico d={P.down} size={14} stroke={2.6} />See its entries and payments
      </button>
    </div>
  );
}

