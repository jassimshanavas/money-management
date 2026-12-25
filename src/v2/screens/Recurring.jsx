import React, { useEffect, useMemo, useRef, useState } from 'react';
import { format, addDays, addMonths, startOfDay, isSameDay } from 'date-fns';
import { useApp } from '../../hooks/useAppContext';
import { detectRecurringTransactions } from '../../utils/intelligence';
import { BackLink, Ico, Note, Seg, Toast } from '../ui/kit';
import { P } from '../ui/icons';
import { catLook } from '../lib/look';
import { money, moneyShort, daysUntil, storedDay, toDate } from '../lib/finance';
import { FREQS, PAY_RULES, freqOf, perMonth as perMonthOf, stepOn, kindOf, ruleOf, ruleLabel, nearestOnRule } from '../lib/plan';

// Bills, subscriptions and income that repeat. Saved items use the classic
// add/update/deleteRecurringTransaction calls; "Found in your history" items
// come from the classic detectRecurringTransactions and can be tracked.
// Income items carry type: 'income' (the classic screen ignores the field),
// and the forecast counts every item at its own frequency. A monthly item can
// land on the month's last working day, or on the working day before its date
// (dayRule and payDay, which the classic screen also ignores).
const dayKey = (d) => format(d, 'yyyy-MM-dd');
const isDayString = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const clean = (v) => v.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1').replace(/^(\d*\.\d{0,2}).*$/, '$1');
const BELL = 'M12 3a6 6 0 0 0-6 6v3.500l-1.700 3h15.400l-1.700-3V9a6 6 0 0 0-6-6zM9.600 18.500a2.500 2.500 0 0 0 4.800 0';
const REMINDER_TITLE = 'Upcoming Recurring Expense';
const INCOME_TITLE = 'Upcoming recurring income';
const ARROW_IN = 'M12 5v14M6 13l6 6 6-6';

