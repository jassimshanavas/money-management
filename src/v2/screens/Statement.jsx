import React, { useMemo, useRef, useState, useEffect } from 'react';
import { format, parseISO, addDays } from 'date-fns';
import { useApp } from '../../hooks/useAppContext';
import { getWalletSummary } from '../../utils/helpers';
import { getWalletEMIMetrics } from '../../utils/emiCalculator';
import { navigate, Link } from '../router';
import { BackLink, Ico, Note, Sheet, Toast, WAVE } from '../ui/kit';
import { P } from '../ui/icons';
import { money, moneyShort, sameId, billingHistory } from '../lib/finance';
import useBillingSync from '../lib/useBillingSync';
import PaymentSheet from './PaymentSheet';
import StatementTrends from './StatementTrends';

// Billing history for one credit card: every cycle, how it was billed, and the
// payments matched to it, with graphs of every statement above the list.
// Statements are named by the month the bank makes them in.

const ordinal = (n) => `${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`;
const readCard = () => { try { return new URLSearchParams(window.location.search).get('card'); } catch { return null; } };

export default function Statement() {
  useBillingSync();
  const { wallets = [], transactions = [], emiLoans = [], categories = [], currency, updateWallet, deleteTransaction } = useApp();
  const cards = wallets.filter((w) => w.type === 'credit');
  const [cardId, setCardId] = useState(readCard);
  const raw = cards.find((w) => sameId(w.id, cardId)) || cards[0];
  const summary = useMemo(() => (raw ? getWalletSummary(raw, transactions, emiLoans) : null), [raw, transactions, emiLoans]);
  const wallet = raw && summary ? { ...raw, ...summary } : null;
  const history = useMemo(() => billingHistory(raw, transactions), [raw, transactions]);
  const emiBlocked = raw ? getWalletEMIMetrics(emiLoans, raw.id).emiBlockedAmount || 0 : 0;
  const [open, setOpen] = useState(null);
  const [part, setPart] = useState(null);
  const [editing, setEditing] = useState(null);
  const [recording, setRecording] = useState(null);
  const [asking, setAsking] = useState(null);
  const [debt, setDebt] = useState(null);
  const [toast, setToast] = useState(null);
  const [error, setError] = useState('');
  const toastTimer = useRef(null);
  const m = (v) => money(v, currency);
  useEffect(() => () => clearTimeout(toastTimer.current), []);
  const say = (title, detail) => { clearTimeout(toastTimer.current); setToast({ title, detail, at: Date.now() }); toastTimer.current = setTimeout(() => setToast(null), 5000); };

  if (!raw) {
    return (
      <>
        <div className="sp-topbar"><BackLink to="/wallets" label="Back to wallets" /></div>
        <div className="sp-card sp-empty sp-rise" style={{ marginTop: 24 }}>
          <span className="sp-ic" style={{ width: 64, height: 64, background: '#EEF5F3', color: '#0F766E' }}><Ico d={P.card} size={26} /></span>
          <strong style={{ fontSize: 16, fontWeight: 600 }}>No credit cards yet</strong>
          <span style={{ fontSize: 13, color: '#526663' }}>Add a credit card in Wallets to see its bills here.</span>
          <button type="button" className="sp-btn sp-btn-dark" onClick={() => navigate('/wallets')} style={{ marginTop: 6 }}>Open wallets</button>
        </div>
        <div className="sp-spacer" />
      </>
    );
  }

  // Summary figures, as in the classic modal.
  const totalBilled = history.reduce((s, h) => s + h.billedAmount, 0);
  const totalPaid = history.reduce((s, h) => s + h.totalPayments, 0);
  const rawOutstanding = history.filter((h) => !h.isCurrent).reduce((s, h) => s + h.remainingBalance, 0);
  const totalOutstanding = summary && summary.unpaidBillAmount != null ? summary.unpaidBillAmount : Math.max(0, rawOutstanding - emiBlocked);
  const settledCycles = history.filter((h) => h.isSettled).length;
  const totalCycles = history.filter((h) => h.billedAmount > 0 && !h.isCurrent).length;
  const firstUnpaid = history.find((h) => !h.isCurrent && h.remainingBalance > 0);

  // A cycle's badge and what is left on it. The oldest unpaid bill uses the
  // card's own unpaid figure, as the card details do.
  const look = (cycle) => {
    const isFirstUnpaid = firstUnpaid === cycle;
    const settled = cycle.isSettled || (isFirstUnpaid && summary != null && (summary.unpaidBillAmount ?? 1) === 0);
    const status = cycle.isPastDue && !settled ? ['Overdue', '#FDE4DD', '#9F3412', '#E8A48E']
      : settled ? ['Settled', '#DDF3EC', '#075E46', '#DCE8E5']
      : cycle.isPartiallyPaid ? ['Partly paid', '#FDF0D5', '#7A4700', '#E6B455']
      : cycle.isCurrent ? ['Current', '#E4ECFD', '#1E40AF', '#DCE8E5']
      : cycle.billedAmount > 0 ? ['Unpaid', '#FDF0D5', '#7A4700', '#E6B455']
      : ['No spend', '#F1F7F5', '#526663', '#DCE8E5'];
    const balance = isFirstUnpaid && summary?.unpaidBillAmount != null ? summary.unpaidBillAmount : cycle.remainingBalance;
    return { isFirstUnpaid, settled, status, balance };
  };

  // From a graph to the cycle in the list: open its breakdown and scroll to it.
  const openCycle = (cycle) => {
    const index = history.indexOf(cycle);
    if (index < 0) return;
    setOpen(index); setPart('buy');
    requestAnimationFrame(() => {
      const el = document.getElementById(`cycle-${cycle.billingDate.getTime()}`);
      if (el) el.scrollIntoView({ behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    });
  };

  // Deleting a payment, exactly as MultiWallet.handleDeletePaymentFromHistory.
  const removePayment = async (payment) => {
    setError('');
    const current = wallets.find((w) => sameId(w.id, raw.id));
    const existing = (current.payments || []).find((p) => p.id === payment.id);
    if (!existing) { setAsking(null); return; }
    const newPayments = (current.payments || []).filter((p) => p.id !== payment.id);
    const next = getWalletSummary({ ...current, payments: newPayments }, transactions, emiLoans);
    const related = transactions.filter((t) => String(t.paymentId) === String(payment.id));
    try {
      await Promise.all(related.map((t) => deleteTransaction(t.id)));
      await updateWallet(current.id, { payments: newPayments, unpaidBillAmount: next.unpaidBillAmount, hasUnpaidBill: next.unpaidBillAmount > 0 });
      setAsking(null);
      say('Payment deleted', `${m(payment.amount)}${related.length ? ` and ${related.length} linked ${related.length === 1 ? 'entry' : 'entries'}` : ''}`);
    } catch (err) {
      console.error('Spentro: payment delete failed', err);
      setError("Couldn't delete the payment. Check your connection and try again.");
      setAsking(null);
    }
  };

  return (
    <>
      <header style={{ padding: '20px 16px 0', display: 'flex', alignItems: 'center', gap: 14 }}>
        <BackLink to="/wallets" label="Back to wallets" />
        <div style={{ minWidth: 0 }}>
          <h1 style={{ margin: 0, fontFamily: 'var(--sp-display)', fontSize: 24, fontWeight: 600, letterSpacing: '-0.02em' }}>Billing history</h1>
          <div style={{ fontSize: 12, color: '#526663', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{raw.name} · bills on the {ordinal(Number(raw.billingDate))}</div>
        </div>
      </header>

      {cards.length > 1 && (
        <div role="group" aria-label="Card" className="sp-hscroll" style={{ gap: 8, padding: '14px 16px 0' }}>
          {cards.map((c) => <button key={c.id} type="button" className="sp-chip" aria-pressed={sameId(c.id, raw.id)} onClick={() => { setCardId(c.id); setOpen(null); navigate(`/wallets/billing?card=${encodeURIComponent(c.id)}`, { replace: true }); }} style={{ fontSize: 13 }}>{c.name}</button>)}
        </div>
      )}

      <section className="sp-hero sp-rise sp-d1" aria-label="Summary" style={{ marginTop: 18 }}>
        <img className="sp-wave" src={WAVE} alt="" />
        <div style={{ padding: '0 12px 18px' }}>
          <div style={{ fontSize: 12, color: '#C6EEE4' }}>Unpaid bill</div>
          <div style={{ fontFamily: 'var(--sp-display)', fontSize: 48, fontWeight: 600, letterSpacing: '-0.04em' }}>{m(totalOutstanding)}</div>
          <div style={{ fontSize: 12, color: '#C6EEE4' }}>{totalCycles ? `${settledCycles} of ${totalCycles} closed ${totalCycles === 1 ? 'cycle' : 'cycles'} settled` : 'No closed cycles yet'}</div>
        </div>
        <div className="sp-tiles" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', marginTop: 0 }}>
          <div className="sp-tile" style={{ padding: '12px 10px' }}><div className="sp-k">Total billed</div><strong style={{ fontSize: 14 }}>{moneyShort(totalBilled, currency)}</strong></div>
          <div className="sp-tile" style={{ padding: '12px 10px' }}><div className="sp-k">Total paid</div><strong style={{ fontSize: 14, color: '#0B7A5C' }}>{moneyShort(totalPaid, currency)}</strong></div>
          <div className="sp-tile" style={{ padding: '12px 10px' }}><div className="sp-k">Credit used</div><strong style={{ fontSize: 14 }}>{moneyShort(summary?.creditUsed ?? rawOutstanding, currency)}</strong>{emiBlocked > 0 && <div style={{ fontSize: 10, color: '#5B21B6', fontWeight: 600 }}>−{moneyShort(emiBlocked, currency)} EMI</div>}</div>
        </div>
      </section>

      {error && <Note tone="error" style={{ margin: '14px 16px 0' }}>{error}</Note>}

      {history.length > 0 && <StatementTrends key={raw.id} history={history} currency={currency} categories={categories} look={look} onOpen={openCycle} />}

      <Link to="/payday" className="sp-card sp-rise sp-d2" style={{ margin: '12px 16px 0', padding: '14px 16px', display: 'flex', alignItems: 'center', gap: 12, color: '#0A1F1C', textDecoration: 'none' }}>
        <span className="sp-ic" style={{ width: 38, height: 38, background: '#DDF3EC', color: '#075E46' }}><Ico d={P.calendar} size={17} /></span>
        <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
          <strong style={{ fontSize: 14, fontWeight: 600 }}>After card bills</strong>
          <span style={{ fontSize: 12, color: '#526663' }}>What each pay leaves once these bills are paid</span>
        </span>
        <Ico d={P.arrow} size={16} stroke={2.4} color="#526663" />
      </Link>

      <section className="sp-stagger" style={{ padding: '18px 16px 24px', display: 'flex', flexDirection: 'column', gap: 12 }}>
        {history.length === 0 && (
          <div className="sp-card sp-empty" style={{ margin: 0 }}>
            <strong style={{ fontSize: 16, fontWeight: 600 }}>No billing history yet</strong>
            <span style={{ fontSize: 13, color: '#526663' }}>Bills appear here once this card has entries.</span>
          </div>
        )}
        {history.map((cycle, index) => {
          const isOpen = open === index;
          const previous = history[index + 1] || null;
          const { isFirstUnpaid, settled, status, balance } = look(cycle);
          const balanceLabel = cycle.isCurrent ? 'Accrued' : cycle.isPastDue ? 'Overdue' : 'Balance';
          const payAmount = cycle.remainingBalance > 0 && !cycle.isCurrent ? balance : 0;
          const carry = previous?.carryforward || 0;
          const purchases = cycle.transactions.filter((t) => t.type === 'expense' && (!t.isTransfer || t.transferType === 'interest'));
          const credits = cycle.transactions.filter((t) => t.type === 'income' && !t.isTransfer);
          const moves = cycle.transactions.filter((t) => t.type === 'transfer' || (t.isTransfer && t.transferType === 'source_debit'));
          const parts = [
            ['buy', 'New purchases', `${cycle.initialDebt > 0 ? '+' : ''}${m(cycle.expenses)}`, '#0A1F1C', purchases, 'No purchases this cycle'],
            cycle.income > 0 && ['credit', 'Credits and refunds', `−${m(cycle.income)}`, '#0B7A5C', credits, ''],
            cycle.transfers !== 0 && ['move', 'Payments and transfers', `${cycle.transfers > 0 ? '−' : '+'}${m(Math.abs(cycle.transfers))}`, '#1E40AF', moves, ''],
          ].filter(Boolean);
          const formula = [Math.abs(carry) > 0.01 ? 'Carryforward' : null, cycle.initialDebt > 0 ? 'initial debt' : null, 'purchases'].filter(Boolean).join(' + ') + (cycle.income > 0 ? ' − credits' : '') + (cycle.transfers !== 0 ? ' − transfers' : '');

          return (
            <article key={cycle.billingDate.toISOString()} id={`cycle-${cycle.billingDate.getTime()}`} style={{ scrollMarginTop: 16, padding: 18, borderRadius: 30, background: '#FFFFFF', border: `1.5px solid ${status[3]}`, boxShadow: status[0] === 'Partly paid' || status[0] === 'Unpaid' || status[0] === 'Overdue' ? '0 24px 36px -28px rgba(120,80,0,.55)' : 'none' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                <div style={{ minWidth: 0 }}>
                  <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>{cycle.isCurrent ? 'This cycle' : `${format(cycle.nextBillingDate, 'MMMM yyyy')} statement`}</h2>
                  <div style={{ fontSize: 12, color: '#526663' }}>Spends {format(cycle.billingDate, 'd MMM')} – {format(addDays(cycle.nextBillingDate, -1), 'd MMM')} · statement {format(cycle.nextBillingDate, 'd MMM yyyy')}{index === history.length - 1 ? ' · first cycle' : ''}</div>
                </div>
                <span className="sp-badge" style={{ background: status[1], color: status[2], padding: '6px 12px' }}>{status[0]}</span>
              </div>

              <div style={{ marginTop: 14, display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6 }}>
                <div style={{ minWidth: 0 }}><div style={{ fontSize: 11, color: '#526663' }}>{cycle.isCurrent ? 'Unbilled' : 'Billed'}</div><strong style={{ fontSize: 14 }}>{m(cycle.billedAmount)}</strong></div>
                <div style={{ minWidth: 0 }}><div style={{ fontSize: 11, color: '#526663' }}>Paid</div><strong style={{ fontSize: 14, color: cycle.totalPayments > 0 ? '#0B7A5C' : '#0A1F1C' }}>{m(cycle.totalPayments)}</strong></div>
                <div style={{ minWidth: 0 }}><div style={{ fontSize: 11, color: '#526663' }}>{balanceLabel}</div><strong style={{ fontSize: 14, color: balance > 0 ? '#B23C17' : '#0B7A5C' }}>{m(balance)}</strong>{isFirstUnpaid && emiBlocked > 0 && <div style={{ fontSize: 10, color: '#5B21B6', fontWeight: 600 }}>−{m(emiBlocked)} EMI</div>}</div>
              </div>

              {(!cycle.isCurrent || payAmount > 0) && (
                <div style={{ marginTop: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                  {!cycle.isCurrent ? <span style={{ fontSize: 12, fontWeight: 600, color: cycle.isPastDue && !settled ? '#9F3412' : '#526663' }}>Due {format(cycle.dueDate, 'd MMM yyyy')}{cycle.isPastDue && !settled ? ` · ${Math.abs(cycle.daysUntilDue)} days overdue` : ''}</span> : <span />}
                  {payAmount > 0 && <button type="button" className="sp-btn sp-btn-dark sp-btn-sm" onClick={() => navigate(`/add?type=bill&card=${encodeURIComponent(raw.id)}&amount=${payAmount}&cycle=${encodeURIComponent(cycle.billingDate.toISOString())}`)}>Pay {moneyShort(payAmount, currency)}</button>}
                </div>
              )}
              {payAmount > 0 && <button type="button" onClick={() => setRecording({ ...wallet, unpaidBillAmount: payAmount, hasUnpaidBill: true })} style={{ marginTop: 4, minHeight: 40, fontSize: 12, fontWeight: 600, color: '#0F766E' }}>Record a payment without moving money</button>}

              {cycle.payments.length > 0 && (
                <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {cycle.payments.map((p) => (
                    <div key={String(p.id)} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 6px 6px 14px', borderRadius: 999, background: '#E2F5F0', fontSize: 12 }}>
                      <strong style={{ color: '#076146' }}>{m(p.amount)}</strong>
                      <span style={{ color: '#37524E', marginRight: 'auto', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>paid {format(parseISO(p.date), 'd MMM')}{p.type === 'full' ? ' · full' : p.type === 'partial' ? ' · partial' : ''}</span>
                      {p.type === 'from-transaction' ? (
                        <span style={{ padding: '0 10px', color: '#526663', fontSize: 11 }}>From an entry</span>
                      ) : (
                        <>
                          <button type="button" onClick={() => setEditing(p)} style={chipBtn}>Edit</button>
                          <button type="button" onClick={() => setAsking(p)} style={{ ...chipBtn, color: '#A33412' }}>Delete</button>
                        </>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {cycle.initialDebt > 0 && (
                <div style={{ marginTop: 12, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '6px 6px 6px 14px', borderRadius: 999, background: '#F1F7F5', fontSize: 12 }}>
                  <span>Debt at setup <strong>{m(cycle.initialDebt)}</strong></span>
                  <button type="button" onClick={() => setDebt(cycle.initialDebt)} style={chipBtn}>Edit initial debt</button>
                </div>
              )}

              <button type="button" onClick={() => { setOpen(isOpen ? null : index); setPart('buy'); }} aria-expanded={isOpen} style={{ marginTop: 12, width: '100%', height: 46, borderRadius: 999, border: '1px solid #DCE8E5', background: '#FFFFFF', color: '#0A1F1C', fontSize: 13, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                {isOpen ? 'Hide the breakdown' : 'How this bill was calculated'}
                <Ico d={P.down} size={14} stroke={2.6} style={{ transform: `rotate(${isOpen ? 180 : 0}deg)`, transition: 'transform .35s var(--sp-out)' }} />
              </button>

              {isOpen && (
                <div className="sp-stagger" style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <h3 style={{ margin: 0, fontSize: 13, fontWeight: 600 }}>How this bill was calculated</h3>
                  {Math.abs(carry) > 0.01 && <div style={line}><span style={{ color: '#526663' }}>Previous cycle carryforward</span><strong>{carry >= 0 ? '+' : '−'}{m(Math.abs(carry))}</strong></div>}
                  {cycle.initialDebt > 0 && <div style={line}><span style={{ color: '#526663' }}>Initial debt</span><strong>+{m(cycle.initialDebt)}</strong></div>}
                  {parts.map(([id, label, total, color, items, empty]) => (
                    <div key={id} style={{ borderRadius: 18, background: '#F1F7F5' }}>
                      <button type="button" onClick={() => setPart(part === id ? null : id)} aria-expanded={part === id} style={{ width: '100%', minHeight: 48, padding: '0 14px', color: '#0A1F1C', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13 }}>
                        <span>{label}</span>
                        <strong style={{ color, display: 'flex', alignItems: 'center', gap: 6 }}>{total}<Ico d={P.down} size={12} stroke={2.6} style={{ transform: `rotate(${part === id ? 180 : 0}deg)`, transition: 'transform .3s var(--sp-out)' }} /></strong>
                      </button>
                      {part === id && (
                        <div style={{ padding: '0 14px 10px', maxHeight: 240, overflowY: 'auto' }}>
                          {items.length === 0 && <div style={{ padding: '7px 0', fontSize: 12, color: '#526663' }}>{empty || 'Nothing here'}</div>}
                          {items.map((t) => (
                            <div key={t.id} style={{ display: 'flex', gap: 10, padding: '7px 0', borderTop: '1px solid #DCE8E5', fontSize: 12 }}>
                              <span style={{ width: 48, flex: 'none', color: '#526663' }}>{format(parseISO(t.date), 'd MMM')}</span>
                              <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.description || t.category || 'Uncategorized'}</span>
                              <strong>{m(t.amount)}</strong>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                  <div style={{ marginTop: 4, padding: '14px 16px', borderRadius: 18, background: '#0B3F38', color: '#FFFFFF' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 600 }}><span>Total statement</span><span>{m(cycle.billedAmount)}</span></div>
                    <div style={{ fontSize: 11, color: '#BDEBE0', marginTop: 3 }}>{formula.charAt(0).toUpperCase() + formula.slice(1)}</div>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6, marginTop: 4 }}>
                    <div style={{ padding: 10, borderRadius: 16, background: '#FDEDE7', minWidth: 0 }}><div style={{ fontSize: 11, color: '#37524E' }}>Expenses</div><strong style={{ fontSize: 13 }}>{moneyShort(cycle.expenses, currency)}</strong></div>
                    <div style={{ padding: 10, borderRadius: 16, background: '#E2F5F0', minWidth: 0 }}><div style={{ fontSize: 11, color: '#37524E' }}>Credits</div><strong style={{ fontSize: 13 }}>{moneyShort(cycle.income, currency)}</strong></div>
                    <div style={{ padding: 10, borderRadius: 16, background: '#E4ECFD', minWidth: 0 }}><div style={{ fontSize: 11, color: '#37524E' }}>Transfers</div><strong style={{ fontSize: 13 }}>{moneyShort(cycle.transfers, currency)}</strong></div>
                  </div>
                  {cycle.payments.length > 0 && (
                    <>
                      <h3 style={{ margin: '12px 0 0', fontSize: 13, fontWeight: 600 }}>Payment history ({cycle.payments.length})</h3>
                      {cycle.payments.map((p) => <div key={`h${p.id}`} style={{ ...line, padding: '8px 0', borderBottom: '1px solid #EDF3F1' }}><span>{format(parseISO(p.date), 'd MMM yyyy')}{p.type === 'full' ? ' · full' : p.type === 'partial' ? ' · partial' : ''}</span><strong>{m(p.amount)}</strong></div>)}
                    </>
                  )}
                  {cycle.transactions.length > 0 && (
                    <>
                      <h3 style={{ margin: '12px 0 0', fontSize: 13, fontWeight: 600 }}>Entries ({cycle.transactions.length})</h3>
                      <div style={{ maxHeight: 320, overflowY: 'auto' }}>
                        {cycle.transactions.map((t) => (
                          <div key={`t${t.id}`} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '9px 0', borderBottom: '1px solid #EDF3F1', fontSize: 13 }}>
                            <span style={{ minWidth: 0, display: 'flex', flexDirection: 'column' }}><strong style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.description || t.category}</strong><span style={{ fontSize: 11, color: '#526663' }}>{format(parseISO(t.date), 'd MMM yyyy')} · {t.category}</span></span>
                            <strong style={{ flex: 'none', color: t.type === 'expense' ? '#0A1F1C' : '#0B7A5C' }}>{t.type === 'expense' ? '−' : '+'}{m(t.amount)}</strong>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              )}
            </article>
          );
        })}
        {history.length > 0 && <p style={{ margin: 0, textAlign: 'center', fontSize: 12, color: '#526663' }}>A cycle past its due date with a balance is marked <strong style={{ color: '#A33412' }}>Overdue</strong>.</p>}
      </section>
      <div className="sp-spacer" style={{ flexBasis: 100 }} />

      {editing && <PaymentSheet wallet={wallet} initial={editing} onClose={() => setEditing(null)} onSaved={(title, detail) => { setEditing(null); say(title, detail); }} />}
      {recording && <PaymentSheet wallet={recording} onClose={() => setRecording(null)} onSaved={(title, detail) => { setRecording(null); say(title, detail); }} />}
      {asking && (() => {
        const linked = transactions.filter((t) => String(t.paymentId) === String(asking.id)).length;
        return (
          <Sheet title="Delete this payment?" sub={`${m(asking.amount)} · paid ${format(parseISO(asking.date), 'd MMM yyyy')}`} onClose={() => setAsking(null)}>
            <span style={{ fontSize: 13, lineHeight: 1.5, color: '#526663' }}>
              The payment is removed from {raw.name}'s billing history{linked ? `, along with its ${linked} linked ${linked === 1 ? 'entry' : 'entries'} in your history` : ''}. This can't be undone.
            </span>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="sp-btn sp-btn-ghost" onClick={() => setAsking(null)} style={{ flex: 1 }}>Keep it</button>
              <button type="button" className="sp-btn" onClick={() => removePayment(asking)} style={{ flex: 1, background: '#C2410C', color: '#FFFFFF' }}>Delete</button>
            </div>
          </Sheet>
        );
      })()}
      {debt !== null && <DebtSheet wallet={raw} current={debt} onClose={() => setDebt(null)} onSaved={(v) => { setDebt(null); say('Initial debt updated', m(v)); }} />}
      {toast && <Toast key={toast.at} title={toast.title} detail={toast.detail} />}
    </>
  );
}

const chipBtn = { height: 44, padding: '0 12px', borderRadius: 999, background: '#FFFFFF', color: '#0A1F1C', fontSize: 12, fontWeight: 600 };
const line = { display: 'flex', justifyContent: 'space-between', gap: 10, padding: '10px 14px', fontSize: 13 };

// Replaces the classic prompt for the card's starting debt (its balance field).
function DebtSheet({ wallet, current, onClose, onSaved }) {
  const { updateWallet, currency } = useApp();
  const [value, setValue] = useState(String(current));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async (e) => {
    e.preventDefault();
    const parsed = parseFloat(value);
    if (Number.isNaN(parsed) || parsed < 0) { setError('Enter zero or a positive amount.'); return; }
    setBusy(true);
    try { await updateWallet(wallet.id, { balance: parsed }); onSaved(parsed); }
    catch (err) { console.error('Spentro: debt update failed', err); setError("Couldn't save. Check your connection and try again."); setBusy(false); }
  };
  return (
    <Sheet title="Edit initial debt" sub={`${wallet.name} · now ${money(current, currency)}`} onClose={onClose}>
      <form onSubmit={save} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <label className="sp-field">Debt when you added the card<input className="sp-input" type="text" inputMode="decimal" autoFocus value={value} onChange={(e) => { setValue(e.target.value.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1')); setError(''); }} /></label>
        <span className="sp-help">This is added to the card's first billing cycle and to its credit limit used.</span>
        {error && <Note tone="error">{error}</Note>}
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="sp-btn sp-btn-ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="sp-btn sp-btn-dark" disabled={busy} style={{ flex: 1 }}>{busy ? 'Saving…' : 'Save'}</button>
        </div>
      </form>
    </Sheet>
  );
}
