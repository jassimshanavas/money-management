import React, { useMemo, useRef, useState, useEffect } from 'react';
import { format } from 'date-fns';
import { useApp } from '../../hooks/useAppContext';
import { getBillingCycleDates, isBetweenBillingAndDue } from '../../utils/helpers';
import { navigate } from '../router';
import { Ico, Note, Sheet, Toast } from '../ui/kit';
import { P } from '../ui/icons';
import { walletArt, walletInk, walletGlow } from '../lib/look';
import { money, moneyShort, walletsWithSummary, sameId, localDay } from '../lib/finance';
import useBillingSync from '../lib/useBillingSync';
import PaymentSheet from './PaymentSheet';
import LimitSheet from './LimitSheet';
import StatementSheet from './StatementSheet';

// Wallets and cards. Creating, renaming, selecting and deleting wallets call
// the same context functions with the same fields as the classic MultiWallet.

const COLORS = [['#14b8a6', 'Teal'], ['#8b5cf6', 'Purple'], ['#ec4899', 'Pink'], ['#f59e0b', 'Amber'], ['#10b981', 'Green'], ['#3b82f6', 'Blue']];
const ICONS = [['💼', 'Briefcase'], ['💳', 'Card'], ['🏦', 'Bank'], ['💰', 'Money bag'], ['📱', 'Phone'], ['💎', 'Diamond']];
const EMPTY = { name: '', color: COLORS[0][0], icon: ICONS[0][0], type: 'cash', balance: '', creditLimit: '', billingDate: '', dueDateDuration: '20', existingDebt: '', lastBillPaid: '', lastBillAmount: '' };
const decimal = (v, signed = false) => {
  const neg = signed && v.trim().startsWith('-');
  const body = v.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1');
  return neg ? `-${body}` : body;
};
const whole = (v) => v.replace(/[^0-9]/g, '').slice(0, 2);
const ordinal = (n) => `${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`;

