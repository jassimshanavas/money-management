import React, { useEffect, useMemo, useRef, useState } from 'react';
import { format } from 'date-fns';
import { useApp } from '../../hooks/useAppContext';
import { getEMISummary, updateScheduleStatuses } from '../../utils/emiCalculator';
import { Link } from '../router';
import { BackLink, Ico, Note, Sheet, Toast, WAVE } from '../ui/kit';
import { P } from '../ui/icons';
import { money, moneyShort } from '../lib/finance';
import ConvertEmi from './ConvertEmi';

// Credit card EMI loans. Opening this screen posts any instalments that have
// fallen due (syncEMILoanPostings), exactly as the classic EMI dashboard does.
// Charges, edits and deletes use the same context functions as the classic one.

const GENERATED = ['emi-processing-fee', 'emi-principal', 'emi-interest', 'emi-igst', 'emi-payment'];
const PARTS = [['principal', 'Principal', '#0D9488'], ['interest', 'Interest', '#D97706'], ['igst', 'IGST on interest', '#7C5CDB'], ['fees', 'Fees', '#D6457A']];

// The classic screen's date helper: a stored date as a yyyy-MM-dd input value (UTC day).
const dateInput = (value) => {
  if (!value) return '';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString().split('T')[0];
};
const fmt = (value, pattern = 'd MMM yyyy') => {
  const d = new Date(value);
  return value && !Number.isNaN(d.getTime()) ? format(d, pattern) : '–';
};

// Copied from the classic dashboard: the statement day an instalment posts on.
function postingDate(loan, installment) {
  if (!installment) return null;
  if (!loan?.statementDate) return installment.emiDate;
  const base = new Date(loan.statementDate);
  if (Number.isNaN(base.getTime())) return installment.emiDate;
  const derived = new Date(base);
  derived.setMonth(derived.getMonth() + Math.max(0, Number(installment.month || 1) - 1));
  return derived.toISOString();
}

