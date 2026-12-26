import React, { useEffect, useMemo, useRef, useState } from 'react';
import { format, subDays } from 'date-fns';
import { useApp } from '../../hooks/useAppContext';
import { back, navigate } from '../router';
import { Ico, SwipeConfirm, SuccessMark } from '../ui/kit';
import { P } from '../ui/icons';
import { catLook, walletArt } from '../lib/look';
import { money, walletsWithSummary, unpaidCycles, sameId, shortDate } from '../lib/finance';
import { FREQS, freqOf, repeatOf, repeatFromEntry } from '../lib/plan';
import { entryIndex, suggestNames, suggestTags, saveText } from '../lib/tags';
import { useTags } from '../lib/useTags';
import TagPicker from '../ui/TagPicker';

// Add an expense, income, transfer or card bill payment. Every save goes
// through the same context functions, with the same fields, as the classic
// AddTransaction screen, so entries stay identical whichever layout made them.

const TYPES = [
  { id: 'expense', label: 'Expense' },
  { id: 'income', label: 'Income' },
  { id: 'transfer', label: 'Transfer' },
  { id: 'bill', label: 'Bill' },
];

const COPY = {
  expense: { title: 'Add expense', from: 'Pay with', chips: 'Expense category', cta: 'Add expense', verb: 'added' },
  income: { title: 'Add income', from: 'Received into', chips: 'Income category', cta: 'Add income', verb: 'received' },
  transfer: { title: 'Move money between wallets', from: 'From', to: 'To', cta: 'Move money', verb: 'moved' },
  bill: { title: 'Pay a card bill', from: 'Card', to: 'Pay from', chips: 'Billing cycle', cta: 'Record payment', verb: 'paid' },
};

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'del'];

const todayKey = () => format(new Date(), 'yyyy-MM-dd');
const yesterdayKey = () => format(subDays(new Date(), 1), 'yyyy-MM-dd');

// Same conversion as the classic screen: the picked day is stored as an ISO timestamp.
const isoFromDay = (day) => {
  const d = new Date(day);
  return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
};

const cents = (n) => String(parseFloat((Number(n) || 0).toFixed(2)));

// ?type=expense|income|transfer|bill, and for bills optionally &card=, &amount= and &cycle=.
function readParams() {
  try {
    const q = new URLSearchParams(window.location.search);
    const t = q.get('type');
    return { type: TYPES.some((x) => x.id === t) ? t : 'expense', card: q.get('card'), amount: q.get('amount'), cycle: q.get('cycle') };
  } catch {
    return { type: 'expense' };
  }
}

