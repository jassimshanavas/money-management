import React, { useMemo, useState } from 'react';
import { format, differenceInCalendarDays } from 'date-fns';
import { useApp } from '../../hooks/useAppContext';
import { calculateTotalCost, validateEMIParams } from '../../utils/emiCalculator';
import { navigate } from '../router';
import { FullSheet, Ico, Note, SuccessMark, WAVE } from '../ui/kit';
import { P } from '../ui/icons';
import { walletArt } from '../lib/look';
import { money, sameId, localDay } from '../lib/finance';

// Convert a credit card purchase to EMI. The dates, the preview and the
// payload sent to addEMILoan are the same as the classic ConvertToEMI modal.

const TENURES = [3, 6, 9, 12, 18, 24];

function addDaysToDate(dateValue, days) {
  const date = new Date(dateValue);
  if (Number.isNaN(date.getTime())) return '';
  date.setDate(date.getDate() + Number(days || 0));
  return date.toISOString().split('T')[0];
}

// A calendar day as UTC midnight: 'yyyy-MM-dd' as written, anything else by its local day.
function calendarDay(value) {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [y, m, d] = value.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d));
  }
  const d = value ? new Date(value) : new Date();
  const base = Number.isNaN(d.getTime()) ? new Date() : d;
  return new Date(Date.UTC(base.getFullYear(), base.getMonth(), base.getDate()));
}

// The first statement on or after the day the bank booked the EMI: that is
// the statement the first instalment is billed on. (HDFC: booked 17 Dec with
// statements on the 13th -> first EMI on 13 Jan.)
function defaultStatementDate(bookedOn, wallet) {
  const base = calendarDay(bookedOn);
  const billingDay = Number(wallet?.billingDate);
  if (!billingDay) return base.toISOString().split('T')[0];
  const onDay = (y, m) => new Date(Date.UTC(y, m, Math.min(billingDay, new Date(Date.UTC(y, m + 1, 0)).getUTCDate())));
  let target = onDay(base.getUTCFullYear(), base.getUTCMonth());
  if (target < base) target = onDay(base.getUTCFullYear(), base.getUTCMonth() + 1);
  return target.toISOString().split('T')[0];
}

const num = (v) => v.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1');
const pretty = (iso) => { const d = localDay(iso); return d ? format(d, 'd MMM yyyy') : '–'; };

// The classic dialog's date helper: a stored date as yyyy-MM-dd (UTC day).
const dateInput = (value) => {
  if (!value) return '';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString().split('T')[0];
};

