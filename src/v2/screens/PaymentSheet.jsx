import React, { useEffect, useState } from 'react';
import { format } from 'date-fns';
import { useApp } from '../../hooks/useAppContext';
import { getWalletSummary } from '../../utils/helpers';
import { Sheet, Note } from '../ui/kit';
import { money, localDay } from '../lib/finance';

// Records (or edits) a payment on a credit card's own payment list, exactly
// like the classic PaymentModal + MultiWallet.handlePayment. It adds no
// entries and moves no money, so the screen says so plainly.

const clean = (v) => v.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1');

export function savePayment({ wallet, amount, date, paymentId, transactions, emiLoans, updateWallet }) {
  const existingPayments = wallet.payments || [];
  let newPayments;
  if (paymentId) {
    if (!existingPayments.find((p) => p.id === paymentId)) return Promise.resolve(false);
    newPayments = existingPayments.map((p) => (p.id === paymentId
      ? { ...p, amount, date: new Date(date).toISOString(), type: amount >= (p.billAmount || 0) ? 'full' : 'partial' }
      : p));
  } else {
    const maxPayable = wallet.unpaidBillAmount || 0;
    newPayments = [...existingPayments, { id: Date.now(), amount, date: new Date(date).toISOString(), billAmount: maxPayable, type: amount >= maxPayable ? 'full' : 'partial' }];
  }
  const summary = getWalletSummary({ ...wallet, payments: newPayments }, transactions, emiLoans);
  return Promise.resolve(updateWallet(wallet.id, { payments: newPayments, unpaidBillAmount: summary.unpaidBillAmount, hasUnpaidBill: summary.unpaidBillAmount > 0 })).then(() => true);
}