export default function Recurring() {
  const {
    transactions = [], recurringTransactions = [], notifications = [], categories = [], currency, dataLoading,
    addRecurringTransaction, updateRecurringTransaction, deleteRecurringTransaction, addNotification,
  } = useApp();
  const m = (v) => money(v, currency);
  const ms = (v) => moneyShort(v, currency);
  const today = startOfDay(new Date());
  const expenseCats = categories.filter((c) => c && c.name && (c.type || 'expense') === 'expense');
  const incomeCats = categories.filter((c) => c && c.name && c.type === 'income');
  const catsFor = (type) => { const list = type === 'income' ? incomeCats : expenseCats; return list.length ? list : categories.filter((c) => c && c.name); };

  // Saved items, read whether nextDue was stored as a day or a timestamp.
  const tracked = useMemo(() => (recurringTransactions || []).filter(Boolean).map((r) => ({ ...r, due: storedDay(r.nextDue) })), [recurringTransactions]);

  // Payments that repeat at the same amount about a month apart. Moving money
  // between your own wallets is left out, and anything already tracked is not repeated.
  const detected = useMemo(() => {
    let found = [];
    try {
      found = detectRecurringTransactions(transactions.filter((t) => t && !t.isTransfer && typeof t.amount === 'number'));
    } catch (err) {
      console.error('Spentro: recurring detection failed', err);
    }
    const known = new Set(tracked.map((r) => String(r.description || '').trim().toLowerCase()));
    const start = startOfDay(new Date());
    return found
      .filter((d) => !known.has(String(d.description || '').trim().toLowerCase()))
      .map((d) => {
        let due = addMonths(startOfDay(d.lastTransaction), 1);
        while (due < start) due = addMonths(due, 1);
        return { id: `detected-${d.description}`, type: 'expense', description: d.description, category: d.category, amount: d.amount, frequency: 'monthly', due, reminder: false, detected: true, count: d.count };
      });
  }, [transactions, tracked]);

  const all = useMemo(() => [...tracked, ...detected].sort((a, b) => (a.due ? a.due.getTime() : Infinity) - (b.due ? b.due.getTime() : Infinity)), [tracked, detected]);
  const perMonth = all.filter((r) => kindOf(r) === 'expense').reduce((s, r) => s + (Number(r.amount) || 0) * perMonthOf(freqOf(r.frequency)), 0);
  const perMonthIn = all.filter((r) => kindOf(r) === 'income').reduce((s, r) => s + (Number(r.amount) || 0) * perMonthOf(freqOf(r.frequency)), 0);
  const week = [...Array(7)].map((_, i) => addDays(today, i));
  const soon = all.filter((r) => r.due && daysUntil(r.due) <= 6);
  const soonTotal = soon.filter((r) => kindOf(r) === 'expense').reduce((s, r) => s + (Number(r.amount) || 0), 0);

  // Reminders, as on the classic screen, but at most once per item per due date
  // (the classic screen added a new one on every visit).
  const reminded = useRef(new Set());
  useEffect(() => {
    if (dataLoading) return;
    const now = Date.now();
    tracked.forEach((r) => {
      if (!r.reminder || !r.due) return;
      const days = daysUntil(r.due);
      if (days < 0 || days > 3) return;
      const key = `${r.id}|${dayKey(r.due)}`;
      if (reminded.current.has(key)) return;
      reminded.current.add(key);
      const income = kindOf(r) === 'income';
      const title = income ? INCOME_TITLE : REMINDER_TITLE;
      const prefix = `${r.description} is ${income ? 'expected' : 'due'}`;
      const recent = (notifications || []).some((n) => n && n.title === title && String(n.message || '').startsWith(prefix) && ((toDate(n.createdAt) || new Date(0)).getTime() > now - 4 * 86400000));
      if (recent) return;
      Promise.resolve(addNotification({ type: 'info', title, message: days === 0 ? `${prefix} today` : `${prefix} in ${days} day${days !== 1 ? 's' : ''}` }))
        .catch((err) => console.error('Spentro: reminder failed', err));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tracked, dataLoading]);

  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);
  useEffect(() => () => clearTimeout(toastTimer.current), []);
  const say = (title, detail, undo) => {
    clearTimeout(toastTimer.current);
    setToast({ title, detail, undo, at: Date.now() });
    toastTimer.current = setTimeout(() => setToast(null), 6000);
  };
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(null);
  const [confirm, setConfirm] = useState(null);

  // New item form, with the classic fields and defaults.
  const blank = () => ({ type: 'expense', description: '', category: expenseCats[0]?.name || categories[0]?.name || 'Other', amount: '', frequency: 'monthly', dayRule: 'same', nextDue: '', reminder: true });
  const setType = (type) => setDraft((d) => (d.type === type ? d : { ...d, type, category: catsFor(type)[0]?.name || d.category, reminder: type !== 'income' }));
  // /recurring?add=income (or expense) opens the form ready for that kind.
  const [asked] = useState(() => { try { const v = new URLSearchParams(window.location.search).get('add'); return v === 'income' || v === 'expense' ? v : null; } catch { return null; } });
  const [form, setForm] = useState(!!asked);
  const [draft, setDraft] = useState(() => (asked ? { ...blank(), type: asked, category: catsFor(asked)[0]?.name || blank().category, reminder: asked !== 'income' } : blank()));
  const amountNum = parseFloat(draft.amount);
  const valid = draft.description.trim() !== '' && amountNum > 0;
  // The form's date moved to the day its rule gives (last working day, or the
  // working day before a weekend date).
  const draftRule = freqOf(draft.frequency).weeks ? 'same' : draft.dayRule || 'same';
  const draftBase = draft.nextDue ? storedDay(draft.nextDue) : null;
  const draftRuled = { frequency: draft.frequency, dayRule: draftRule, payDay: draftBase ? draftBase.getDate() : undefined };
  const draftNext = draftRule === 'same' ? null : nearestOnRule(draftBase || today, draftRuled, today);
  const pickRule = (id) => setDraft((d) => {
    if (id === 'last-working-day' && !d.nextDue) return { ...d, dayRule: id, nextDue: dayKey(nearestOnRule(today, { frequency: d.frequency, dayRule: id }, today)) };
    return { ...d, dayRule: id };
  });
  const create = async (e) => {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy('form'); setError('');
    try {
      const { dayRule, ...rest } = draft;
      const ruled = draftRule === 'same' ? {} : { dayRule: draftRule, ...(draftRule === 'working-day-before' && draftBase ? { payDay: draftBase.getDate() } : {}) };
      await addRecurringTransaction({
        ...rest,
        ...ruled,
        description: draft.description.trim(),
        amount: amountNum,
        nextDue: draftNext ? dayKey(draftNext) : draft.nextDue || new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
      });
      say('Recurring added', `${draft.description.trim()} · ${m(amountNum)} ${freqOf(draft.frequency).every}`);
      setDraft(blank()); setForm(false);
    } catch (err) {
      console.error('Spentro: add recurring failed', err);
      setError("Couldn't save it. Check your connection and try again.");
    } finally { setBusy(null); }
  };

  const track = async (r) => {
    setBusy(r.id); setError('');
    try {
      await addRecurringTransaction({ type: 'expense', description: r.description, category: r.category, amount: r.amount, frequency: 'monthly', nextDue: dayKey(r.due), reminder: true });
      say(`Tracking ${r.description}`, `Reminders before ${format(r.due, 'd MMM')}`);
    } catch (err) {
      console.error('Spentro: track recurring failed', err);
      setError("Couldn't save it. Check your connection and try again.");
    } finally { setBusy(null); }
  };

  // Paid: move the due date to the next one, in the format it was saved in.
  const markPaid = async (r) => {
    let next = stepOn(startOfDay(r.due), r, 1);
    while (next < today) next = stepOn(next, r, 1);
    const previous = r.nextDue;
    const value = isDayString(previous) ? dayKey(next) : next.toISOString();
    setBusy(r.id); setError('');
    try {
      await updateRecurringTransaction(r.id, { nextDue: value });
      say(`${r.description} marked ${kindOf(r) === 'income' ? 'received' : 'paid'}`, `Next ${kindOf(r) === 'income' ? 'expected' : 'due'} ${format(next, 'd MMM yyyy')}`, async () => {
        setToast(null);
        try { await updateRecurringTransaction(r.id, { nextDue: previous }); say('Undone', `${r.description} is due ${format(r.due, 'd MMM')} again`); } catch (err) { console.error('Spentro: undo failed', err); setError("Couldn't undo. Check your connection and try again."); }
      });
    } catch (err) {
      console.error('Spentro: mark paid failed', err);
      setError("Couldn't update it. Check your connection and try again.");
    } finally { setBusy(null); }
  };

  // The open "how often" popover (frequency and which day).
  const [freqFor, setFreqFor] = useState(null);

  // Which day a monthly item lands on: its date, the month's last working day,
  // or the working day before its date when that is a weekend.
  const changeRule = async (r, id) => {
    setFreqFor(null);
    if (id === ruleOf(r)) return;
    const base = r.due ? startOfDay(r.due) : today;
    let updates;
    let next = r.due;
    if (id === 'same') updates = { dayRule: null };
    else {
      const ruled = { frequency: r.frequency, dayRule: id, payDay: base.getDate() };
      next = nearestOnRule(base, ruled, today);
      updates = { dayRule: id, nextDue: isDayString(r.nextDue) || !r.nextDue ? dayKey(next) : next.toISOString(), ...(id === 'working-day-before' ? { payDay: base.getDate() } : {}) };
    }
    setBusy(r.id); setError('');
    try {
      await updateRecurringTransaction(r.id, updates);
      say(`${r.description} lands on ${id === 'same' ? 'the same date' : PAY_RULES.find((x) => x.id === id).label.toLowerCase()}`, next ? `Next ${kindOf(r) === 'income' ? 'expected' : 'due'} ${format(next, 'EEE d MMM yyyy')}` : undefined);
    } catch (err) {
      console.error('Spentro: change pay day failed', err);
      setError("Couldn't update it. Check your connection and try again.");
    } finally { setBusy(null); }
  };

  // How often an item repeats can change (a bill that moves to every 2 months).
  const changeFreq = async (r, id) => {
    setFreqFor(null);
    if (id === (r.frequency || 'monthly')) return;
    setBusy(r.id); setError('');
    try {
      await updateRecurringTransaction(r.id, { frequency: id });
      say(`${r.description} repeats ${freqOf(id).every}`, r.due ? `Next ${format(r.due, 'd MMM')}` : undefined);
    } catch (err) {
      console.error('Spentro: change frequency failed', err);
      setError("Couldn't update it. Check your connection and try again.");
    } finally { setBusy(null); }
  };

  const remove = async (r) => {
    setBusy(r.id); setError('');
    try {
      await deleteRecurringTransaction(r.id);
      setConfirm(null);
      say('Recurring removed', `${r.description} · your past entries stay`);
    } catch (err) {
      console.error('Spentro: delete recurring failed', err);
      setError("Couldn't remove it. Check your connection and try again.");
    } finally { setBusy(null); }
  };

  const dueText = (r) => {
    if (!r.due) return { text: 'No due date', bg: '#EEF4F2', fg: '#37524E' };
    const d = daysUntil(r.due);
    const when = format(r.due, 'd MMM');
    if (d < 0) return { text: `Overdue · ${when}`, bg: '#FDE4DD', fg: '#9F3412' };
    if (d === 0) return { text: `Due today`, bg: '#FDF0D5', fg: '#7A4700' };
    const label = `${r.detected || kindOf(r) === 'income' ? 'Expected' : 'Due'} ${when} · ${d} day${d === 1 ? '' : 's'}`;
    if (d <= 3) return { text: label, bg: '#FDF0D5', fg: '#7A4700' };
    return { text: label, bg: '#EEF4F2', fg: '#37524E' };
  };

  return (
    <>
      <div className="sp-topbar">
        <BackLink to="/menu" label="Back to all features" />
        <button type="button" className="sp-btn sp-btn-dark sp-btn-sm" onClick={() => { setForm(!form); setError(''); }} aria-expanded={form} style={{ height: 46 }}>
          {form ? 'Close' : <><Ico d={P.plus} size={16} stroke={2.4} />Add</>}
        </button>
      </div>
      <header className="sp-rise" style={{ padding: '10px 24px 0', fontFamily: 'var(--sp-display)', letterSpacing: '-0.025em' }}>
        <h1 style={{ margin: 0, fontSize: 34, fontWeight: 600 }}>Recurring</h1>
        <p style={{ margin: 0, fontSize: 20, color: '#6B807C' }}>{all.length ? `About ${ms(perMonth)} a month${perMonthIn > 0 ? ` · ${ms(perMonthIn)} in` : ''}` : 'Bills, subscriptions and income'}</p>
      </header>

      {form && (
        <form className="sp-card sp-rise" aria-label="New recurring" onSubmit={create} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <h2 className="sp-h2">New recurring</h2>
          <Seg label="Kind" value={draft.type} onChange={setType} options={[{ id: 'expense', label: 'Spending' }, { id: 'income', label: 'Income' }]} />
          <label className="sp-field">Name<input className="sp-input" type="text" autoFocus maxLength={60} placeholder={draft.type === 'income' ? 'Salary, rent received' : 'Netflix, rent, gym'} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} /></label>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
            <label className="sp-field">Amount<input className="sp-input" type="text" inputMode="decimal" placeholder="649" value={draft.amount} onChange={(e) => setDraft({ ...draft, amount: clean(e.target.value) })} /></label>
            <label className="sp-field">Category
              <select className="sp-input" value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value })}>
                {catsFor(draft.type).map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
              </select>
            </label>
          </div>
          <div className="sp-field">How often
            <div role="group" aria-label="How often" style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {FREQS.map((f) => <button key={f.id} type="button" className="sp-chip" aria-pressed={draft.frequency === f.id} onClick={() => setDraft({ ...draft, frequency: f.id })} style={{ height: 40 }}>{f.label}</button>)}
            </div>
          </div>
          {!freqOf(draft.frequency).weeks && (
            <div className="sp-field">Lands on
              <div role="group" aria-label="Lands on" style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {PAY_RULES.map((x) => <button key={x.id} type="button" className="sp-chip" aria-pressed={draftRule === x.id} onClick={() => pickRule(x.id)} style={{ height: 40 }}>{x.label}</button>)}
              </div>
              <span className="sp-help">{PAY_RULES.find((x) => x.id === draftRule).hint}{draftRule === 'last-working-day' ? ', as many salaries are paid' : ''}.</span>
            </div>
          )}
          <label className="sp-field">{draftRule === 'last-working-day' ? 'Month it is next expected' : draftRule === 'working-day-before' ? 'Its usual date' : draft.type === 'income' ? 'Next expected on' : 'Next due date'}<input className="sp-input" type="date" value={draft.nextDue} onChange={(e) => setDraft({ ...draft, nextDue: e.target.value })} style={{ paddingRight: 8 }} />
            <span className="sp-help">{draftNext ? <>Next on <strong>{format(draftNext, 'EEEE d MMM yyyy')}</strong>{draftBase && draftNext.getTime() !== startOfDay(draftBase).getTime() ? ', moved from the date picked' : ''}.</> : 'Leave empty for 30 days from today.'}</span>
          </label>
          <label style={{ minHeight: 48, display: 'flex', alignItems: 'center', gap: 12, fontSize: 14, fontWeight: 500, cursor: 'pointer' }}>
            <input type="checkbox" checked={draft.reminder} onChange={(e) => setDraft({ ...draft, reminder: e.target.checked })} style={{ width: 22, height: 22, accentColor: '#0F766E' }} />
            {draft.type === 'income' ? "Remind me in the 3 days before it's expected" : "Remind me in the 3 days before it's due"}
          </label>
          {error && <Note tone="error">{error}</Note>}
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="sp-btn sp-btn-ghost" onClick={() => { setForm(false); setError(''); }}>Cancel</button>
            <button type="submit" className="sp-btn sp-btn-dark" disabled={!valid || busy === 'form'} style={{ flex: 1 }}>{busy === 'form' ? 'Adding…' : 'Add recurring'}</button>
          </div>
        </form>
      )}
      {!form && error && <Note tone="error" style={{ margin: '14px 16px 0' }}>{error}</Note>}

      {all.length > 0 && (
        <section className="sp-card sp-rise sp-d1" aria-label="Next 7 days">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10 }}>
            <h2 className="sp-h2" style={{ margin: 0 }}>Next 7 days</h2>
            <span style={{ fontSize: 13, color: '#526663', whiteSpace: 'nowrap' }}>{soon.length ? `${ms(soonTotal)} due` : 'Nothing due'}</span>
          </div>
          <div role="list" style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 5, marginTop: 12 }}>
            {week.map((d) => {
              const hits = all.filter((r) => r.due && isSameDay(r.due, d));
              const on = hits.length > 0;
              return (
                <div role="listitem" key={dayKey(d)} aria-label={`${format(d, 'EEEE d MMMM')}${on ? `: ${hits.map((r) => r.description).join(', ')}` : ''}`} style={{ padding: '8px 0 6px', borderRadius: 16, background: on ? '#0B3F38' : '#F1F7F5', color: on ? '#FFFFFF' : '#0A1F1C', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, outline: isSameDay(d, today) ? '2px solid #14B8A6' : 'none', outlineOffset: -2 }}>
                  <span style={{ fontSize: 10, color: on ? '#C6EEE4' : '#526663' }}>{format(d, 'EEE')}</span>
                  <strong style={{ fontSize: 16, fontWeight: 600 }}>{format(d, 'd')}</strong>
                  <span aria-hidden="true" style={{ width: 5, height: 5, borderRadius: 999, background: on ? '#8CF3DA' : 'transparent' }} />
                </div>
              );
            })}
          </div>
          {soon.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 12 }}>
              {soon.map((r) => {
                const d = daysUntil(r.due);
                return (
                  <div key={r.id} style={{ minHeight: 48, padding: '0 14px 0 10px', borderRadius: 16, background: '#F6FAF9', display: 'flex', alignItems: 'center', gap: 10, fontSize: 13 }}>
                    <span className="sp-badge" style={{ background: d < 0 ? '#FDE4DD' : '#FDF0D5', color: d < 0 ? '#9F3412' : '#7A4700' }}>{d < 0 ? 'Overdue' : format(r.due, 'd MMM')}</span>
                    <span style={{ flex: 1, minWidth: 0, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.description}</span>
                    <strong style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>{ms(r.amount)}</strong>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {all.length > 0 && <div className="sp-label">All recurring · {all.length}</div>}
      {all.length === 0 && !form && (
        <div className="sp-card sp-empty sp-rise sp-d1">
          <span className="sp-ic" style={{ width: 64, height: 64, background: '#E2F5F0', color: '#0F766E' }}><Ico d={P.repeat} size={28} /></span>
          <strong style={{ fontSize: 17, fontWeight: 600 }}>No recurring payments yet</strong>
          <span style={{ fontSize: 13, color: '#526663', lineHeight: 1.5 }}>Add subscriptions and bills to see what's due and get reminders. Payments that repeat in your history show up here too.</span>
          <button type="button" className="sp-btn sp-btn-dark" onClick={() => setForm(true)} style={{ marginTop: 6 }}>Add recurring</button>
        </div>
      )}
      <section className="sp-stagger" style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '0 16px' }}>
        {all.map((r) => {
          const look = catLook(r.category, categories);
          const due = dueText(r);
          const d = r.due ? daysUntil(r.due) : null;
          const canPay = !r.detected && d !== null && d <= 7;
          const working = busy === r.id;
          const income = kindOf(r) === 'income';
          return (
            <article key={r.id} aria-label={r.description} style={{ position: 'relative', overflow: 'hidden', padding: 16, borderRadius: 26, background: '#FFFFFF', border: `1px solid ${d !== null && d < 0 && !r.detected ? '#F3C3B3' : '#DCE8E5'}`, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
                <span className="sp-ic" style={{ width: 42, height: 42, fontSize: 19, background: look.tint, color: look.ink }}>{look.emoji || <Ico d={look.d} size={19} />}</span>
                <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'baseline' }}>
                    <strong style={{ fontSize: 16, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.description}</strong>
                    <strong className="sp-money" style={{ fontSize: 16, fontWeight: 700, whiteSpace: 'nowrap', color: income ? '#0B7A5C' : '#0A1F1C' }}>{income ? '+' : ''}{ms(r.amount)}</strong>
                  </div>
                  <span style={{ fontSize: 12, color: '#526663' }}>{r.category}{r.detected ? ` · ${freqOf(r.frequency).every}` : ''}{r.detected && r.count ? ` · seen ${r.count} times` : ''}</span>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                    {!r.detected && (
                      <button type="button" className="sp-badge" aria-expanded={freqFor === r.id} aria-label={`Repeats ${freqOf(r.frequency).every}. Change how often`} onClick={() => setFreqFor(freqFor === r.id ? null : r.id)} style={{ background: '#0B3F38', color: '#FFFFFF', border: 0, cursor: 'pointer' }}>
                        <Ico d={P.repeat} size={11} stroke={2.6} />{freqOf(r.frequency).every}{ruleOf(r) !== 'same' ? ` · ${ruleLabel(r).toLowerCase()}` : ''}<Ico d={P.down} size={10} stroke={3} />
                      </button>
                    )}
                    {income && <span className="sp-badge" style={{ background: '#DDF3EC', color: '#075E46' }}><Ico d={ARROW_IN} size={11} stroke={2.8} />Income</span>}
                    <span className="sp-badge" style={{ background: due.bg, color: due.fg }}>{due.text}</span>
                    {r.reminder && <span className="sp-badge" style={{ background: '#E2F5F0', color: '#0B5A4F' }}><Ico d={BELL} size={11} stroke={2.6} />Reminder</span>}
                    {r.detected && <span className="sp-badge" style={{ background: '#EEEAFB', color: '#4B3A9E' }}>Found in your history</span>}
                  </div>
                </div>
                {!r.detected && (
                  <button type="button" onClick={() => setConfirm(r.id)} aria-label={`Remove ${r.description}`} style={{ flex: 'none', width: 44, height: 44, borderRadius: 999, background: '#F3F7F6', color: '#526663', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Ico d={P.close} size={16} stroke={2.4} />
                  </button>
                )}
              </div>
              {freqFor === r.id && (
                <div className="sp-rise" role="group" aria-label={`How often ${r.description} repeats`} style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginLeft: 54 }}>
                  {FREQS.map((f) => <button key={f.id} type="button" className="sp-chip" aria-pressed={(r.frequency || 'monthly') === f.id} disabled={working} onClick={() => changeFreq(r, f.id)} style={{ height: 38 }}>{f.label}</button>)}
                  {!freqOf(r.frequency).weeks && (
                    <div role="group" aria-label={`Which day ${r.description} lands on`} style={{ flex: '1 0 100%', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginTop: 4 }}>
                      <span style={{ flex: '1 0 100%', fontSize: 11, fontWeight: 600, color: '#526663' }}>Lands on</span>
                      {PAY_RULES.map((x) => <button key={x.id} type="button" className="sp-chip" aria-pressed={ruleOf(r) === x.id} disabled={working} onClick={() => changeRule(r, x.id)} style={{ height: 38 }}>{x.label}</button>)}
                    </div>
                  )}
                </div>
              )}
              {r.detected && (
                <button type="button" className="sp-btn sp-btn-soft sp-btn-sm" disabled={working} onClick={() => track(r)} style={{ alignSelf: 'flex-start', marginLeft: 54 }}>
                  <Ico d={BELL} size={14} stroke={2.4} />{working ? 'Saving…' : 'Track with reminders'}
                </button>
              )}
              {canPay && (
                <button type="button" className="sp-btn sp-btn-soft sp-btn-sm" disabled={working} onClick={() => markPaid(r)} aria-label={`Mark ${r.description} ${income ? 'received' : 'paid'}`} style={{ alignSelf: 'flex-start', marginLeft: 54 }}>
                  <Ico d={P.check} size={14} stroke={2.6} />{working ? 'Saving…' : `${income ? 'Mark received' : 'Mark paid'} · next ${format(stepOn(r.due, r, 1), 'd MMM')}`}
                </button>
              )}
              {confirm === r.id && (
                <div className="sp-pop" role="alertdialog" aria-label={`Remove ${r.description}?`} style={{ position: 'absolute', inset: 0, padding: 20, background: 'rgba(4,31,27,.95)', color: '#FFFFFF', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 12 }}>
                  <strong style={{ fontSize: 16 }}>Remove {r.description}?</strong>
                  <span style={{ fontSize: 13, color: '#C6EEE4' }}>Reminders stop. Your past entries stay.</span>
                  <span style={{ display: 'flex', gap: 8 }}>
                    <button type="button" className="sp-btn" autoFocus onClick={() => setConfirm(null)} style={{ flex: 1, background: '#FFFFFF', color: '#0A1F1C' }}>Keep</button>
                    <button type="button" className="sp-btn" disabled={working} onClick={() => remove(r)} style={{ flex: 1, background: '#C2410C', color: '#FFFFFF' }}>{working ? 'Removing…' : 'Remove'}</button>
                  </span>
                </div>
              )}
            </article>
          );
        })}
      </section>
      {all.length > 0 && (
        <p style={{ margin: '16px 28px 0', fontSize: 12, lineHeight: 1.5, color: '#526663', textAlign: 'center' }}>
          Payments found in your history repeat at the same amount about a month apart. Mark paid moves an item to its next due date; it doesn't add an entry. Everything here, income included, feeds the savings forecast.
        </p>
      )}
      <div className="sp-spacer" />
      {toast && <Toast key={toast.at} title={toast.title} detail={toast.detail} action={toast.undo ? 'Undo' : undefined} onAction={toast.undo} />}
    </>
  );
}