// With `loan`, edits that loan's terms through editEMILoanDetails, as the classic dialog does.
export default function ConvertEmi({ entry, loan = null, onClose }) {
  const { wallets = [], currency, addEMILoan, editEMILoanDetails } = useApp();
  const editing = !!loan;
  const wallet = wallets.find((w) => sameId(w.id, entry.walletId));
  const dueDateDuration = Number(wallet?.dueDateDuration || 20);
  const [form, setForm] = useState(() => {
    const booked = dateInput(loan?.loanBookingDate) || format(new Date(), 'yyyy-MM-dd');
    return {
      interestRate: String(loan?.interestRatePA ?? 18),
      tenureMonths: Number(loan?.tenureMonths ?? 3),
      processingFee: String(loan?.processingFee ?? 0),
      igstRate: String(loan?.igstRate ?? 18),
      loanBookingDate: booked,
      statementDate: dateInput(loan?.statementDate) || defaultStatementDate(booked, wallet),
    };
  });
  // The statement date follows the booking date until it's picked by hand.
  const [statementPicked, setStatementPicked] = useState(!!loan?.statementDate);
  const [ticks, setTicks] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const m = (v) => money(v, currency);
  const firstPaymentDate = addDaysToDate(form.statementDate, dueDateDuration);
  const interestDays = (() => { const a = localDay(form.loanBookingDate); const b = localDay(firstPaymentDate); return a && b ? differenceInCalendarDays(b, a) : 0; })();

  const preview = useMemo(() => {
    try {
      return calculateTotalCost(
        entry.amount,
        Number(form.interestRate),
        Number(form.tenureMonths),
        Number(form.processingFee),
        Number(form.igstRate),
        form.statementDate || new Date().toISOString(),
        { loanBookingDate: form.loanBookingDate, statementDate: form.statementDate, firstPaymentDate },
      );
    } catch {
      return { monthlyEMI: 0, totalCost: 0, totalInterest: 0, totalIGSTOnInterest: 0, totalProcessingCost: 0, schedule: [] };
    }
  }, [form, entry.amount, firstPaymentDate]);

  const validation = useMemo(() => validateEMIParams({
    principal: entry.amount,
    annualRate: Number(form.interestRate),
    tenureMonths: Number(form.tenureMonths),
    processingFee: Number(form.processingFee),
    loanBookingDate: form.loanBookingDate,
    statementDate: form.statementDate,
    firstPaymentDate,
  }), [form, entry.amount, firstPaymentDate]);

  const step = (d) => { set({ interestRate: String(Math.max(0.5, Math.min(100, Math.round(((Number(form.interestRate) || 0) + d) * 10) / 10))) }); setTicks((t) => t + 1); };

  const convert = async () => {
    if (!validation.valid) { setError(validation.errors[0]); return; }
    setBusy(true);
    setError('');
    try {
      const payload = {
        walletId: entry.walletId,
        transactionId: entry.id,
        principalAmount: entry.amount,
        interestRatePA: Number(form.interestRate),
        tenureMonths: Number(form.tenureMonths),
        processingFee: Number(form.processingFee),
        igstRate: Number(form.igstRate),
        firstEMIDate: form.statementDate,
        loanBookingDate: form.loanBookingDate,
        statementDate: form.statementDate,
        firstPaymentDate,
      };
      if (editing) await editEMILoanDetails(loan.id, payload);
      else await addEMILoan(payload);
      setDone(true);
    } catch (err) {
      console.error('Spentro: EMI save failed', err);
      setError(err.message || (editing ? 'Unable to update EMI details.' : 'Unable to convert this purchase to EMI.'));
    } finally {
      setBusy(false);
    }
  };

  const ok = validation.valid;
  const field = { background: '#FFFFFF' };

  return (
    <FullSheet title={editing ? 'Edit EMI details' : 'Convert to EMI'} sub={editing ? `${loan.loanNumber || 'EMI loan'} · credit card instalments` : 'Credit card instalments'} label={editing ? 'Edit EMI details' : 'Convert to EMI'} onClose={onClose}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: 14, borderRadius: 22, background: '#FFFFFF', border: '1px solid #DCE8E5' }}>
        <span style={{ flex: 'none', width: 46, height: 32, borderRadius: 8, background: walletArt(wallet), boxShadow: 'inset 0 1px 0 rgba(255,255,255,.6)' }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <strong style={{ display: 'block', fontSize: 15, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{entry.description || entry.category}</strong>
          <div style={{ fontSize: 12, color: '#526663' }}>{wallet ? wallet.name : 'Credit card'} · {format(new Date(entry.date), 'd MMM yyyy')}</div>
        </div>
        <span className="sp-money" style={{ fontSize: 18 }}>{m(entry.amount)}</span>
      </div>

      <section aria-label="EMI summary" style={{ position: 'relative', overflow: 'hidden', padding: 20, borderRadius: 30, background: 'radial-gradient(120% 120% at 100% 0%,#4FE0C6 0%,#0F7F70 28%,#08433B 60%,#041F1B 100%)', color: '#FFFFFF' }}>
        <img className="sp-wave" src={WAVE} alt="" style={{ opacity: 0.45 }} />
        <div style={{ position: 'relative' }}>
          <div style={{ fontSize: 12, color: '#C6EEE4' }}>Monthly EMI</div>
          <div aria-live="polite" style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
            <span className={ticks ? (ticks % 2 ? 'sp-tick-a' : 'sp-tick-b') : ''} style={{ fontFamily: 'var(--sp-display)', fontSize: 42, fontWeight: 600, letterSpacing: '-0.04em' }}>{ok ? m(preview.monthlyEMI) : '–'}</span>
            <span style={{ fontSize: 14, color: '#C6EEE4' }}>× {form.tenureMonths} months</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 6, marginTop: 14 }}>
            <div className="sp-tile"><div className="sp-k">Total you pay</div><div className="sp-v">{ok ? m(preview.totalCost) : '–'}</div></div>
            <div className="sp-tile"><div className="sp-k">Cost of the EMI</div><div className="sp-v" style={{ color: '#9F3412' }}>{ok ? m(preview.totalCost - entry.amount) : '–'}</div></div>
          </div>
        </div>
      </section>

      <div className="sp-field">
        Months
        <div role="group" aria-label="Months" style={{ display: 'grid', gridTemplateColumns: 'repeat(6, minmax(0, 1fr))', gap: 6 }}>
          {TENURES.map((t) => (
            <button key={t} type="button" className="sp-chip" aria-pressed={Number(form.tenureMonths) === t} onClick={() => { set({ tenureMonths: t }); setTicks((n) => n + 1); }} style={{ padding: 0, fontSize: 14 }}>{t}</button>
          ))}
        </div>
      </div>

      <div className="sp-field">
        Interest rate a year
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button type="button" className="sp-round" onClick={() => step(-0.5)} aria-label="Lower the rate by 0.5" style={{ width: 52, height: 52 }}><Ico d="M5 12h14" size={16} stroke={2.6} /></button>
          <label style={{ position: 'relative', flex: 1 }}>
            <span className="sp-sr">Interest rate</span>
            <input className="sp-input" type="text" inputMode="decimal" value={form.interestRate} onChange={(e) => { set({ interestRate: num(e.target.value) }); setTicks((t) => t + 1); }} style={{ ...field, textAlign: 'center', fontSize: 18, fontWeight: 600 }} />
            <span aria-hidden="true" style={{ position: 'absolute', right: 16, top: 15, color: '#526663', fontWeight: 600 }}>%</span>
          </label>
          <button type="button" className="sp-round" onClick={() => step(0.5)} aria-label="Raise the rate by 0.5" style={{ width: 52, height: 52 }}><Ico d={P.plus} size={16} stroke={2.6} /></button>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
        <label className="sp-field">Processing fee<input className="sp-input" type="text" inputMode="decimal" value={form.processingFee} onChange={(e) => set({ processingFee: num(e.target.value) })} style={field} /></label>
        <label className="sp-field">IGST rate (%)<input className="sp-input" type="text" inputMode="decimal" value={form.igstRate} onChange={(e) => set({ igstRate: num(e.target.value) })} style={field} /></label>
        <label className="sp-field">Loan booked on<input className="sp-input" type="date" value={form.loanBookingDate} onChange={(e) => e.target.value && set({ loanBookingDate: e.target.value, ...(statementPicked ? {} : { statementDate: defaultStatementDate(e.target.value, wallet) }) })} style={field} /></label>
        <label className="sp-field">First EMI statement<input className="sp-input" type="date" value={form.statementDate} onChange={(e) => { if (!e.target.value) return; setStatementPicked(true); set({ statementDate: e.target.value }); }} style={field} /></label>
      </div>
      <p style={{ margin: '-4px 4px 0', fontSize: 12, lineHeight: 1.5, color: '#526663' }}>
        Use the booking date from your bank's EMI table. Principal and interest post on each statement day, starting {pretty(form.statementDate)}. The first payment is due {pretty(firstPaymentDate)}, {dueDateDuration} days later, and month 1 interest runs from the booking date to then{interestDays > 0 ? ` (${interestDays} days)` : ''}.
      </p>

      {!ok && <Note tone="warn">{validation.errors[0]}</Note>}
      {error && <Note tone="error">{error}</Note>}

      {ok && (
        <section style={{ padding: 18, borderRadius: 26, background: '#FFFFFF', border: '1px solid #DCE8E5' }}>
          <h2 className="sp-h2" style={{ fontSize: 17 }}>Cost breakdown</h2>
          <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column' }}>
            {[
              ['Principal', m(entry.amount)],
              ['Interest', m(preview.totalInterest)],
              ['IGST on interest', m(preview.totalIGSTOnInterest)],
              ['Processing fee and its IGST', m(preview.totalProcessingCost)],
              ['Total', m(preview.totalCost), true],
            ].map(([k, v, strong]) => (
              <div key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '9px 0', borderBottom: strong ? 0 : '1px solid #EDF3F1', fontSize: 13 }}>
                <span style={{ color: '#526663' }}>{k}</span><strong style={{ fontWeight: strong ? 700 : 500 }}>{v}</strong>
              </div>
            ))}
          </div>
        </section>
      )}

      {ok && (
        <section style={{ padding: '18px 0 8px', borderRadius: 26, background: '#FFFFFF', border: '1px solid #DCE8E5' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', padding: '0 18px' }}>
            <h2 className="sp-h2" style={{ fontSize: 17 }}>Schedule</h2>
            <span style={{ fontSize: 12, color: '#526663' }}>Updates as you type</span>
          </div>
          <div style={{ overflowX: 'auto', marginTop: 8 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, whiteSpace: 'nowrap' }}>
              <thead>
                <tr style={{ color: '#526663', textAlign: 'right' }}>
                  <th style={{ padding: '8px 6px 8px 18px', textAlign: 'left', fontWeight: 600 }}>Month</th>
                  <th style={{ padding: '8px 6px', fontWeight: 600 }}>Principal</th>
                  <th style={{ padding: '8px 6px', fontWeight: 600 }}>Interest</th>
                  <th style={{ padding: '8px 6px', fontWeight: 600 }}>IGST</th>
                  <th style={{ padding: '8px 18px 8px 6px', fontWeight: 600 }}>Total</th>
                </tr>
              </thead>
              <tbody>
                {preview.schedule.map((r) => (
                  <tr key={r.month} style={{ borderTop: '1px solid #EDF3F1', textAlign: 'right' }}>
                    <td style={{ padding: '9px 6px 9px 18px', textAlign: 'left' }}><strong style={{ display: 'block', fontWeight: 600 }}>Month {r.month}</strong><span style={{ fontSize: 11, color: '#526663' }}>{r.emiDateFormatted}</span></td>
                    <td style={{ padding: '9px 6px' }}>{m(r.principalAmount)}</td>
                    <td style={{ padding: '9px 6px' }}>{m(r.interestAmount)}</td>
                    <td style={{ padding: '9px 6px' }}>{m(r.igstOnInterest)}</td>
                    <td style={{ padding: '9px 18px 9px 6px', fontWeight: 700 }}>{m(r.totalPayable)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <p style={{ margin: '0 4px', fontSize: 12, lineHeight: 1.5, color: '#526663' }}>
        The purchase stays in your credit used. The processing fee and its IGST wait in EMI loans: add them to the card when they show in your card's transactions, while principal, interest and its IGST post automatically on each statement day.
      </p>
      <button type="button" className="sp-btn sp-btn-dark" onClick={convert} disabled={busy || !ok} style={{ width: '100%', height: 58 }}>
        {busy ? (editing ? 'Saving…' : 'Converting…') : editing ? 'Save EMI changes' : `Convert to ${form.tenureMonths} EMIs`}
      </button>

      {done && (
        <div className="sp-fade" role="status" style={{ position: 'absolute', inset: 0, zIndex: 5, borderRadius: '36px 36px 0 0', background: 'rgba(247,250,249,.97)', display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '160px 24px 24px', gap: 12, textAlign: 'center' }}>
          <SuccessMark tone="violet" size={96} />
          <strong className="sp-rise sp-d2" style={{ marginTop: 8, fontFamily: 'var(--sp-display)', fontSize: 28, fontWeight: 600 }}>{editing ? 'EMI updated' : 'EMI created'}</strong>
          <span className="sp-rise sp-d3" style={{ fontSize: 14, color: '#526663' }}>{entry.description || entry.category} · {m(preview.monthlyEMI)} a month for {form.tenureMonths} months</span>
          <div className="sp-rise sp-d4" style={{ marginTop: 14, display: 'flex', gap: 8, width: '100%', maxWidth: 330 }}>
            <button type="button" className="sp-btn sp-btn-ghost" onClick={onClose} style={{ flex: 1 }}>Done</button>
            <button type="button" className="sp-btn sp-btn-dark" onClick={() => { onClose(); if (!editing) navigate('/emi'); }} style={{ flex: 1 }}>{editing ? 'Back to EMI loans' : 'View EMI loans'}</button>
          </div>
        </div>
      )}
    </FullSheet>
  );
}