export default function Loans() {
  const { emiLoans = [], transactions = [], currency, postEMICharge, syncEMILoanPostings, deleteEMILoan } = useApp();
  const [chargeDates, setChargeDates] = useState({});
  const [editingCharges, setEditingCharges] = useState({});
  const [busyCharge, setBusyCharge] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [deleteError, setDeleteError] = useState('');
  const [busyDelete, setBusyDelete] = useState(false);
  const [editingLoan, setEditingLoan] = useState(null);
  const [chartId, setChartId] = useState(null);
  const [month, setMonth] = useState(null);
  const [openSchedule, setOpenSchedule] = useState({});
  const [error, setError] = useState('');
  const [toast, setToast] = useState(null);
  const syncInFlight = useRef(false);
  const toastTimer = useRef(null);
  const m = (v) => money(v, currency);
  const ms = (v) => moneyShort(v, currency);
  useEffect(() => () => clearTimeout(toastTimer.current), []);
  const say = (title, detail) => { clearTimeout(toastTimer.current); setToast({ title, detail, at: Date.now() }); toastTimer.current = setTimeout(() => setToast(null), 5000); };

  const loans = useMemo(() => emiLoans.map((loan) => ({ ...loan, schedule: updateScheduleStatuses(loan.schedule || []) })), [emiLoans]);
  const summary = useMemo(() => getEMISummary(loans), [loans]);
  const active = loans.filter((l) => l.status === 'active');
  const completed = loans.filter((l) => l.status === 'completed');

  // Post instalments that are due, one per run, until none are left (as the classic screen does).
  useEffect(() => {
    if (syncInFlight.current || !loans.length || !syncEMILoanPostings) return;
    syncInFlight.current = true;
    Promise.resolve(syncEMILoanPostings())
      .catch((err) => console.error('Spentro: EMI posting failed', err))
      .finally(() => { syncInFlight.current = false; });
  }, [loans, syncEMILoanPostings]);

  const chartLoan = active.find((l) => l.id === chartId) || active[0] || null;
  const bars = chartLoan ? chartLoan.schedule.map((e) => ({ month: e.month, principal: e.principalAmount || 0, interest: e.interestAmount || 0, igst: e.igstOnInterest || 0, total: e.totalPayable || 0, status: e.status, date: postingDate(chartLoan, e) })) : [];
  const barMax = Math.max(1, ...bars.map((b) => b.principal + b.interest + b.igst));
  const picked = bars.find((b) => b.month === month) || bars.find((b) => b.status !== 'paid') || bars[0];
  const cost = chartLoan ? {
    principal: chartLoan.principalAmount || 0,
    interest: chartLoan.totalInterest ?? chartLoan.schedule.reduce((s, e) => s + (e.interestAmount || 0), 0),
    igst: chartLoan.totalIGSTOnInterest ?? chartLoan.schedule.reduce((s, e) => s + (e.igstOnInterest || 0), 0),
    fees: Number(chartLoan.processingFee || 0) + Number(chartLoan.igstOnProcessingFee || 0),
  } : null;
  const costTotal = cost ? cost.principal + cost.interest + cost.igst + cost.fees : 0;
  const timeline = active.map((loan) => {
    const next = loan.schedule.find((e) => e.status !== 'paid');
    return next ? { id: loan.id, name: loan.transactionDescription || loan.loanNumber, amount: Number(next.totalPayable || 0), date: next.emiDate } : null;
  }).filter(Boolean).sort((a, b) => new Date(a.date) - new Date(b.date));

  const canEdit = (loan) => {
    const generated = transactions.some((t) => t.emiLoanId === loan.id && GENERATED.includes(t.tag));
    return loan.paidEMIs === 0 && !generated && !(loan.upcomingCharges || []).some((c) => c.posted);
  };
  // Why a loan can't be edited: an instalment is final, a fee on the card can be taken off again.
  const lockReason = (loan) => {
    if (!sourceOf(loan)) return "The original purchase can't be found, so the details can't be edited.";
    const instalments = loan.paidEMIs > 0 || transactions.some((t) => t.emiLoanId === loan.id && t.tag !== 'emi-processing-fee' && GENERATED.includes(t.tag));
    if (instalments) return 'Details lock once an instalment is on the card.';
    return 'Locked while the fee is on the card. To change the details, delete the fee entries in History, edit, then add them again.';
  };
  const sourceOf = (loan) => transactions.find((t) => String(t.id) === String(loan.transactionId));
  const isPosted = (loan, charge) => charge.posted || transactions.some((t) => t.emiLoanId === loan.id && t.tag === 'emi-processing-fee' && t.emiChargeType === charge.key);
  const chargeKey = (loan, charge) => `${loan.id}:${charge.key}`;
  // The bank charges the processing fee and its IGST the day after it books
  // the EMI (HDFC: booked 17 Dec, fee 18 Dec), so that's the default date for
  // one not yet on the card, never later than today. It stays editable.
  const feeDay = (loan, charge) => {
    const booked = dateInput(loan.loanBookingDate);
    if (charge.posted || !booked) return dateInput(charge.scheduledDate);
    const [y, mo, d] = booked.split('-').map(Number);
    const next = new Date(y, mo - 1, d + 1);
    const today = new Date();
    return format(next > today ? today : next, 'yyyy-MM-dd');
  };
  const chargeDate = (loan, charge) => chargeDates[chargeKey(loan, charge)] || feeDay(loan, charge);

  const markPaid = async (loan, charge) => {
    if (isPosted(loan, charge)) return;
    const k = chargeKey(loan, charge);
    setBusyCharge(k);
    setError('');
    try {
      await postEMICharge(loan.id, charge.key, chargeDate(loan, charge));
      setEditingCharges((c) => ({ ...c, [k]: false }));
      say('Added to card', `${charge.label} · ${m(charge.amount)}`);
    } catch (err) {
      console.error('Spentro: charge posting failed', err);
      setError("Couldn't post that charge. Check your connection and try again.");
    } finally {
      setBusyCharge(null);
    }
  };

  const removeLoan = async () => {
    if (!deleting) return;
    setDeleteError('');
    setBusyDelete(true);
    try {
      await deleteEMILoan(deleting.id);
      say('EMI deleted', deleting.transactionDescription || deleting.loanNumber);
      setDeleting(null);
    } catch (err) {
      setDeleteError(err.message || 'Failed to delete EMI loan. Please try again.');
    } finally {
      setBusyDelete(false);
    }
  };

  const editSource = editingLoan ? sourceOf(editingLoan) : null;

  return (
    <>
      <div className="sp-topbar"><BackLink to="/wallets" label="Back" /></div>
      <header className="sp-rise" style={{ padding: '10px 24px 0', fontFamily: 'var(--sp-display)', letterSpacing: '-0.025em' }}>
        <h1 style={{ margin: 0, fontSize: 34, fontWeight: 600 }}>EMI loans</h1>
        <p style={{ margin: 0, fontSize: 20, color: '#6B807C' }}>
          {active.length ? `${active.length} active ${active.length === 1 ? 'loan' : 'loans'}${summary.nextDueDate ? ` · next EMI ${fmt(summary.nextDueDate, 'd MMM')}` : ''}` : completed.length ? 'All loans are paid off' : 'No EMI loans yet'}
        </p>
      </header>

      <section className="sp-hero sp-rise sp-d1" aria-label="EMI summary">
        <img className="sp-wave" src={WAVE} alt="" />
        <div style={{ padding: '0 12px 18px' }}>
          <div style={{ fontSize: 12, color: '#C6EEE4' }}>Total EMI outstanding</div>
          <div style={{ fontFamily: 'var(--sp-display)', fontSize: 46, fontWeight: 600, letterSpacing: '-0.04em' }}>{ms(summary.totalOutstanding || 0)}</div>
          <div style={{ fontSize: 12, color: '#C6EEE4' }}>{summary.activeLoansCount || 0} active · {summary.completedLoansCount || 0} completed</div>
        </div>
        <div className="sp-tiles" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', marginTop: 0 }}>
          <div className="sp-tile" style={{ padding: 14 }}><div className="sp-k">Current EMI outflow</div><strong style={{ fontSize: 16 }}>{m(summary.totalMonthlyEMI || 0)}</strong></div>
          <div className="sp-tile" style={{ padding: 14 }}><div className="sp-k">Next EMI due</div><strong style={{ fontSize: 16 }}>{summary.nextDueDate ? fmt(summary.nextDueDate, 'd MMM') : 'No dues'}</strong>{summary.nextDueAmount ? <div style={{ fontSize: 11, color: '#526663' }}>{m(summary.nextDueAmount)}</div> : null}</div>
          <div className="sp-tile" style={{ padding: 14 }}><div className="sp-k">Interest paid</div><strong style={{ fontSize: 16 }}>{m(summary.totalInterestPaid || 0)}</strong></div>
          <div className="sp-tile" style={{ padding: 14 }}><div className="sp-k">Interest remaining</div><strong style={{ fontSize: 16 }}>{m(summary.totalInterestRemaining || 0)}</strong></div>
        </div>
      </section>

      {error && <Note tone="error" style={{ margin: '14px 16px 0' }}>{error}</Note>}

      {chartLoan && (
        <section className="sp-card sp-rise sp-d2" style={{ marginTop: 18 }}>
          <h2 className="sp-h2" style={{ fontSize: 18 }}>Amortization breakdown</h2>
          <div style={{ fontSize: 12, color: '#526663' }}>{chartLoan.transactionDescription} · {chartLoan.loanNumber}</div>
          {active.length > 1 && (
            <div role="group" aria-label="Loan" className="sp-hscroll" style={{ gap: 6, margin: '10px -20px 0', padding: '0 20px' }}>
              {active.map((l) => <button key={l.id} type="button" className="sp-chip" aria-pressed={l.id === chartLoan.id} onClick={() => { setChartId(l.id); setMonth(null); }}>{l.transactionDescription || l.loanNumber}</button>)}
            </div>
          )}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 14px', marginTop: 12, fontSize: 11, color: '#526663' }}>
            {PARTS.slice(0, 3).map(([, text, c]) => <span key={text} style={{ display: 'flex', alignItems: 'center', gap: 5 }}><span style={{ width: 8, height: 8, borderRadius: 3, background: c }} />{text}</span>)}
          </div>
          {picked && (
            <div aria-live="polite" style={{ marginTop: 10, minHeight: 40, padding: '6px 14px', borderRadius: 14, background: '#F1F7F5', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '2px 10px', fontSize: 11 }}>
              <strong style={{ fontSize: 12 }}>Month {picked.month} · {fmt(picked.date, 'd MMM')}</strong>
              <span>Principal {m(picked.principal)}</span><span>Interest {m(picked.interest)}</span><span>IGST {m(picked.igst)}</span>
            </div>
          )}
          <div style={{ marginTop: 10, display: 'grid', gridTemplateColumns: `repeat(${bars.length}, minmax(0, 1fr))`, gap: bars.length > 12 ? 2 : 6 }}>
            {bars.map((b, i) => {
              const h = (v, min) => `${Math.max(v > 0 ? min : 0, (v / barMax) * 136)}px`;
              const on = picked && picked.month === b.month;
              const w = bars.length > 12 ? '70%' : 24;
              return (
                <button key={b.month} type="button" onClick={() => setMonth(b.month)} aria-pressed={on} aria-label={`Month ${b.month}: principal ${m(b.principal)}, interest ${m(b.interest)}, IGST ${m(b.igst)}, ${b.status}`} style={{ height: 176, padding: '0 0 6px', borderRadius: 12, background: on ? '#EAF4F1' : 'transparent', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', alignItems: 'center', gap: 4, minWidth: 0 }}>
                  <span className="sp-grow" style={{ display: 'flex', flexDirection: 'column', gap: 2, width: w, opacity: b.status === 'paid' ? 0.55 : 1, animationDelay: `${Math.min(i, 12) * 30}ms` }}>
                    <span style={{ height: h(b.igst, 2), background: '#7C5CDB', borderRadius: '4px 4px 0 0' }} />
                    <span style={{ height: h(b.interest, 3), background: '#D97706' }} />
                    <span style={{ height: h(b.principal, 4), background: '#0D9488', borderRadius: '0 0 2px 2px' }} />
                  </span>
                  <span style={{ fontSize: bars.length > 12 ? 9 : 11, fontWeight: on ? 700 : 500, color: on ? '#0A1F1C' : '#526663' }}>{bars.length > 12 && i % 2 ? '' : `M${b.month}`}</span>
                </button>
              );
            })}
          </div>
          <p style={{ margin: '6px 0 0', fontSize: 11, color: '#6B807C' }}>Faded bars are months already posted.</p>

          <h3 style={{ margin: '22px 0 8px', fontSize: 14, fontWeight: 600 }}>Cost breakdown · {m(costTotal)}</h3>
          <div className="sp-fillx" role="img" aria-label={PARTS.map(([k, text]) => `${text} ${costTotal ? ((cost[k] / costTotal) * 100).toFixed(1) : 0} percent`).join(', ')} style={{ display: 'flex', gap: 2, height: 14 }}>
            {PARTS.map(([k, text, c], i) => cost[k] > 0 && <span key={text} style={{ width: `${(cost[k] / costTotal) * 100}%`, minWidth: 4, flex: i === 0 ? 1 : 'none', background: c, borderRadius: 4 }} />)}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '8px 14px', marginTop: 12, fontSize: 12, color: '#526663' }}>
            {PARTS.map(([k, text, c]) => <span key={text} style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}><span style={{ width: 8, height: 8, borderRadius: 3, background: c, flex: 'none' }} />{text}<strong style={{ marginLeft: 'auto', color: '#0A1F1C' }}>{ms(cost[k])}</strong></span>)}
          </div>

          {timeline.length > 0 && (
            <>
              <h3 style={{ margin: '22px 0 8px', fontSize: 14, fontWeight: 600 }}>Next instalment of each loan</h3>
              <div className="sp-hscroll" style={{ gap: 6 }}>
                {timeline.map((t, i) => (
                  <div key={t.id} style={{ flex: '1 0 120px', padding: 12, borderRadius: 18, background: i === 0 ? '#0B3F38' : '#F1F7F5', color: i === 0 ? '#FFFFFF' : '#0A1F1C', minWidth: 0 }}>
                    <div style={{ fontSize: 11, color: i === 0 ? '#BDEBE0' : '#526663' }}>{fmt(t.date, 'd MMM')}</div>
                    <strong style={{ fontSize: 13 }}>{m(t.amount)}</strong>
                    <div style={{ fontSize: 11, color: i === 0 ? '#BDEBE0' : '#526663', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.name}</div>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>
      )}

      {active.map((loan, li) => {
        const next = loan.schedule.find((e) => e.status !== 'paid');
        const editable = canEdit(loan) && !!sourceOf(loan);
        const scheduleOpen = !!openSchedule[loan.id];
        const paidCount = loan.schedule.filter((e) => e.status === 'paid').length;
        return (
          <article key={loan.id} className={`sp-rise sp-d${Math.min(5, li + 3)}`} style={{ margin: '14px 16px 0', padding: 20, borderRadius: 32, background: '#FFFFFF', border: '1px solid #DCE8E5', boxShadow: '0 26px 38px -30px rgba(5,46,41,.55)', display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 11, fontWeight: 600, color: '#526663' }}>{loan.loanNumber}</div>
                <h2 style={{ margin: '2px 0 0', fontFamily: 'var(--sp-display)', fontSize: 24, fontWeight: 600, overflowWrap: 'anywhere' }}>{loan.transactionDescription}</h2>
                <div style={{ fontSize: 12, color: '#526663' }}>Booked {fmt(loan.loanBookingDate || loan.loanBookedDate)} · {loan.tenureMonths} months at {loan.interestRatePA}% a year</div>
              </div>
              <button type="button" onClick={() => setEditingLoan(loan)} disabled={!editable} aria-label={editable ? `Edit EMI for ${loan.transactionDescription}` : 'Edit EMI, locked'} style={{ flex: 'none', width: 44, height: 44, borderRadius: 999, background: '#EEF5F3', color: editable ? '#0A1F1C' : '#9BAEAA', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Ico d={P.pencil} size={18} /></button>
            </div>
            {!editable && <div style={{ fontSize: 11, lineHeight: 1.5, color: '#526663', marginTop: -8 }}>{lockReason(loan)}</div>}

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6 }}>
              {[['Outstanding', ms(loan.outstandingPrincipal || 0)], ['Next EMI', next ? m(next.totalPayable) : 'Completed'], ['Statement day', next ? fmt(postingDate(loan, next), 'd MMM') : '–']].map(([k, v]) => (
                <div key={k} style={{ padding: 10, borderRadius: 16, background: '#F1F7F5', minWidth: 0 }}><div style={{ fontSize: 10, color: '#526663' }}>{k}</div><strong style={{ fontSize: 13, whiteSpace: 'nowrap' }}>{v}</strong></div>
              ))}
            </div>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}><span>Progress</span><strong>{loan.paidEMIs || 0} of {loan.tenureMonths} posted</strong></div>
              <div className="sp-fillx" role="img" aria-label={`${loan.paidEMIs || 0} of ${loan.tenureMonths} instalments posted`} style={{ display: 'grid', gridTemplateColumns: `repeat(${loan.schedule.length || 1}, minmax(0, 1fr))`, gap: 3, marginTop: 8 }}>
                {loan.schedule.map((e) => <span key={e.month} style={{ height: 10, borderRadius: 5, background: e.status === 'paid' ? '#0D9488' : e.status === 'overdue' ? '#C2410C' : '#DCEBE7' }} />)}
              </div>
            </div>

            <div style={{ padding: 14, borderRadius: 20, background: '#E2F5F0', fontSize: 12, lineHeight: 1.5, color: '#0B4F46' }}>
              <strong>{next ? `Month ${next.month} posts automatically on ${fmt(postingDate(loan, next))}.` : 'All statement-day postings are complete.'}</strong> Principal and interest are added on statement day. IGST on that month's interest moves to the next billing cycle.
            </div>

            {(loan.upcomingCharges || []).length > 0 && (
              <>
                <h3 style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>Charges before the bill</h3>
                {loan.upcomingCharges.map((charge) => {
                  const k = chargeKey(loan, charge);
                  const posted = isPosted(loan, charge);
                  const editingDate = !!editingCharges[k] && !posted;
                  return (
                    <div key={k} style={{ padding: 14, borderRadius: 20, border: `1.5px solid ${posted ? '#DCE8E5' : '#E6B455'}`, display: 'flex', flexDirection: 'column', gap: 10 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                        <span style={{ fontSize: 13, minWidth: 0 }}>
                          <strong>{charge.label}</strong>
                          <span style={{ display: 'block', fontSize: 11, color: '#526663' }}>{posted ? `On the card from ${fmt(charge.postedDate || charge.scheduledDate)}` : `Date ${fmt(chargeDate(loan, charge) || charge.scheduledDate)} · add it when it shows in your card's transactions. This locks the EMI details, so check them first.`}</span>
                        </span>
                        <span style={{ textAlign: 'right', flex: 'none' }}><strong>{m(charge.amount)}</strong>{posted && <span style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#076146' }}>On card</span>}</span>
                      </div>
                      {editingDate && <input className="sp-input" type="date" aria-label={`${charge.label} date`} value={chargeDate(loan, charge)} onChange={(e) => setChargeDates((c) => ({ ...c, [k]: e.target.value }))} style={{ height: 46 }} />}
                      {!posted && (
                        <div style={{ display: 'flex', gap: 8 }}>
                          <button type="button" className="sp-btn sp-btn-ghost sp-btn-sm" onClick={() => setEditingCharges((c) => ({ ...c, [k]: !editingDate }))} style={{ height: 46 }}>{editingDate ? 'Done' : 'Edit date'}</button>
                          <button type="button" className="sp-btn sp-btn-dark sp-btn-sm" onClick={() => markPaid(loan, charge)} disabled={busyCharge === k} style={{ flex: 1, height: 46 }}>{busyCharge === k ? 'Adding…' : 'Add to card'}</button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </>
            )}

            <button type="button" onClick={() => setOpenSchedule((o) => ({ ...o, [loan.id]: !scheduleOpen }))} aria-expanded={scheduleOpen} style={{ height: 48, padding: '0 18px', borderRadius: 16, border: '1px solid #DCE8E5', background: '#FFFFFF', color: '#0A1F1C', fontSize: 13, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              Schedule · {paidCount} of {loan.schedule.length} paid
              <Ico d={P.down} size={14} stroke={2.6} style={{ transform: `rotate(${scheduleOpen ? 180 : 0}deg)`, transition: 'transform .35s var(--sp-out)' }} />
            </button>
            {scheduleOpen && (
              <div className="sp-rise" style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, whiteSpace: 'nowrap' }}>
                  <thead><tr style={{ fontSize: 11, color: '#526663', textAlign: 'left' }}><th style={th}>Month</th><th style={th}>Posts on</th><th style={th}>Status</th><th style={{ ...th, textAlign: 'right' }}>Total</th></tr></thead>
                  <tbody>
                    {loan.schedule.map((e) => {
                      const tone = e.status === 'paid' ? ['#DDF3EC', '#075E46', 'Paid'] : e.status === 'overdue' ? ['#FDE4DD', '#9F3412', 'Overdue'] : ['#EEF5F3', '#37524E', 'Pending'];
                      return (
                        <tr key={e.month} style={{ borderTop: '1px solid #EDF3F1' }}>
                          <td style={td}>Month {e.month}</td>
                          <td style={{ ...td, color: '#526663' }}>{fmt(postingDate(loan, e), 'd MMM yy')}</td>
                          <td style={td}><span className="sp-badge" style={{ background: tone[0], color: tone[1] }}>{tone[2]}</span></td>
                          <td style={{ ...td, textAlign: 'right', fontWeight: 600 }}>{m(e.totalPayable)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            <button type="button" className="sp-btn sp-btn-danger" onClick={() => { setDeleting(loan); setDeleteError(''); }} style={{ height: 48 }}>Delete EMI</button>
          </article>
        );
      })}

      {active.length === 0 && (
        <div className="sp-card sp-empty sp-rise sp-d2" style={{ marginTop: 18 }}>
          <span className="sp-ic" style={{ width: 64, height: 64, background: '#E2F5F0', color: '#0F766E' }}><Ico d={P.check} size={28} stroke={2.4} /></span>
          <strong style={{ fontSize: 17, fontWeight: 600 }}>{completed.length ? 'No active EMI loans' : 'No EMI loans yet'}</strong>
          <span style={{ fontSize: 13, lineHeight: 1.5, color: '#526663' }}>Open a credit card purchase in History and choose Convert to EMI to start tracking it here.</span>
          <Link to="/history" className="sp-btn sp-btn-dark" style={{ marginTop: 6 }}>Open history</Link>
        </div>
      )}

      {completed.length > 0 && (
        <section className="sp-card sp-rise sp-d4">
          <h2 className="sp-h2" style={{ fontSize: 18, marginBottom: 10 }}>Completed loans</h2>
          {completed.map((loan) => {
            const editable = canEdit(loan) && !!sourceOf(loan);
            return (
              <div key={loan.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 0', borderTop: '1px solid #EDF3F1' }}>
                <span style={{ flex: 1, minWidth: 0, fontSize: 13 }}><strong>{loan.transactionDescription}</strong><span style={{ display: 'block', fontSize: 11, color: '#526663' }}>{loan.loanNumber} · {m(loan.totalCost || 0)}</span></span>
                <button type="button" className="sp-btn sp-btn-ghost sp-btn-sm" onClick={() => setEditingLoan(loan)} disabled={!editable}>Edit</button>
                <button type="button" className="sp-btn sp-btn-danger sp-btn-sm" onClick={() => { setDeleting(loan); setDeleteError(''); }}>Delete</button>
              </div>
            );
          })}
        </section>
      )}

      {loans.length > 0 && <p style={{ margin: '14px 28px 0', fontSize: 12, color: '#526663', textAlign: 'center' }}>To start a new loan, open a card purchase in <Link to="/history">History</Link> and choose Convert to EMI.</p>}
      <div className="sp-spacer" />

      {deleting && (
        <Sheet title="Delete this EMI loan?" sub={`${deleting.transactionDescription} · ${deleting.loanNumber}`} onClose={() => setDeleting(null)}>
          <span style={{ fontSize: 13, lineHeight: 1.5, color: '#526663' }}>This removes the EMI loan, deletes its EMI fee and instalment entries, and restores the original purchase as a normal card expense. It can't be undone.</span>
          {deleteError && <Note tone="error">{deleteError}</Note>}
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="sp-btn sp-btn-ghost" onClick={() => setDeleting(null)} style={{ flex: 1 }}>Keep it</button>
            <button type="button" className="sp-btn" onClick={removeLoan} disabled={busyDelete} style={{ flex: 1, background: '#C2410C', color: '#FFFFFF' }}>{busyDelete ? 'Deleting…' : 'Delete EMI'}</button>
          </div>
        </Sheet>
      )}
      {editingLoan && editSource && <ConvertEmi entry={editSource} loan={editingLoan} onClose={() => setEditingLoan(null)} />}
      {toast && <Toast key={toast.at} title={toast.title} detail={toast.detail} />}
    </>
  );
}

const th = { padding: '8px 4px', fontWeight: 600 };
const td = { padding: '11px 4px' };