export default function Wallets() {
  useBillingSync();
  const { wallets = [], transactions = [], emiLoans = [], currency, selectedWallet, updateWallet, deleteWallet, setSelectedWallet, setFilterWallet } = useApp();
  const ws = useMemo(() => walletsWithSummary(wallets, transactions, emiLoans), [wallets, transactions, emiLoans]);
  const total = ws.reduce((s, w) => s + (w.calculatedBalance || 0), 0);
  const sel = ws.find((w) => sameId(w.id, selectedWallet)) || ws[0];
  const [form, setForm] = useState(ws.length === 0);
  const [renaming, setRenaming] = useState(null);
  const [asking, setAsking] = useState(null);
  const [paying, setPaying] = useState(null);
  const [limitFor, setLimitFor] = useState(null);
  const [statementFor, setStatementFor] = useState(null);
  const [toast, setToast] = useState(null);
  const [error, setError] = useState('');
  const toastTimer = useRef(null);
  const m = (v) => money(v, currency);
  const symbol = money(0, currency).replace(/[\d.,\s]/g, '');
  useEffect(() => () => clearTimeout(toastTimer.current), []);

  const say = (title, detail) => {
    clearTimeout(toastTimer.current);
    setToast({ title, detail, at: Date.now() });
    toastTimer.current = setTimeout(() => setToast(null), 5000);
  };

  const remove = async (w) => {
    setError('');
    try {
      await deleteWallet(w.id);
      if (sameId(selectedWallet, w.id)) {
        const other = wallets.find((x) => !sameId(x.id, w.id));
        if (other) setSelectedWallet(other.id);
      }
      setAsking(null);
      say('Wallet deleted', w.name);
    } catch (err) {
      console.error('Spentro: wallet delete failed', err);
      setError("Couldn't delete the wallet. Check your connection and try again.");
    }
  };

  const [whole0, cents0] = Math.abs(total).toFixed(2).split('.');

  return (
    <>
      <header className="sp-rise" style={{ padding: '30px 16px 0 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <h1 style={{ margin: 0, fontFamily: 'var(--sp-display)', letterSpacing: '-0.025em', fontSize: 34, fontWeight: 600 }}>Wallets</h1>
        <button type="button" className="sp-btn sp-btn-dark sp-btn-sm" onClick={() => setForm(!form)} aria-expanded={form} style={{ height: 46 }}>
          {form ? 'Close' : <><Ico d={P.plus} size={16} stroke={2.6} />New wallet</>}
        </button>
      </header>
      <div className="sp-rise sp-d1" style={{ padding: '12px 24px 0' }}>
        <div style={{ fontSize: 12, color: '#526663' }}>Total balance across all wallets</div>
        <div style={{ fontFamily: 'var(--sp-display)', fontSize: 46, fontWeight: 600, letterSpacing: '-0.04em', whiteSpace: 'nowrap' }}>
          <span style={{ color: '#7D928E', fontSize: 30 }}>{total < 0 ? '−' : ''}{symbol} </span>{Number(whole0).toLocaleString('en-US')}<span style={{ color: '#7D928E', fontSize: 30 }}>.{cents0}</span>
        </div>
      </div>

      {form && <NewWallet onCancel={() => setForm(false)} onCreated={(name) => { setForm(false); say('Wallet created', name); }} />}

      {error && <Note tone="error" style={{ margin: '14px 16px 0' }}>{error}</Note>}

      <section className="sp-rise sp-d2" aria-label="Your wallets" style={{ padding: '18px 16px 0', display: 'flex', flexDirection: 'column' }}>
        {ws.map((w, i) => {
          const on = sel && sameId(sel.id, w.id);
          const credit = w.type === 'credit';
          const amount = credit ? m(w.creditUsed || 0) : m(w.calculatedBalance || 0);
          return (
            <article key={w.id} style={{ flex: 'none', position: 'relative', zIndex: on ? 10 : i + 1, height: on ? 196 : 84, marginTop: i === 0 ? 0 : -18, overflow: 'hidden', borderRadius: 30, background: walletArt(w), border: '1px solid rgba(255,255,255,.7)', boxShadow: `0 0 0 ${on ? 3 : 0}px #14B8A6, ${on ? '0 28px 36px -24px' : '0 12px 20px -16px'} ${walletGlow(w)}`, color: walletInk(w), transition: 'height .56s cubic-bezier(.34,1.25,.5,1), box-shadow .4s var(--sp-out)' }}>
              <svg aria-hidden="true" width="100%" height="196" viewBox="0 0 358 196" preserveAspectRatio="none" style={{ position: 'absolute', left: 0, top: 0 }} fill="none" stroke="#FFFFFF" strokeOpacity=".4"><circle cx="320" cy="230" r="150" /><circle cx="350" cy="250" r="205" /><path d="M-20 160C90 60 200 60 380 120" /></svg>
              <button type="button" onClick={() => setSelectedWallet(w.id)} aria-pressed={!!on} aria-label={`Use ${w.name}`} style={{ position: 'absolute', inset: 0, width: '100%', padding: '20px 22px', color: 'inherit', textAlign: 'left', display: 'flex', flexDirection: 'column', justifyContent: 'flex-start', gap: 14 }}>
                <span style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                  <span style={{ minWidth: 0, display: 'flex', alignItems: 'center', gap: 8, fontSize: 16, fontWeight: 600 }}>
                    {w.icon && <span aria-hidden="true" style={{ fontSize: 16, lineHeight: 1 }}>{w.icon}</span>}
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{w.name}</span>
                  </span>
                  {on
                    ? <span className="sp-pop" style={{ flex: 'none', fontSize: 11, fontWeight: 700, padding: '5px 11px', borderRadius: 999, background: 'rgba(255,255,255,.9)', color: '#0A1F1C' }}>Selected</span>
                    : <span className="sp-fade" style={{ flex: 'none', fontFamily: 'var(--sp-display)', fontSize: 18, fontWeight: 600, letterSpacing: '-0.02em' }}>{amount}</span>}
                </span>
                {on && (
                  <span className="sp-rise" style={{ display: 'flex', flexDirection: 'column' }}>
                    <span style={{ fontSize: 12 }}>{credit ? 'Credit limit used' : 'Balance'}</span>
                    <span style={{ fontFamily: 'var(--sp-display)', fontSize: 34, fontWeight: 600, letterSpacing: '-0.035em' }}>{amount}</span>
                  </span>
                )}
              </button>
              {on && (
                <div className="sp-rise sp-d2" style={{ position: 'absolute', left: 16, bottom: 14, display: 'flex', gap: 8 }}>
                  <button type="button" onClick={() => setRenaming(w)} aria-label={`Rename ${w.name}`} style={cardBtn}><Ico d={P.pencil} size={18} /></button>
                  {wallets.length > 1 && <button type="button" onClick={() => setAsking(w)} aria-label={`Delete ${w.name}`} style={{ ...cardBtn, color: '#A33412' }}><Ico d={P.trash} size={18} /></button>}
                </div>
              )}
              {on && <span className="sp-fade" style={{ position: 'absolute', right: 22, bottom: 26, fontSize: 12, fontWeight: 600 }}>{credit ? `Net ${m(w.calculatedBalance || 0)}` : `${w.transactionCount} ${w.transactionCount === 1 ? 'entry' : 'entries'}`}</span>}
            </article>
          );
        })}
        {ws.length === 0 && !form && (
          <button type="button" onClick={() => setForm(true)} style={{ padding: 22, borderRadius: 30, border: '1.5px dashed #9FC9BF', background: '#FFFFFF', color: '#0B5A4F', fontSize: 14, fontWeight: 600 }}>Add your first wallet</button>
        )}
      </section>

      {sel && (
        <section key={sel.id} className="sp-base sp-rise sp-d3" aria-label={`${sel.name} details`} style={{ gap: 14 }}>
          <div className="sp-grab" />
          <h2 className="sp-h2" style={{ margin: '0 8px', fontSize: 20 }}>{sel.name}</h2>
          {sel.type === 'credit' ? <CardDetails w={sel} m={m} currency={currency} onRecord={() => setPaying(sel)} onLimit={() => setLimitFor(sel)} onStatement={() => setStatementFor(sel)} /> : (
            <>
              <div className="sp-stagger" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
                <div style={{ padding: 16, borderRadius: 22, background: '#E2F5F0', minWidth: 0 }}><div style={{ fontSize: 12, color: '#37524E' }}>Income</div><strong className="sp-money" style={{ fontSize: 20, color: '#076146' }}>{moneyShort(sel.income || 0, currency)}</strong></div>
                <div style={{ padding: 16, borderRadius: 22, background: '#FDEDE7', minWidth: 0 }}><div style={{ fontSize: 12, color: '#37524E' }}>Expenses</div><strong className="sp-money" style={{ fontSize: 20, color: '#9F3412' }}>{moneyShort(sel.expenses || 0, currency)}</strong></div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', padding: '0 8px' }}>
                {[['Starting balance', m(sel.initialBalance || 0)], ['Transfers in and out', `${(sel.transfers || 0) >= 0 ? '+' : '−'}${m(Math.abs(sel.transfers || 0))}`], ['Entries', String(sel.transactionCount || 0)]].map(([k, v]) => (
                  <div key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '11px 0', borderBottom: '1px solid #EDF3F1', fontSize: 13 }}><span style={{ color: '#526663' }}>{k}</span><strong style={{ fontWeight: 600 }}>{v}</strong></div>
                ))}
              </div>
              <p style={{ margin: '0 8px', fontSize: 13, color: '#526663' }}>{sameId(selectedWallet, sel.id) ? 'Selected. New entries use this wallet.' : 'Tap the card to make new entries use this wallet.'}</p>
            </>
          )}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="sp-btn sp-btn-ghost" onClick={() => { setFilterWallet(String(sel.id)); navigate('/history'); }} style={{ flex: 1 }}>See entries</button>
            {sel.type === 'credit' && <button type="button" className="sp-btn sp-btn-ghost" onClick={() => navigate(`/wallets/billing?card=${encodeURIComponent(sel.id)}`)} style={{ flex: 1 }}>Billing history</button>}
            {sel.type === 'credit' && sel.activeEMILoans > 0 && <button type="button" className="sp-btn sp-btn-ghost" onClick={() => navigate('/emi')} style={{ flex: '1 0 100%' }}>EMI loans</button>}
          </div>
        </section>
      )}
      {!sel && <div className="sp-spacer" />}

      {renaming && <RenameSheet wallet={renaming} onClose={() => setRenaming(null)} onSaved={(name) => { setRenaming(null); say('Wallet renamed', name); }} />}
      {asking && (
        <Sheet title={`Delete ${asking.name}?`} onClose={() => setAsking(null)}>
          <span style={{ fontSize: 13, lineHeight: 1.5, color: '#526663' }}>
            The wallet is removed and this can't be undone. {(() => { const n = transactions.filter((t) => sameId(t.walletId, asking.id)).length; return n ? `Its ${n} ${n === 1 ? 'entry stays' : 'entries stay'} in your history but won't belong to any wallet.` : 'It has no entries.'; })()}
          </span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="sp-btn sp-btn-ghost" onClick={() => setAsking(null)} style={{ flex: 1 }}>Keep wallet</button>
            <button type="button" className="sp-btn" onClick={() => remove(asking)} style={{ flex: 1, background: '#C2410C', color: '#FFFFFF' }}>Delete</button>
          </div>
        </Sheet>
      )}
      {statementFor && <StatementSheet wallet={statementFor} onClose={() => setStatementFor(null)} onSaved={(title, detail) => { setStatementFor(null); say(title, detail); }} />}
      {limitFor && <LimitSheet wallet={limitFor} onClose={() => setLimitFor(null)} onSaved={(title, detail) => { setLimitFor(null); say(title, detail); }} />}
      {paying && <PaymentSheet wallet={paying} onClose={() => setPaying(null)} onSaved={(title, detail) => { setPaying(null); say(title, detail); }} />}
      {toast && <Toast key={toast.at} title={toast.title} detail={toast.detail} />}
    </>
  );
}

const cardBtn = { width: 44, height: 44, borderRadius: 999, border: '1px solid rgba(255,255,255,.6)', background: 'rgba(255,255,255,.82)', color: '#0A1F1C', boxShadow: '0 8px 14px -8px rgba(0,0,0,.45)', display: 'flex', alignItems: 'center', justifyContent: 'center' };

function CardDetails({ w, m, currency, onRecord, onLimit, onStatement }) {
  const limit = w.creditLimit || 0;
  const pct = (v) => `${limit > 0 ? Math.min(100, Math.max(0, (v / limit) * 100)) : 0}%`;
  const legend = [['Unpaid bill', w.unpaidBillAmount || 0, '#D9622B'], ['Unbilled', w.unbilledAmount || 0, '#D97706'], ['EMI blocked', w.emiBlockedAmount || 0, '#7C5CDB'], ['Available', w.availableCredit || 0, '#BFE9DF']];
  const d = w.daysUntilDue;
  const dueColor = d !== null && d !== undefined && d < 7 ? '#B23C17' : d !== null && d !== undefined && d < 14 ? '#8A4F00' : '#0A1F1C';
  const unpaid = w.hasUnpaidBill && (w.unpaidBillAmount || 0) > 0;
  const changes = Array.isArray(w.creditLimitHistory) ? w.creditLimitHistory : [];
  const last = changes[changes.length - 1];
  const lastDay = last ? localDay(last.date) : null;
  const lastRaise = last && lastDay ? `${Number(last.to) >= Number(last.from) ? 'Raised' : 'Lowered'} ${format(lastDay, 'd MMM yyyy')} · was ${moneyShort(last.from, currency)}` : '';
  const facts = [
    ['Credit limit', m(limit), null, { onClick: onLimit, label: `Change the credit limit of ${w.name}`, sub: lastRaise }],
    ['Credit limit used', m(w.creditUsed || 0)],
    ['Available', m(w.availableCredit || 0), '#0B7A5C'],
    ['Net impact', m(w.calculatedBalance || 0)],
    w.activeEMILoans > 0 && ['Active EMI loans', String(w.activeEMILoans)],
    w.activeEMILoans > 0 && ['EMI blocked', m(w.emiBlockedAmount || 0), '#5B21B6'],
    w.activeEMILoans > 0 && ['Next EMI', w.nextEMIDueDate ? `${format(new Date(w.nextEMIDueDate), 'd MMM')} · ${m(w.nextEMIAmount || 0)}` : 'No pending EMI', '#5B21B6'],
    (w.lastBilledAmount || 0) > 0 && ['Last billed', m(w.lastBilledAmount)],
    unpaid && w.dueDate && ['Due date', `${format(new Date(w.dueDate), 'd MMM')}${d !== null && d !== undefined ? ` · ${d > 0 ? `${d} days left` : d === 0 ? 'due today' : `${Math.abs(d)} days overdue`}` : ''}`, dueColor],
    (w.unbilledAmount || 0) > 0 && ['Unbilled (current)', m(w.roundedStatementBalance ?? w.currentStatementBalance)],
    w.nextBillingDate && ['Next billing', format(new Date(w.nextBillingDate), 'd MMM')],
    ['Statement day', w.billingDate ? `${ordinal(Number(w.billingDate))} · due ${w.dueDateDuration || 20} days later` : 'Not set', null, { onClick: onStatement, label: `Change the statement day of ${w.name}`, icon: P.calendar }],
  ].filter(Boolean);

  return (
    <>
      <div style={{ padding: 16, borderRadius: 26, background: '#F1F7F5', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="sp-fillx" role="img" aria-label={`Limit use: ${legend.map(([k, v]) => `${k} ${limit ? Math.round((v / limit) * 100) : 0} percent`).join(', ')}`} style={{ display: 'flex', gap: 2, height: 14 }}>
          {legend.map(([k, v, c], i) => v > 0 && <span key={k} style={{ width: i === 3 ? undefined : pct(v), flex: i === 3 ? 1 : 'none', background: c, borderRadius: 4 }} />)}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '8px 14px', fontSize: 12, color: '#37524E' }}>
          {legend.map(([k, v, c]) => <span key={k} style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}><span style={{ width: 8, height: 8, borderRadius: 3, background: c, flex: 'none' }} />{k}<strong style={{ marginLeft: 'auto', color: '#0A1F1C' }}>{moneyShort(v, currency)}</strong></span>)}
        </div>
      </div>
      <div className="sp-stagger" style={{ display: 'flex', flexDirection: 'column', padding: '0 8px' }}>
        {facts.map(([k, v, c, act]) => (act ? (
          <div key={k} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '7px 0', borderBottom: '1px solid #EDF3F1', fontSize: 13 }}>
            <span style={{ color: '#526663', display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>{k}{act.sub && <span style={{ fontSize: 11, color: '#7D928E' }}>{act.sub}</span>}</span>
            <strong style={{ fontWeight: 600, marginLeft: 'auto', textAlign: 'right' }}>{v}</strong>
            <button type="button" className="sp-chip" onClick={act.onClick} aria-label={act.label} style={{ height: 34, padding: '0 12px', flex: 'none' }}><Ico d={act.icon || 'M12 19V5M6 11l6-6 6 6'} size={12} stroke={2.6} />Change</button>
          </div>
        ) : (
          <div key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '11px 0', borderBottom: '1px solid #EDF3F1', fontSize: 13 }}>
            <span style={{ color: '#526663' }}>{k}</span><strong style={{ fontWeight: 600, textAlign: 'right', color: c || '#0A1F1C' }}>{v}</strong>
          </div>
        )))}
      </div>
      {unpaid && (
        <div style={{ padding: 18, borderRadius: 28, background: 'radial-gradient(120% 120% at 100% 0%,#2FC9AE 0%,#0B5D52 40%,#052A25 100%)', color: '#FFFFFF', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10 }}><span style={{ fontSize: 13, color: '#C6EEE4' }}>Unpaid billed amount</span><strong style={{ fontFamily: 'var(--sp-display)', fontSize: 28 }}>{m(w.unpaidBillAmount)}</strong></div>
          {(w.unbilledAmount || 0) > 0 && <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#C6EEE4' }}><span>Plus unbilled new spending</span><span>{m(w.unbilledAmount)}</span></div>}
          <button type="button" onClick={() => navigate(`/add?type=bill&card=${encodeURIComponent(w.id)}`)} style={{ marginTop: 4, height: 52, borderRadius: 999, background: '#FFFFFF', color: '#0A1F1C', fontSize: 14, fontWeight: 600 }}>Pay bill · {m(w.unpaidBillAmount)} due</button>
          <button type="button" onClick={onRecord} style={{ minHeight: 44, borderRadius: 999, color: '#C6EEE4', fontSize: 12, fontWeight: 600, textDecoration: 'underline', textUnderlineOffset: 3 }}>Record a payment without moving money</button>
        </div>
      )}
    </>
  );
}

function RenameSheet({ wallet, onClose, onSaved }) {
  const { updateWallet } = useApp();
  const [name, setName] = useState(wallet.name || '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async (e) => {
    e.preventDefault();
    const next = name.trim();
    if (!next) { setError('Enter a name.'); return; }
    setBusy(true);
    try { await updateWallet(wallet.id, { name: next }); onSaved(next); }
    catch (err) { console.error('Spentro: rename failed', err); setError("Couldn't rename the wallet. Check your connection and try again."); setBusy(false); }
  };
  return (
    <Sheet title="Rename wallet" sub={wallet.name} onClose={onClose}>
      <form onSubmit={save} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <label className="sp-field">Name<input className="sp-input" type="text" autoFocus value={name} onChange={(e) => { setName(e.target.value); setError(''); }} maxLength={40} /></label>
        {error && <Note tone="error">{error}</Note>}
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="sp-btn sp-btn-ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="sp-btn sp-btn-dark" disabled={busy} style={{ flex: 1 }}>{busy ? 'Saving…' : 'Save name'}</button>
        </div>
      </form>
    </Sheet>
  );
}

// New wallet form. The payload is built exactly as in MultiWallet.handleSubmit.
function NewWallet({ onCancel, onCreated }) {
  const { addWallet } = useApp();
  const [f, setF] = useState(EMPTY);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (patch) => { setF((p) => ({ ...p, ...patch })); setError(''); };
  const credit = f.type === 'credit';

  const billDay = parseInt(f.billingDate, 10);
  const showBill = useMemo(() => {
    if (!credit || !f.billingDate || !(billDay >= 1 && billDay <= 31)) return false;
    return isBetweenBillingAndDue(billDay, null, parseInt(f.dueDateDuration, 10) || 20);
  }, [credit, f.billingDate, billDay, f.dueDateDuration]);

  const submit = async (e) => {
    e.preventDefault();
    if (!f.name.trim()) { setError('Give the wallet a name.'); return; }
    if (credit && (!f.creditLimit || !f.billingDate)) { setError('Credit cards need both a credit limit and a billing day.'); return; }
    if (credit && !(billDay >= 1 && billDay <= 31)) { setError('The billing day must be between 1 and 31.'); return; }
    const dueDays = parseInt(f.dueDateDuration, 10);
    if (credit && !(dueDays >= 1 && dueDays <= 60)) { setError('Days until due must be between 1 and 60.'); return; }
    if (showBill && f.lastBillPaid === '') { setError('Say whether the last bill has been paid.'); return; }
    if (showBill && f.lastBillPaid === 'no' && !f.lastBillAmount) { setError('Enter the last billed amount.'); return; }

    const parsedBalance = f.type === 'cash'
      ? (Number.isFinite(parseFloat(f.balance)) ? parseFloat(f.balance) : 0)
      : (Number.isFinite(parseFloat(f.existingDebt)) ? parseFloat(f.existingDebt) : 0);
    const parsedLimit = parseFloat(f.creditLimit);
    const parsedBillingDate = parseInt(f.billingDate, 10);
    const parsedDueDateDuration = parseInt(f.dueDateDuration, 10) || 20;
    let lastBillingDate = null;
    let lastBilledAmount = 0;
    let finalBalance = parsedBalance;
    if (credit && parsedBillingDate >= 1 && parsedBillingDate <= 31) {
      const cycleDates = getBillingCycleDates(parsedBillingDate, null, parsedDueDateDuration);
      if (cycleDates) {
        lastBillingDate = cycleDates.lastBillingDate.toISOString();
        if (showBill && f.lastBillPaid === 'no') {
          lastBilledAmount = Number.isFinite(parseFloat(f.lastBillAmount)) ? parseFloat(f.lastBillAmount) : 0;
          if (lastBilledAmount > 0) {
            if (finalBalance > 0) { if (finalBalance < lastBilledAmount) finalBalance = lastBilledAmount; }
            else finalBalance = lastBilledAmount;
          }
        }
      }
    }
    setBusy(true);
    try {
      await addWallet({
        name: f.name.trim(),
        color: f.color,
        icon: f.icon,
        type: f.type,
        balance: finalBalance,
        creditLimit: credit && Number.isFinite(parsedLimit) ? parsedLimit : 0,
        billingDate: credit && parsedBillingDate >= 1 && parsedBillingDate <= 31 ? parsedBillingDate : null,
        dueDateDuration: credit ? parsedDueDateDuration : null,
        lastBillingDate,
        lastBilledAmount,
        payments: [],
      });
      onCreated(f.name.trim());
    } catch (err) {
      console.error('Spentro: create wallet failed', err);
      setError("Couldn't create the wallet. Check your connection and try again.");
      setBusy(false);
    }
  };

  const fieldStyle = { background: '#F7FAF9' };
  const pick = (on) => ({ width: 44, height: 44, borderRadius: 14, border: `1.5px solid ${on ? '#0F766E' : '#E3EEEB'}`, background: on ? '#E2F5F0' : '#FFFFFF', fontSize: 20, display: 'flex', alignItems: 'center', justifyContent: 'center' });

  return (
    <form className="sp-rise" aria-label="New wallet" onSubmit={submit} style={{ margin: '14px 16px 0', padding: 20, borderRadius: 32, background: '#FFFFFF', border: '1px solid #DCE8E5', boxShadow: '0 26px 40px -30px rgba(5,46,41,.55)', display: 'flex', flexDirection: 'column', gap: 14 }}>
      <label className="sp-field">Wallet name<input className="sp-input" type="text" autoFocus value={f.name} onChange={(e) => set({ name: e.target.value })} placeholder="Personal, Business, Savings" maxLength={40} style={fieldStyle} /></label>
      <div className="sp-field">
        Colour
        <div role="group" aria-label="Colour" style={{ display: 'flex', justifyContent: 'space-between' }}>
          {COLORS.map(([hex, name]) => <button key={hex} type="button" onClick={() => set({ color: hex })} aria-label={name} aria-pressed={f.color === hex} style={{ width: 44, height: 44, borderRadius: 999, border: '4px solid #FFFFFF', boxShadow: `0 0 0 2px ${f.color === hex ? '#0B3F38' : 'transparent'}`, background: hex }} />)}
        </div>
      </div>
      <div className="sp-field">
        Icon
        <div role="group" aria-label="Icon" style={{ display: 'flex', justifyContent: 'space-between' }}>
          {ICONS.map(([icon, name]) => <button key={icon} type="button" onClick={() => set({ icon })} aria-label={name} aria-pressed={f.icon === icon} style={pick(f.icon === icon)}>{icon}</button>)}
        </div>
      </div>
      <div role="group" aria-label="Wallet type" style={{ display: 'flex', padding: 4, borderRadius: 999, background: '#EEF5F3' }}>
        {[['cash', 'Cash or debit'], ['credit', 'Credit card']].map(([id, text]) => (
          <button key={id} type="button" aria-pressed={f.type === id} onClick={() => set({ type: id })} style={{ flex: 1, height: 44, borderRadius: 999, background: f.type === id ? '#0B3F38' : 'transparent', color: f.type === id ? '#FFFFFF' : '#37524E', fontSize: 13, fontWeight: 600 }}>{text}</button>
        ))}
      </div>
      {!credit ? (
        <label className="sp-field">Starting balance (optional)<input className="sp-input" type="text" inputMode="decimal" value={f.balance} onChange={(e) => set({ balance: decimal(e.target.value, true) })} placeholder="1500" style={fieldStyle} /><span className="sp-help">Pre-load the wallet with money it already holds.</span></label>
      ) : (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '12px 8px' }}>
            <label className="sp-field" style={{ gridColumn: 'span 2' }}>Credit limit<input className="sp-input" type="text" inputMode="decimal" value={f.creditLimit} onChange={(e) => set({ creditLimit: decimal(e.target.value) })} placeholder="150000" style={fieldStyle} /></label>
            <label className="sp-field">Billing day (1–31)<input className="sp-input" type="text" inputMode="numeric" value={f.billingDate} onChange={(e) => set({ billingDate: whole(e.target.value) })} placeholder="15" style={fieldStyle} /></label>
            <label className="sp-field">Days until due<input className="sp-input" type="text" inputMode="numeric" value={f.dueDateDuration} onChange={(e) => set({ dueDateDuration: whole(e.target.value) })} placeholder="20" style={fieldStyle} /></label>
            <label className="sp-field" style={{ gridColumn: 'span 2' }}>Limit already used (optional)<input className="sp-input" type="text" inputMode="decimal" value={f.existingDebt} onChange={(e) => set({ existingDebt: decimal(e.target.value) })} placeholder="500" style={fieldStyle} /><span className="sp-help">What you owe on the card today. If the last bill is unpaid, include it here.</span></label>
          </div>
          {showBill && (
            <div className="sp-pop" style={{ padding: 14, borderRadius: 20, background: '#FDF3DC', display: 'flex', flexDirection: 'column', gap: 10 }}>
              <strong style={{ fontSize: 13, color: '#6B3E00' }}>You're between this card's billing day and due date</strong>
              <span style={{ fontSize: 12, lineHeight: 1.5, color: '#6B3E00' }}>Has the last bill been paid? An unpaid amount is counted in the limit already used.</span>
              <div style={{ display: 'flex', gap: 8 }}>
                {[['yes', 'Yes, paid', '#0F766E'], ['no', 'No, not paid', '#C2410C']].map(([id, text, ring]) => (
                  <button key={id} type="button" aria-pressed={f.lastBillPaid === id} onClick={() => set(id === 'yes' ? { lastBillPaid: 'yes', lastBillAmount: '' } : { lastBillPaid: 'no' })} style={{ flex: 1, height: 44, borderRadius: 999, border: `1.5px solid ${f.lastBillPaid === id ? ring : '#E6C98A'}`, background: '#FFFFFF', color: '#0A1F1C', fontSize: 13, fontWeight: 600 }}>{text}</button>
                ))}
              </div>
              {f.lastBillPaid === 'no' && <label className="sp-field" style={{ color: '#6B3E00' }}>Last billed amount<input className="sp-input" type="text" inputMode="decimal" value={f.lastBillAmount} onChange={(e) => set({ lastBillAmount: decimal(e.target.value) })} placeholder="500.00" style={{ background: '#FFFFFF', borderColor: '#E6C98A' }} /></label>}
            </div>
          )}
        </>
      )}
      {error && <Note tone="error">{error}</Note>}
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="button" className="sp-btn sp-btn-ghost" onClick={onCancel}>Cancel</button>
        <button type="submit" className="sp-btn sp-btn-dark" disabled={busy} style={{ flex: 1 }}>{busy ? 'Creating…' : 'Create wallet'}</button>
      </div>
    </form>
  );
}