export default function PaymentSheet({ wallet, initial = null, onClose, onSaved }) {
  const { currency, transactions = [], emiLoans = [], updateWallet } = useApp();
  const [kind, setKind] = useState(initial ? 'custom' : 'full');
  const [amount, setAmount] = useState(initial ? String(initial.amount) : '');
  const [day, setDay] = useState(initial ? String(initial.date).split('T')[0] : format(new Date(), 'yyyy-MM-dd'));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const m = (v) => money(v, currency);
  useEffect(() => { setError(''); }, [kind, amount]);

  const maxPayable = wallet.unpaidBillAmount || 0;
  const unbilled = wallet.unbilledAmount || 0;
  const value = kind === 'full' ? maxPayable : parseFloat(amount);
  const remaining = kind === 'full' ? 0 : Math.max(0, maxPayable - (parseFloat(amount) || 0));
  const isFull = kind === 'full' || parseFloat(amount) >= maxPayable;
  const due = wallet.dueDate ? new Date(wallet.dueDate) : null;
  const d = wallet.daysUntilDue;

  const submit = async () => {
    if (Number.isNaN(value) || !(value > 0)) { setError('Enter an amount above zero.'); return; }
    if (!initial && value > maxPayable) { setError(`A payment can't be more than the unpaid bill of ${m(maxPayable)}.`); return; }
    setBusy(true);
    try {
      const ok = await savePayment({ wallet, amount: value, date: day, paymentId: initial?.id, transactions, emiLoans, updateWallet });
      if (!ok) { setError("That payment couldn't be found on the card any more."); return; }
      onSaved(initial ? 'Payment updated' : 'Payment recorded', `${m(value)} · ${wallet.name}`);
    } catch (err) {
      console.error('Spentro: payment save failed', err);
      setError("Couldn't save the payment. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const option = (on) => ({ height: 66, borderRadius: 22, border: `2px solid ${on ? '#0F766E' : '#E3EEEB'}`, background: on ? '#E2F5F0' : '#FFFFFF', color: '#0A1F1C', fontSize: 13, fontWeight: 600, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2 });
  const parsedDay = localDay(day);

  return (
    <Sheet title={initial ? 'Edit payment' : 'Record a payment'} sub={wallet.name} onClose={onClose}>
      <div style={{ padding: 16, borderRadius: 24, background: '#F1F7F5', display: 'flex', flexDirection: 'column', gap: 10, fontSize: 13 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
          <span>Unpaid bill (due){due && d !== null && d !== undefined && <span style={{ display: 'block', fontSize: 11, color: '#7A4700' }}>Due {format(due, 'd MMM yyyy')} · {d > 0 ? `${d} days left` : d === 0 ? 'due today' : `${Math.abs(d)} days overdue`}</span>}</span>
          <strong style={{ fontSize: 18, color: '#B23C17' }}>{m(maxPayable)}</strong>
        </div>
        {unbilled > 0 && (
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
            <span>Unbilled new spending<span style={{ display: 'block', fontSize: 11, color: '#526663' }}>Billed on {wallet.nextBillingDate ? format(new Date(wallet.nextBillingDate), 'd MMM') : 'the next billing date'}</span></span>
            <strong>{m(unbilled)}</strong>
          </div>
        )}
        <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: 10, borderTop: '1px solid #DCE8E5' }}><span>Total outstanding</span><strong>{m(maxPayable + unbilled)}</strong></div>
      </div>

      <div role="group" aria-label="Payment type" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
        <button type="button" aria-pressed={kind === 'full'} onClick={() => setKind('full')} style={option(kind === 'full')}>Full payment<span style={{ fontSize: 11, fontWeight: 400 }}>{m(maxPayable)}</span></button>
        <button type="button" aria-pressed={kind === 'custom'} onClick={() => setKind('custom')} style={option(kind === 'custom')}>Custom amount<span style={{ fontSize: 11, fontWeight: 400 }}>Partial payment</span></button>
      </div>

      {kind === 'custom' && (
        <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
          <label className="sp-field" style={{ flex: 1 }}>
            {initial ? 'Amount' : `Amount (max ${m(maxPayable)})`}
            <input className="sp-input" type="text" inputMode="decimal" autoFocus value={amount} onChange={(e) => setAmount(clean(e.target.value))} placeholder="0.00" style={{ fontSize: 18, fontWeight: 600 }} />
          </label>
          {!initial && <button type="button" className="sp-btn sp-btn-soft" onClick={() => setAmount(String(maxPayable))} style={{ height: 52, borderRadius: 16 }}>Use max</button>}
        </div>
      )}

      <label className="sp-field">
        Payment date
        <input className="sp-input" type="date" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} />
        {parsedDay && <span className="sp-help">{format(parsedDay, 'EEEE, d MMMM yyyy')}</span>}
      </label>

      {(kind === 'full' || parseFloat(amount) > 0) && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <span style={{ fontSize: 13 }}>Bill left after this</span>
          <strong style={{ fontSize: 20, color: remaining === 0 ? '#0B7A5C' : '#B4530A' }}>{m(remaining)}</strong>
        </div>
      )}
      {isFull && (kind === 'full' || parseFloat(amount) > 0) && <Note>This payment clears the bill in the billing history.</Note>}
      <Note tone="warn">This saves the payment to the card's billing history only. It doesn't add an entry or take money from another wallet, so the unpaid bill shown on your wallets doesn't change. To pay from a wallet, use Pay bill.</Note>
      {error && <Note tone="error">{error}</Note>}

      <div style={{ display: 'flex', gap: 8 }}>
        <button type="button" className="sp-btn sp-btn-ghost" onClick={onClose} style={{ height: 56 }}>Cancel</button>
        <button type="button" className="sp-btn sp-btn-dark" onClick={submit} disabled={busy || (kind === 'custom' && !(parseFloat(amount) > 0))} style={{ flex: 1, height: 56 }}>{busy ? 'Saving…' : initial ? 'Save payment' : 'Confirm payment'}</button>
      </div>
    </Sheet>
  );
}