export default function Add() {
  const {
    categories = [], currency, wallets = [], transactions = [], emiLoans = [],
    selectedWallet, setSelectedWallet, addTransaction, walletTransfer, updateWallet,
    recurringTransactions = [], addRecurringTransaction, updateRecurringTransaction,
  } = useApp();

  const ws = useMemo(() => walletsWithSummary(wallets, transactions, emiLoans), [wallets, transactions, emiLoans]);
  const byId = (id) => ws.find((w) => sameId(w.id, id));
  const billCards = ws.filter((w) => w.type === 'credit' && (w.unpaidBillAmount || 0) > 0);
  const payers = ws.filter((w) => w.type !== 'credit');
  const catsFor = (type) => categories.filter((c) => (c.type || 'expense') === type);
  const m = (v) => money(v, currency);
  const symbol = money(0, currency).replace(/[\d.,\s]/g, '');

  // The starting values for each entry type, matching the classic type buttons.
  const setup = (type, prev = {}, opts = {}) => {
    const base = { type, cycle: null, pick: null };
    if (type === 'bill') {
      const card = (opts.card && billCards.find((w) => sameId(w.id, opts.card))) || billCards[0];
      const unpaid = card ? parseFloat((card.unpaidBillAmount || 0).toFixed(2)) : 0;
      const asked = card && opts.amount && parseFloat(opts.amount) > 0 && (!opts.card || sameId(card.id, opts.card)) ? cents(opts.amount) : null;
      return { ...base, cycle: asked && opts.cycle ? opts.cycle : null, from: card ? card.id : '', to: payers[0] ? payers[0].id : '', category: 'Bill Payment', amount: asked || (unpaid > 0 ? String(unpaid) : '0') };
    }
    const keep = prev.type && prev.type !== 'bill';
    const start = (keep && byId(prev.from)) || byId(selectedWallet) || ws[0];
    const from = start ? start.id : '';
    const amount = keep && prev.amount ? prev.amount : '0';
    if (type === 'transfer') {
      const other = ws.find((w) => !sameId(w.id, from));
      return { ...base, from, to: other ? other.id : '', category: (categories.find((c) => c.name === 'Transfer') || {}).name || 'Transfer', amount };
    }
    const cats = catsFor(type);
    const category = keep && prev.type === type && prev.category ? prev.category : cats.length ? cats[0].name : '';
    return { ...base, from, to: '', category, amount };
  };

  const params = useRef(null);
  if (!params.current) params.current = readParams();
  const [s, setS] = useState(() => setup(params.current.type, {}, params.current));
  const [day, setDay] = useState(todayKey);
  // Tags as a list, saved as the one comma-separated tag field.
  const [tags, setTags] = useState([]);
  const [note, setNote] = useState('');
  // Marks a bill or income as repeating (a recurring item the forecast counts).
  const [repeat, setRepeat] = useState('none');
  const [fee, setFee] = useState('');
  const [sheet, setSheet] = useState(null);
  const [ticks, setTicks] = useState(0);
  const [swaps, setSwaps] = useState(0);
  const [saved, setSaved] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [overAsk, setOverAsk] = useState(false);
  const busyRef = useRef(false);
  const holdRef = useRef({ timer: null, fired: false });

  // Wallets can arrive after the screen opens; fill the pickers once they do.
  useEffect(() => {
    if (!s.from && (s.type === 'bill' ? billCards.length : ws.length)) setS((p) => setup(p.type, p, p.type === params.current.type ? params.current : {}));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ws.length, billCards.length]);

  const type = s.type;
  const copy = COPY[type];
  const from = byId(s.from);
  const to = byId(s.to);
  const num = parseFloat(s.amount) || 0;
  const bump = () => setTicks((t) => t + 1);

  const pickType = (t) => {
    if (t === type) return;
    setS((p) => setup(t, p));
    setError('');
    bump();
    navigate(`/add?type=${t}`, { replace: true });
  };

  const pickFrom = (id) => {
    const w = byId(id);
    if (!w) return;
    if (setSelectedWallet) setSelectedWallet(w.id);
    if (type === 'bill') {
      const unpaid = parseFloat((w.unpaidBillAmount || 0).toFixed(2));
      setS((p) => ({ ...p, from: w.id, cycle: null, pick: null, amount: unpaid > 0 ? String(unpaid) : '0' }));
      bump();
      return;
    }
    setS((p) => ({ ...p, from: w.id, to: type === 'transfer' && sameId(w.id, p.to) ? p.from : p.to }));
  };

  const pickTo = (id) => {
    const w = byId(id);
    if (!w) return;
    setS((p) => ({ ...p, to: w.id, from: type === 'transfer' && sameId(w.id, p.from) ? p.to : p.from }));
  };

  const swap = () => {
    setS((p) => ({ ...p, from: p.to, to: p.from }));
    setSwaps((n) => n + 1);
  };

  const press = (k) => {
    setS((p) => {
      let v = p.amount;
      if (k === 'del') v = v.slice(0, -1) || '0';
      else if (k === '.') v = v.includes('.') ? v : `${v}.`;
      else if (v === '0') v = k;
      else if (!(v.includes('.') && v.split('.')[1].length >= 2) && v.replace('.', '').length < 9) v += k;
      return v === p.amount ? p : { ...p, amount: v, pick: null };
    });
    bump();
  };

  // Hold the delete key to clear the whole amount.
  const holdStart = () => {
    holdRef.current.fired = false;
    clearTimeout(holdRef.current.timer);
    holdRef.current.timer = setTimeout(() => {
      holdRef.current.fired = true;
      setS((p) => ({ ...p, amount: '0', pick: null }));
      bump();
    }, 480);
  };
  const holdEnd = () => clearTimeout(holdRef.current.timer);

  // Typing on a keyboard works too.
  useEffect(() => {
    const onKey = (e) => {
      if (saved || overAsk) return;
      if (sheet) { if (e.key === 'Escape') setSheet(null); return; }
      const el = e.target;
      if (el && /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (/^[0-9]$/.test(e.key)) press(e.key);
      else if (e.key === '.' || e.key === ',') press('.');
      else if (e.key === 'Backspace') press('del');
      else if (e.key === 'Escape') back('/');
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sheet, saved, overAsk]);

  // Card bill details, computed exactly as the classic screen does.
  const rawCard = type === 'bill' && from ? wallets.find((w) => sameId(w.id, from.id)) : null;
  const cycles = useMemo(() => (rawCard ? unpaidCycles(rawCard, transactions, emiLoans) : []), [rawCard, transactions, emiLoans]);
  const totalOwed = from ? (from.unpaidBillAmount || 0) + (from.unbilledAmount || 0) : 0;
  const sourceBalance = to ? (to.type === 'credit' ? (to.creditLimit || 0) - (to.creditUsed || 0) : to.calculatedBalance || 0) : 0;
  const available = (w) => (w ? (w.type === 'credit' ? w.availableCredit || 0 : w.calculatedBalance || 0) : 0);

  // Chips under the amount: categories, or billing cycles when paying a bill.
  let chips = [];
  if (type === 'expense' || type === 'income') {
    chips = catsFor(type).map((c) => {
      const look = catLook(c.name, categories);
      return { key: c.name, label: c.name, look, on: s.category === c.name, pick: () => setS((p) => ({ ...p, category: c.name })) };
    });
  } else if (type === 'bill' && cycles.length) {
    const oldest = cycles[cycles.length - 1];
    const full = cycles.reduce((sum, c) => sum + c.remainingBalance, 0);
    const look = { d: P.calendar, ink: '#8A4F00', tint: '#FDF0D5' };
    chips = [
      { key: 'full', label: `Full bill · ${m(full)}`, look, on: s.pick === 'full', pick: () => { setS((p) => ({ ...p, amount: cents(full), cycle: oldest.billingDate.toISOString(), pick: 'full' })); bump(); } },
      ...cycles.map((c, i) => ({ key: `c${i}`, label: `${c.monthLabel} · ${m(c.remainingBalance)}`, look, on: s.pick === `c${i}`, pick: () => { setS((p) => ({ ...p, amount: cents(c.remainingBalance), cycle: c.billingDate.toISOString(), pick: `c${i}` })); bump(); } })),
    ];
  }

  // The line under the amount, and anything that stops the save.
  let hint = '';
  let tone = 'muted';
  let block = '';
  if (type === 'expense') {
    if (!from) block = 'Add a wallet first';
    else {
      hint = `${from.type === 'credit' ? 'Available credit' : 'Balance'} ${m(available(from))}`;
      if (num > available(from)) { hint = `More than ${from.name} has available`; tone = 'warn'; }
    }
  } else if (type === 'income') {
    if (!from) block = 'Add a wallet first';
    else hint = from.type === 'credit' ? `Adds to ${from.name}` : `Adds to ${from.name} · balance ${m(from.calculatedBalance || 0)}`;
  } else if (type === 'transfer') {
    if (!from) block = 'Add a wallet first';
    else if (!to) block = 'Add a second wallet to move money';
    else {
      hint = `${from.name} has ${m(available(from))}`;
      if (num > available(from)) { hint = `More than ${from.name} holds`; tone = 'warn'; }
    }
  } else if (type === 'bill') {
    if (!from) block = 'No card bills to pay';
    else if (!to) block = 'Add a cash or debit wallet to pay from';
    else {
      hint = `Unpaid bill ${m(from.unpaidBillAmount || 0)}${from.dueDate ? ` · due ${shortDate(from.dueDate)}` : ''}`;
      if (num > sourceBalance) { hint = `${to.name} has only ${m(sourceBalance)}`; tone = 'block'; block = `Not enough in ${to.name}`; }
      else if (num > totalOwed) { hint = `More than you owe (${m(totalOwed)})`; tone = 'warn'; }
    }
  }
  if (block && tone !== 'block' && !hint) hint = block;
  const ready = num > 0 && !block && !busy;

  const dayLabel = day === todayKey() ? 'Today' : day === yesterdayKey() ? 'Yesterday' : format(new Date(`${day}T00:00`), 'd MMM');

  // What was typed before: past descriptions that fit what is being typed
  // (picking one fills in its category, tags and, if none is typed yet, its
  // amount) and tags that fit the description.
  const { book } = useTags();
  const typedKind = type === 'expense' || type === 'income';
  const index = useMemo(() => (typedKind ? entryIndex(transactions, book) : []), [typedKind, transactions, book]);
  const names = useMemo(() => (sheet === 'note' && typedKind && note.trim() ? suggestNames({ text: note, type, index }) : []), [sheet, typedKind, note, type, index]);
  const tagIdeas = useMemo(() => ((sheet === 'note' || sheet === 'tag') && typedKind ? suggestTags({ text: note, category: s.category, type, index, book, have: tags }) : []), [sheet, typedKind, note, s.category, type, index, book, tags]);
  const pickName = (n) => {
    setNote(n.description);
    const cat = catsFor(type).some((c) => c.name === n.category) ? n.category : null;
    setS((p) => ({ ...p, ...(cat ? { category: cat } : {}), ...(!(parseFloat(p.amount) > 0) && n.amount > 0 ? { amount: cents(n.amount) } : {}) }));
    if (n.tags.length) setTags((prev) => { const out = [...prev]; n.tags.forEach((t) => { if (!out.some((x) => book.canon(x).toLowerCase() === book.canon(t).toLowerCase())) out.push(t); }); return out; });
    if (!(parseFloat(s.amount) > 0) && n.amount > 0) bump();
    setSheet(null);
  };

  const details = [{ key: 'date', label: dayLabel, icon: P.calendar, filled: true }];
  details.push({ key: 'note', label: note || 'Note', icon: P.pencil, filled: !!note });
  if (type === 'expense' || type === 'income') details.push({ key: 'tag', label: tags.length ? `#${tags[0]}${tags.length > 1 ? ` +${tags.length - 1}` : ''}` : 'Tag', icon: P.tag, filled: tags.length > 0 });
  if (type === 'transfer') details.push({ key: 'fee', label: fee ? `Fee ${symbol}${fee}` : 'Fee', icon: P.tax, filled: !!fee });
  if (type === 'expense' || type === 'income') details.push({ key: 'repeat', label: repeat === 'none' ? 'Repeat' : freqOf(repeat).short, icon: P.repeat, filled: repeat !== 'none' });

  const [whole, part] = s.amount.split('.');
  const shown = Number(whole || 0).toLocaleString('en-US') + (part !== undefined ? `.${part}` : '');
  const amountSize = shown.length > 12 ? 42 : shown.length > 9 ? 50 : 60;

  const save = async (force = false) => {
    if (busyRef.current || !ready) return;
    if (type === 'bill' && !force && num > totalOwed) { setOverAsk(true); return; }
    setOverAsk(false);
    busyRef.current = true;
    setBusy(true);
    setError('');
    const amount = parseFloat(s.amount);
    const date = isoFromDay(day);
    try {
      if (type === 'bill') {
        const card = wallets.find((w) => sameId(w.id, from.id));
        const source = wallets.find((w) => sameId(w.id, to.id));
        let billingCycleDate = s.cycle;
        if (!billingCycleDate && cycles.length) billingCycleDate = cycles[cycles.length - 1].billingDate.toISOString();
        const payment = {
          id: Date.now().toString(),
          amount,
          date,
          billingCycleDate,
          description: note || `Bill Payment from ${source.name}`,
          sourceWalletId: source.id,
          actualPaymentDate: day || new Date().toISOString().split('T')[0],
        };
        await updateWallet(card.id, { payments: [...(card.payments || []), payment] });
        await addTransaction({ type: 'income', category: 'Bill Payment', amount, walletId: card.id, date, description: `Payment from ${source.name}`, tag: 'bill-payment', paymentId: payment.id });
        await addTransaction({ type: 'expense', category: 'Bill Payment', amount, walletId: source.id, date, description: `Credit Card Bill Payment - ${card.name}`, tag: 'bill-payment', paymentId: payment.id });
        setSaved({ title: `${symbol}${shown} ${copy.verb}`, sub: `${card.name} from ${source.name} · ${dayLabel}` });
      } else if (type === 'transfer') {
        await walletTransfer({
          sourceWalletId: from.id,
          destinationWalletId: to.id,
          amount,
          interest: parseFloat(fee) || 0,
          description: note || 'Wallet Transfer',
          date,
          category: s.category,
        });
        setSaved({ title: `${symbol}${shown} ${copy.verb}`, sub: `${from.name} to ${to.name} · ${dayLabel}` });
      } else {
        await addTransaction({ type, category: s.category, tag: saveText(tags, book), amount, description: note, walletId: String(from.id), date });
        let repeatNote = '';
        if (repeat !== 'none') {
          // Saved after the entry; an item with the same name is updated, not doubled.
          const item = repeatFromEntry({ type, description: note, category: s.category, amount, date: day, frequency: repeat, walletId: from.id });
          const same = repeatOf({ type, description: item.description }, recurringTransactions);
          try {
            if (same) await updateRecurringTransaction(same.id, { frequency: item.frequency, amount: item.amount, category: item.category, nextDue: item.nextDue, ...(same.everyDays != null ? { everyDays: null, gapRule: null } : {}) });
            else await addRecurringTransaction(item);
            repeatNote = `repeats ${freqOf(repeat).every}`;
          } catch (err) {
            console.error('Spentro: repeat save failed', err);
            repeatNote = "couldn't mark it as repeating";
          }
        }
        setSaved({ title: `${symbol}${shown} ${copy.verb}`, sub: [s.category, from.name, dayLabel, repeatNote].filter(Boolean).join(' · ') });
      }
    } catch (err) {
      console.error('Spentro: save failed', err);
      setError("Couldn't save that. Check your connection and try again.");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const again = () => {
    setSaved(null);
    setTags([]);
    setNote('');
    setFee('');
    setRepeat('none');
    setS((p) => (p.type === 'bill' ? setup('bill') : { ...p, amount: '0', cycle: null, pick: null }));
    bump();
  };

  const fromOptions = type === 'bill' ? billCards : ws;
  const toOptions = type === 'bill' ? payers : ws.filter((w) => !sameId(w.id, s.from));
  const optionLabel = (w, role) => {
    if (type === 'bill' && role === 'from') return `${w.name} · ${m(w.unpaidBillAmount || 0)} owed`;
    if (w.type === 'credit') return `${w.name} · ${m(w.availableCredit || 0)} available`;
    return `${w.name} · ${m(w.calculatedBalance || 0)}`;
  };

  const hintColor = tone === 'block' ? '#9F3412' : tone === 'warn' ? '#8A4F00' : '#526663';

  return (
    <div className="sp-add">
      <div className="sp-add-col">
        <h1 className="sp-sr">{copy.title}</h1>

        <header style={{ padding: '16px 16px 14px', display: 'flex', alignItems: 'center', gap: 8 }}>
          <button type="button" onClick={() => back('/')} aria-label="Close" style={{ flex: 'none', width: 52, height: 52, borderRadius: 999, background: 'rgba(255,255,255,.12)', border: '1px solid rgba(255,255,255,.2)', color: '#FFFFFF', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Ico d={P.close} size={18} stroke={2.4} />
          </button>
          <div role="group" aria-label="Entry type" style={{ position: 'relative', flex: 1, minWidth: 0, display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', padding: 3, borderRadius: 999, background: 'rgba(255,255,255,.12)', border: '1px solid rgba(255,255,255,.2)' }}>
            <span aria-hidden="true" style={{ position: 'absolute', left: 3, top: 3, width: 'calc((100% - 6px) / 4)', height: 44, borderRadius: 999, background: '#FFFFFF', boxShadow: '0 8px 16px -8px rgba(0,0,0,.5)', transform: `translateX(${TYPES.findIndex((t) => t.id === type) * 100}%)`, transition: 'transform .42s var(--sp-spring)' }} />
            {TYPES.map((t) => (
              <button key={t.id} type="button" onClick={() => pickType(t.id)} aria-pressed={type === t.id} style={{ position: 'relative', height: 44, borderRadius: 999, color: type === t.id ? '#0A1F1C' : '#D2F3EB', fontSize: 12.5, fontWeight: 600 }}>{t.label}</button>
            ))}
          </div>
        </header>

        <main className="sp-sheet" style={{ position: 'relative', flex: 1, borderRadius: '36px 36px 0 0', background: '#FFFFFF', padding: '10px 16px calc(18px + env(safe-area-inset-bottom, 0px))', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="sp-grab" />

          {(type === 'expense' || type === 'income') && (
            from ? (
              <label style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 12, height: 60, padding: '0 14px 0 12px', borderRadius: 20, background: '#F3F8F7', border: '1px solid #E3EEEB' }}>
                <span style={{ flex: 'none', width: 42, height: 28, borderRadius: 7, background: walletArt(from), boxShadow: 'inset 0 1px 0 rgba(255,255,255,.55), 0 4px 8px -4px rgba(5,46,41,.5)' }} />
                <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}>
                  <span style={{ fontSize: 11, color: '#526663' }}>{copy.from}</span>
                  <strong style={{ fontSize: 14, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{from.name}</strong>
                </span>
                <span style={{ flex: 'none', fontSize: 12, fontWeight: 500, color: '#37524E' }}>{from.type === 'credit' ? `${m(from.availableCredit || 0)} left` : m(from.calculatedBalance || 0)}</span>
                <Ico d={P.down} size={16} stroke={2.4} color="#526663" />
                <select aria-label={copy.from} value={String(s.from)} onChange={(e) => pickFrom(e.target.value)} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0, cursor: 'pointer' }}>
                  {fromOptions.map((w) => <option key={w.id} value={String(w.id)}>{optionLabel(w, 'from')}</option>)}
                </select>
              </label>
            ) : <NoWallet text="You don't have a wallet yet." />
          )}

          {(type === 'transfer' || type === 'bill') && (
            from || to ? (
              <div style={{ position: 'relative', display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
                <WalletCell label={copy.from} wallet={from} empty={type === 'bill' ? 'No bill due' : 'Choose'} value={s.from} options={fromOptions} optionLabel={(w) => optionLabel(w, 'from')} onPick={pickFrom} />
                <WalletCell label={copy.to} wallet={to} empty={type === 'bill' ? 'No cash wallet' : 'Choose'} value={s.to} options={toOptions} optionLabel={(w) => optionLabel(w, 'to')} onPick={pickTo} pad />
                {type === 'transfer' && from && to && (
                  <button type="button" onClick={swap} aria-label="Swap wallets" style={{ position: 'absolute', left: '50%', top: 8, marginLeft: -22, width: 44, height: 44, borderRadius: 999, border: '4px solid #FFFFFF', background: '#0B3F38', color: '#8CF3DA', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 8px 16px -8px rgba(5,46,41,.7)' }}>
                    <Ico d={P.transfer} size={18} stroke={2.4} style={{ transform: `rotate(${swaps * 180}deg)`, transition: 'transform .5s var(--sp-spring)' }} />
                  </button>
                )}
                {type === 'bill' && (
                  <span aria-hidden="true" style={{ position: 'absolute', left: '50%', top: 8, marginLeft: -22, width: 44, height: 44, borderRadius: 999, border: '4px solid #FFFFFF', background: '#0B3F38', color: '#8CF3DA', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Ico d={P.back} size={18} stroke={2.4} />
                  </span>
                )}
              </div>
            ) : <NoWallet text={type === 'bill' ? 'No card has an unpaid bill right now.' : "You don't have a wallet yet."} />
          )}

          <div style={{ flex: 1, minHeight: 96, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '6px 0 2px' }}>
            <div className={ticks ? (ticks % 2 ? 'sp-tick-a' : 'sp-tick-b') : ''} aria-live="polite" aria-label={`Amount ${symbol}${shown}`} style={{ maxWidth: '100%', whiteSpace: 'nowrap', fontFamily: 'var(--sp-display)', fontSize: amountSize, lineHeight: 1, fontWeight: 700, letterSpacing: '-0.045em', color: num > 0 ? '#0A1F1C' : '#A9BBB7', transition: 'color .3s ease, font-size .3s var(--sp-out)' }}>
              <span style={{ fontSize: Math.round(amountSize * 0.62), fontWeight: 500, color: '#6F8581', marginRight: 6, verticalAlign: Math.round(amountSize * 0.13) }}>{symbol}</span>{shown}
            </div>
            <div style={{ minHeight: 18, fontSize: 12, fontWeight: tone === 'muted' ? 500 : 600, color: hintColor, textAlign: 'center', transition: 'color .3s ease' }}>{hint}</div>
          </div>

          {chips.length > 0 && (
            <div role="group" aria-label={copy.chips} className="sp-hscroll" style={{ gap: 8, margin: '0 -16px', padding: '2px 16px' }}>
              {chips.map((c) => (
                <button key={c.key} type="button" onClick={c.pick} aria-pressed={c.on} style={{ flex: 'none', height: 48, padding: '0 16px 0 6px', borderRadius: 999, border: `1px solid ${c.on ? '#0B3F38' : '#E3EEEB'}`, background: c.on ? '#0B3F38' : '#F3F8F7', color: c.on ? '#FFFFFF' : '#0A1F1C', display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap' }}>
                  <span style={{ width: 36, height: 36, borderRadius: 999, background: c.on ? 'rgba(255,255,255,.14)' : c.look.tint, color: c.on ? '#8CF3DA' : c.look.ink, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18, lineHeight: 1, transition: 'background-color .3s ease, color .3s ease' }}>
                    {c.look.emoji || <Ico d={c.look.d} size={18} />}
                  </span>
                  {c.label}
                </button>
              ))}
            </div>
          )}
          {(type === 'expense' || type === 'income') && chips.length === 0 && (
            <p style={{ margin: 0, padding: '12px 14px', borderRadius: 16, background: '#FFF7E6', color: '#6B4A12', fontSize: 12, lineHeight: 1.5 }}>
              No {type} categories yet. You can add them in <a href="/settings" onClick={(e) => { e.preventDefault(); navigate('/settings'); }}>Settings</a>.
            </p>
          )}

          <div style={{ display: 'flex', gap: 8 }}>
            {details.map((d) => (
              <button key={d.key} type="button" onClick={() => setSheet(d.key)} style={{ flex: 1, minWidth: 0, height: 44, padding: '0 10px', borderRadius: 14, border: `1px solid ${d.filled ? '#BFE6DC' : '#DCE8E5'}`, background: d.filled ? '#E2F5F0' : '#FFFFFF', color: d.filled ? '#0B4F46' : '#37524E', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, fontSize: 12, fontWeight: 600 }}>
                <Ico d={d.icon} size={16} stroke={2.2} />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{d.label}</span>
              </button>
            ))}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
            {KEYS.map((k) => (
              k === 'del' ? (
                <button
                  key={k}
                  type="button"
                  className="sp-key"
                  aria-label="Delete last digit. Hold to clear."
                  onPointerDown={holdStart}
                  onPointerUp={holdEnd}
                  onPointerLeave={holdEnd}
                  onPointerCancel={holdEnd}
                  onContextMenu={(e) => e.preventDefault()}
                  onClick={() => { if (holdRef.current.fired) { holdRef.current.fired = false; return; } press('del'); }}
                >
                  <Ico d="M9 6h11v12H9l-6-6zM12.5 9.5l5 5M17.5 9.5l-5 5" size={22} stroke={2} />
                </button>
              ) : (
                <button key={k} type="button" className="sp-key" aria-label={k === '.' ? 'Decimal point' : k} onClick={() => press(k)}>{k}</button>
              )
            ))}
          </div>

          {error && <div className="sp-pop" role="alert" style={{ padding: '12px 14px', borderRadius: 16, background: '#FDEDE7', color: '#9F3412', fontSize: 13, fontWeight: 600 }}>{error}</div>}

          <SwipeConfirm
            label={busy ? 'Saving…' : copy.cta}
            disabled={!ready}
            disabledLabel={busy ? 'Saving…' : block || 'Enter an amount'}
            onConfirm={() => save()}
          />
          <p style={{ margin: '-6px 0 0', textAlign: 'center', fontSize: 12, color: '#526663' }}>Swipe the arrow, or tap it, to confirm</p>
        </main>
      </div>

      {sheet && (
        <DetailSheet
          kind={sheet}
          onClose={() => setSheet(null)}
          day={day} setDay={setDay}
          tags={tags} setTags={setTags} tagIdeas={tagIdeas} book={book} names={names} onPickName={pickName} m={m} look={(name) => catLook(name, categories)}
          fee={fee} setFee={setFee} feeFrom={from ? from.name : 'the source wallet'}
          note={note} setNote={setNote}
          repeat={repeat} setRepeat={setRepeat} kindLabel={type === 'income' ? 'income' : 'spending'}
        />
      )}

      {overAsk && (
        <>
          <button type="button" className="sp-fade" aria-label="Go back" onClick={() => setOverAsk(false)} style={{ position: 'fixed', inset: 0, zIndex: 64, background: 'rgba(4,31,27,.4)' }} />
          <div className="sp-sheet" role="alertdialog" aria-label="Pay more than you owe?" style={sheetBox}>
            <strong style={{ fontFamily: 'var(--sp-display)', fontSize: 20, fontWeight: 600 }}>Pay more than you owe?</strong>
            <span style={{ fontSize: 13, lineHeight: 1.5, color: '#526663' }}>
              This payment is {m(num)}. {from ? from.name : 'This card'} has {m(totalOwed)} owed, including new spends not billed yet.
            </span>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="sp-btn sp-btn-ghost" onClick={() => setOverAsk(false)} style={{ flex: 1 }}>Change amount</button>
              <button type="button" className="sp-btn sp-btn-dark" onClick={() => save(true)} style={{ flex: 1 }}>Record anyway</button>
            </div>
          </div>
        </>
      )}

      {saved && (
        <div className="sp-fade" role="status" style={{ position: 'fixed', inset: 0, zIndex: 70, background: 'rgba(255,255,255,.97)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24, textAlign: 'center' }}>
          <SuccessMark size={104} />
          <div className="sp-rise sp-d2" style={{ marginTop: 10, fontFamily: 'var(--sp-display)', fontSize: 32, fontWeight: 600, letterSpacing: '-0.03em', overflowWrap: 'anywhere' }}>{saved.title}</div>
          <div className="sp-rise sp-d3" style={{ fontSize: 14, color: '#526663' }}>{saved.sub}</div>
          <div className="sp-rise sp-d4" style={{ marginTop: 18, display: 'flex', gap: 8, width: '100%', maxWidth: 330 }}>
            <button type="button" className="sp-btn sp-btn-ghost" onClick={again} style={{ flex: 1, height: 54 }}>Add another</button>
            <button type="button" className="sp-btn sp-btn-dark" onClick={() => back('/')} style={{ flex: 1, height: 54 }}>Done</button>
          </div>
        </div>
      )}
    </div>
  );
}

// Centred with auto margins, not a transform, because the slide-up animation owns transform.
const sheetBox = { position: 'fixed', left: 0, right: 0, bottom: 'calc(8px + env(safe-area-inset-bottom, 0px))', zIndex: 65, width: 'calc(100% - 16px)', maxWidth: 464, margin: '0 auto', padding: 20, borderRadius: 30, background: '#FFFFFF', boxShadow: '0 -20px 40px -20px rgba(5,46,41,.5)', display: 'flex', flexDirection: 'column', gap: 14 };

function WalletCell({ label, wallet, empty, value, options, optionLabel, onPick, pad }) {
  return (
    <label style={{ position: 'relative', minWidth: 0, display: 'flex', alignItems: 'center', gap: 10, height: 60, padding: pad ? '0 12px 0 26px' : '0 26px 0 12px', borderRadius: 20, background: '#F3F8F7', border: '1px solid #E3EEEB' }}>
      <span style={{ flex: 'none', width: 30, height: 20, borderRadius: 5, background: wallet ? walletArt(wallet) : '#DCE8E5', boxShadow: 'inset 0 1px 0 rgba(255,255,255,.55)' }} />
      <span style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}>
        <span style={{ fontSize: 11, color: '#526663' }}>{label}</span>
        <strong style={{ fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', color: wallet ? '#0A1F1C' : '#7D928E' }}>{wallet ? wallet.name : empty}</strong>
      </span>
      {options.length > 0 && (
        <select aria-label={label} value={String(value)} onChange={(e) => onPick(e.target.value)} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0, cursor: 'pointer' }}>
          {!wallet && <option value="">{empty}</option>}
          {options.map((w) => <option key={w.id} value={String(w.id)}>{optionLabel(w)}</option>)}
        </select>
      )}
    </label>
  );
}

function NoWallet({ text }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 60, padding: '10px 10px 10px 16px', borderRadius: 20, background: '#F3F8F7', border: '1px dashed #9FC9BF' }}>
      <span style={{ flex: 1, fontSize: 13, color: '#37524E' }}>{text}</span>
      <button type="button" className="sp-btn sp-btn-sm sp-btn-dark" onClick={() => navigate('/wallets')}>Open wallets</button>
    </div>
  );
}

// How much of the screen the on-screen keyboard covers (iPhone keeps fixed
// sheets behind it), so a sheet can sit above it.
function useKeyboardInset() {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return undefined;
    const on = () => setInset(Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)));
    on();
    vv.addEventListener('resize', on);
    vv.addEventListener('scroll', on);
    return () => { vv.removeEventListener('resize', on); vv.removeEventListener('scroll', on); };
  }, []);
  return inset;
}

function DetailSheet({ kind, onClose, day, setDay, tags, setTags, tagIdeas, book, names = [], onPickName, m, look, fee, setFee, feeFrom, note, setNote, repeat, setRepeat, kindLabel }) {
  const inputRef = useRef(null);
  const inset = useKeyboardInset();
  useEffect(() => { if (kind !== 'date' && inputRef.current) inputRef.current.focus(); }, [kind]);
  const onEnter = (e) => { if (e.key === 'Enter') { e.preventDefault(); onClose(); } };
  const chip = (label, on, pick) => (
    <button key={label} type="button" onClick={pick} style={{ height: 44, padding: '0 16px', borderRadius: 999, border: `1px solid ${on ? '#0F766E' : '#DCE8E5'}`, background: on ? '#E2F5F0' : '#FFFFFF', color: '#0A1F1C', fontSize: 13, fontWeight: 600 }}>{label}</button>
  );
  const title = { date: 'Date', tag: 'Tags', fee: 'Interest or fee', note: 'Description', repeat: 'Repeats' }[kind];
  const inputStyle = { height: 54, padding: '0 16px', borderRadius: 16, border: '1px solid #CFE0DC', background: '#F7FAF9', fontSize: 15, outline: 'none' };

  return (
    <>
      <button type="button" className="sp-fade" aria-label="Close" onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 64, background: 'rgba(4,31,27,.34)' }} />
      <div className="sp-sheet" role="dialog" aria-label={title} style={{ ...sheetBox, ...(inset > 0 ? { bottom: inset + 8 } : {}), maxHeight: `calc(100dvh - ${inset + 24}px)`, overflowY: 'auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={{ margin: 0, fontFamily: 'var(--sp-display)', fontSize: 20, fontWeight: 600 }}>{title}</h2>
          <button type="button" onClick={onClose} className="sp-btn sp-btn-sm sp-btn-dark">Done</button>
        </div>
        {kind === 'date' && (
          <>
            <input type="date" aria-label="Date" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} className="sp-input" style={inputStyle} />
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {chip('Today', day === todayKey(), () => setDay(todayKey()))}
              {chip('Yesterday', day === yesterdayKey(), () => setDay(yesterdayKey()))}
            </div>
          </>
        )}
        {kind === 'tag' && (
          <>
            <TagPicker tags={tags} onChange={setTags} book={book} suggested={tagIdeas} autoFocus label="Tag" onEnter={onClose} />
            <p style={{ margin: '-4px 0 0', fontSize: 12, color: '#526663' }}>Pick tags you already use, so each one is spelt one way. Tags help you find, filter and group entries.</p>
          </>
        )}
        {kind === 'fee' && (
          <>
            <input ref={inputRef} type="text" inputMode="decimal" aria-label="Interest or fee" value={fee} onChange={(e) => setFee(e.target.value.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1'))} onKeyDown={onEnter} placeholder="0.00" className="sp-input" style={inputStyle} />
            <p style={{ margin: '-6px 0 0', fontSize: 12, color: '#526663' }}>Taken from {feeFrom} along with the transfer.</p>
          </>
        )}
        {kind === 'repeat' && (
          <>
            <div role="group" aria-label="Repeats" style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {[{ id: 'none', label: "Doesn't repeat" }, ...FREQS].map((x) => chip(x.label, repeat === x.id, () => setRepeat(x.id)))}
            </div>
            <p style={{ margin: '-4px 0 0', fontSize: 12, color: '#526663' }}>{repeat === 'none' ? `Mark ${kindLabel} that comes back, like rent or salary, so the forecast can count it.` : `Saved to Recurring as ${kindLabel} ${freqOf(repeat).every}.`}</p>
          </>
        )}
        {kind === 'note' && (
          <>
            <input ref={inputRef} type="text" aria-label="Description" value={note} onChange={(e) => setNote(e.target.value)} onKeyDown={onEnter} placeholder="What was this for? Type a few letters" className="sp-input" style={inputStyle} autoComplete="off" />
            {names.length > 0 && (
              <div role="list" aria-label="From your entries" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span style={{ fontSize: 11.5, fontWeight: 600, color: '#37524E' }}>From your entries · tap to fill in</span>
                {names.map((n) => {
                  const lk = look(n.category);
                  return (
                    <button key={n.description} type="button" role="listitem" onClick={() => onPickName(n)} aria-label={`Use ${n.description}, ${n.category}${n.tags.length ? `, tags ${n.tags.join(', ')}` : ''}, last ${m(n.amount)}`}
                      className="sp-pop" style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 56, padding: '8px 12px 8px 8px', borderRadius: 16, border: '1px solid #E3EEEB', background: '#FFFFFF', textAlign: 'left', color: '#0A1F1C' }}>
                      <span className="sp-ic" style={{ width: 38, height: 38, fontSize: 17, background: lk.tint, color: lk.ink }}>{lk.emoji || <Ico d={lk.d} size={17} />}</span>
                      <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                        <strong style={{ fontSize: 14, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{n.description}</strong>
                        <span style={{ fontSize: 11.5, color: '#526663', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{n.category}{n.tags.length ? ` · ${n.tags.map((t) => `#${t}`).join(' ')}` : ''}{n.count > 1 ? ` · ${n.count}×` : ''}</span>
                      </span>
                      <span className="sp-money" style={{ flex: 'none', fontSize: 13, fontWeight: 600, color: '#37524E' }}>{m(n.amount)}</span>
                    </button>
                  );
                })}
              </div>
            )}
            {setTags && (tags.length > 0 || tagIdeas.length > 0) && (
              <div role="group" aria-label="Tags for this entry" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span style={{ fontSize: 11.5, fontWeight: 600, color: '#37524E' }}>Tags</span>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {tags.map((t) => (
                    <button key={`on-${t}`} type="button" onClick={() => setTags(tags.filter((x) => x !== t))} aria-label={`Remove #${t}`} style={{ height: 36, padding: '0 8px 0 12px', borderRadius: 999, background: '#0B3F38', color: '#FFFFFF', display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 600 }}>
                      #{t}<Ico d={P.close} size={11} stroke={2.8} />
                    </button>
                  ))}
                  {tagIdeas.map((t) => (
                    <button key={`idea-${t.name}`} type="button" onClick={() => setTags([...tags, t.name])} aria-label={`Add #${t.name}`} style={{ height: 36, padding: '0 12px', borderRadius: 999, border: '1px solid #BFE6DC', background: '#E2F5F0', color: '#0A1F1C', display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 13, fontWeight: 600 }}>
                      <Ico d={P.plus} size={12} stroke={2.6} color="#0F766E" />#{t.name}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </>
  );
}
