import React, { useMemo, useState } from 'react';
import { addDays, format } from 'date-fns';
import { useApp } from '../../hooks/useAppContext';
import { getBillingCycleDates, getWalletSummary } from '../../utils/helpers';
import { Ico, Note, Sheet } from '../ui/kit';
import { P } from '../ui/icons';
import { money, sameId } from '../lib/finance';

// Change a credit card's statement day and how many days later payment is
// due. The card's cycle runs from its stored last statement date, so moving
// the day also moves that date to the latest statement on the new day (the
// same rule a new card uses). Entries, bills, EMIs and payments stay as they
// are; only which statement an entry falls in changes.

const ordinal = (n) => `${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`;
const d = (v) => { const x = v instanceof Date ? v : v ? new Date(v) : null; return x && !Number.isNaN(x.getTime()) ? format(x, 'd MMM') : '–'; };

// Before/after value: the old one struck through when it changes.
function Was({ before, after, tone }) {
  const changed = before !== after;
  return (
    <span style={{ display: 'flex', alignItems: 'baseline', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
      {changed && <span style={{ fontSize: 12, color: '#7D928E', textDecoration: 'line-through' }}>{before}</span>}
      <strong key={after} className={changed ? 'sp-pop' : undefined} style={{ fontWeight: 600, color: tone || '#0A1F1C' }}>{after}</strong>
    </span>
  );
}

export default function StatementSheet({ wallet, onClose, onSaved }) {
  const { wallets = [], transactions = [], emiLoans = [], updateWallet, currency } = useApp();
  const m = (v) => money(v, currency);
  const raw = wallets.find((w) => sameId(w.id, wallet.id)) || wallet;
  const oldDay = Number(raw.billingDate) || null;
  const oldDue = Number(raw.dueDateDuration ?? 20) || 20;

  const [day, setDay] = useState(oldDay);
  const [dueDays, setDueDays] = useState(oldDue);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const dayChanged = day !== oldDay;
  const changed = dayChanged || dueDays !== oldDue;
  const validDue = Number.isInteger(dueDays) && dueDays >= 1 && dueDays <= 60;

  // The card as it would be saved, and its summary, for the preview.
  const previewDue = validDue ? dueDays : oldDue;
  const next = useMemo(() => {
    if (!day) return null;
    const dueDays = previewDue;
    const lastBillingDate = dayChanged || !raw.lastBillingDate
      ? getBillingCycleDates(day, null, dueDays).lastBillingDate.toISOString()
      : raw.lastBillingDate;
    const card = { ...raw, billingDate: day, dueDateDuration: dueDays, lastBillingDate };
    const cycle = getBillingCycleDates(day, lastBillingDate, dueDays);
    return { card, cycle, summary: getWalletSummary(card, transactions, emiLoans) };
  }, [day, previewDue, dayChanged, raw, transactions, emiLoans]);
  const nowCycle = useMemo(() => (oldDay ? getBillingCycleDates(oldDay, raw.lastBillingDate || null, oldDue) : null), [oldDay, oldDue, raw.lastBillingDate]);
  const before = wallet;

  const stepDue = (by) => { setDueDays((v) => Math.min(60, Math.max(1, (Number(v) || 0) + by))); setError(''); };

  const save = async (e) => {
    e.preventDefault();
    if (!day) { setError('Pick the statement day.'); return; }
    if (!validDue) { setError('Payment is due 1 to 60 days after the statement.'); return; }
    if (!changed) return;
    setBusy(true);
    setError('');
    try {
      const updates = { billingDate: day, dueDateDuration: dueDays, dueDate: addDays(next.cycle.lastBillingDate, dueDays).toISOString() };
      if (next.card.lastBillingDate !== raw.lastBillingDate) updates.lastBillingDate = next.card.lastBillingDate;
      await updateWallet(wallet.id, updates);
      onSaved('Statement day saved', `${wallet.name} · ${ordinal(day)}, due ${dueDays} days later`);
    } catch (err) {
      console.error('Spentro: statement day change failed', err);
      setError("Couldn't save the statement day. Check your connection and try again.");
      setBusy(false);
    }
  };

  const steps = next && [
    ['Last statement', d(nowCycle?.lastBillingDate), d(next.cycle.lastBillingDate)],
    ['Payment due', d(nowCycle?.currentBillDueDate), d(next.cycle.currentBillDueDate)],
    ['Next statement', d(nowCycle?.nextBillingDate), d(next.cycle.nextBillingDate)],
  ];

  return (
    <Sheet title="Statement day" sub={wallet.name} onClose={onClose}>
      <form onSubmit={save} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <span className="sp-help" style={{ marginTop: -4 }}>Use the statement date printed on your card statement, or the day your EMIs post.</span>

        <div role="radiogroup" aria-label="Statement day of the month" style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 6 }}>
          {Array.from({ length: 31 }, (_, i) => i + 1).map((n) => {
            const on = n === day;
            const was = n === oldDay && !on;
            return (
              <button key={n} type="button" role="radio" aria-checked={on} aria-label={`${ordinal(n)}${n === oldDay ? ', current' : ''}`} onClick={() => { setDay(n); setError(''); }}
                style={{ position: 'relative', height: 40, borderRadius: 12, fontSize: 14, fontWeight: on ? 700 : 500, background: on ? '#0B3B35' : '#F1F7F5', color: on ? '#FFFFFF' : '#0A1F1C', border: was ? '1.5px dashed #7D928E' : '1.5px solid transparent', transition: 'background .2s, color .2s' }}>
                {n}
              </button>
            );
          })}
        </div>
        {day >= 29 && <span className="sp-help" style={{ marginTop: -8 }}>In shorter months the statement falls on the last day of the month.</span>}

        <div>
          <div className="sp-field" style={{ marginBottom: 6 }}>Payment due</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button type="button" className="sp-round" onClick={() => stepDue(-1)} aria-label="One day sooner" style={{ width: 48, height: 48 }}><Ico d="M5 12h14" size={16} stroke={2.6} /></button>
            <label style={{ flex: 1, display: 'flex', alignItems: 'baseline', justifyContent: 'center', gap: 6, height: 48, borderRadius: 16, background: '#F6FAF9', border: '1px solid #DCE8E5', paddingTop: 10 }}>
              <input aria-label="Days after the statement" type="text" inputMode="numeric" value={Number.isFinite(dueDays) ? String(dueDays) : ''} onChange={(e) => { const v = parseInt(e.target.value.replace(/\D/g, '').slice(0, 2), 10); setDueDays(Number.isFinite(v) ? v : NaN); setError(''); }}
                style={{ width: 34, border: 0, background: 'transparent', textAlign: 'right', fontSize: 18, fontWeight: 600, color: '#0A1F1C', outline: 'none' }} />
              <span style={{ fontSize: 13, color: '#526663' }}>days after the statement</span>
            </label>
            <button type="button" className="sp-round" onClick={() => stepDue(1)} aria-label="One day later" style={{ width: 48, height: 48 }}><Ico d={P.plus} size={16} stroke={2.6} /></button>
          </div>
        </div>

        {next && (
          <section aria-label="What changes" style={{ padding: 16, borderRadius: 24, background: '#F6FAF9', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div role="img" aria-label={steps.map(([k, was, after]) => `${k} ${after}${was !== after ? `, was ${was}` : ''}`).join('. ')} style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', position: 'relative' }}>
              <span style={{ position: 'absolute', left: '16.6%', right: '16.6%', top: 6, height: 2, background: 'linear-gradient(90deg,#14B8A6,#D9622B,#14B8A6)', borderRadius: 2 }} />
              {steps.map(([k, was, after], i) => (
                <span key={k} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, position: 'relative' }}>
                  <span style={{ width: 14, height: 14, borderRadius: 999, background: i === 1 ? '#D9622B' : '#14B8A6', border: '3px solid #F6FAF9', marginBottom: 2 }} />
                  <strong key={after} className="sp-pop" style={{ fontSize: 15, fontWeight: 600 }}>{after}</strong>
                  <span style={{ fontSize: 11, color: '#7D928E', textDecoration: 'line-through', visibility: was !== after ? 'visible' : 'hidden' }}>{was}</span>
                  <span style={{ fontSize: 11, color: '#526663', textAlign: 'center' }}>{k}</span>
                </span>
              ))}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              {[
                ['Unpaid bill', m(before.unpaidBillAmount || 0), m(next.summary.unpaidBillAmount || 0)],
                ['Unbilled', m(before.unbilledAmount || 0), m(next.summary.unbilledAmount || 0)],
              ].map(([k, b, a]) => (
                <div key={k} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, padding: '8px 0', borderBottom: '1px solid #E6EFEC', fontSize: 13 }}>
                  <span style={{ color: '#526663' }}>{k}</span><Was before={b} after={a} />
                </div>
              ))}
            </div>
            {dayChanged && <span style={{ fontSize: 12, lineHeight: 1.5, color: '#526663' }}>Entries stay as they are. Only which statement they fall in changes, and billing history is worked out from the new day.</span>}
          </section>
        )}

        {error && <Note tone="error">{error}</Note>}
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="sp-btn sp-btn-ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="sp-btn sp-btn-dark" disabled={busy || !changed || !day || !validDue} style={{ flex: 1 }}>
            {busy ? 'Saving…' : changed && day ? `Save · ${ordinal(day)}, ${validDue ? dueDays : '?'} days` : 'Save'}
          </button>
        </div>
      </form>
    </Sheet>
  );
}
