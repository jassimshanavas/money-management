import React, { useEffect, useMemo, useRef, useState } from 'react';
import { format, addDays, startOfDay, isSameDay, parseISO, differenceInCalendarDays } from 'date-fns';
import { useApp } from '../../hooks/useAppContext';
import { BackLink, Ico, Note, Seg, Sheet, Toast } from '../ui/kit';
import { P } from '../ui/icons';
import { catLook } from '../lib/look';
import { money, moneyShort, daysUntil, storedDay, toDate, sameId } from '../lib/finance';
import {
  FREQS, PAY_RULES, freqOf, freqFor, daysFreq, daysOf, nearestFreqId, perMonth as perMonthOf, stepOn, kindOf, ruleOf, ruleLabel, nearestOnRule,
  suggestRepeats, statusOf, endOf, timesLeft, nthOn, resumeFrom, entriesOf, gapStats, settleDue, priceSteps, repeatMonths, usualAmount,
} from '../lib/plan';
import { tagKeysOf } from '../lib/tags';
import { useTags } from '../lib/useTags';
import { RepeatChart, SERIES, NEUTRAL } from '../ui/charts';
import { useNotRepeats } from '../lib/notRepeats';

// Bills, subscriptions and income that repeat, saved with the classic
// add/update/deleteRecurringTransaction calls.
//
// Spentro also looks through the entries for things that seem to repeat
// (suggestRepeats). Those are only suggestions, kept apart and not counted:
// the person sets one up (how often, which day, how long) or says it isn't a
// repeat, and it isn't suggested again (settings.notRepeats).
//
// A saved repeat can be paused (paused, pausedOn), given an end (endsOn, the
// last day it can land on) or ended early (stoppedOn), and started again.
// Paused and ended repeats are left out of reminders, the forecast and pay
// plans. Income items carry type: 'income', and a monthly item can land on
// the month's last working day, or the working day before its date (dayRule,
// payDay). Mark paid saves the next date and the day it was marked
// (lastPaid); an entry recorded for a date also counts as paying it, without
// saving anything. An item can also come every so many days (everyDays), or about
// every so many days learnt from its entries (gapRule: 'average'), with the
// nearest standard frequency kept in frequency. Each saved item can show its
// entries on a chart by date. The classic screen ignores all of these fields.
const dayKey = (d) => format(d, 'yyyy-MM-dd');
const isDayString = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const clean = (v) => v.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1').replace(/^(\d*\.\d{0,2}).*$/, '$1');
// A date saved in the format the item already uses (a day, or a timestamp).
const keepAs = (d, like) => (isDayString(like) || !like ? dayKey(d) : d.toISOString());
const cap = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);
const nameOfKey = (k) => { const n = String(k).split('|').slice(1).join('|'); return n ? n.charAt(0).toUpperCase() + n.slice(1) : String(k); };
const BELL = 'M12 3a6 6 0 0 0-6 6v3.500l-1.700 3h15.400l-1.700-3V9a6 6 0 0 0-6-6zM9.600 18.500a2.500 2.500 0 0 0 4.800 0';
const PAUSE = 'M9 5.500v13M15 5.500v13';
const PLAY = 'M8 5.500v13l10-6.500z';
const STOP = 'M7 7h10v10H7z';
const CHART = 'M5 20V11M10 20V6M15 20v-8M20 20V9';
const REMINDER_TITLE = 'Upcoming Recurring Expense';
const INCOME_TITLE = 'Upcoming recurring income';
const FOUND = '#7C5CDB';
const HOW_LONG = [
  { id: 'open', label: 'No end', hint: 'Repeats until you pause or end it' },
  { id: 'times', label: 'Set times', hint: 'Ends after this many' },
  { id: 'until', label: 'End date', hint: 'Nothing after this day' },
];

export default function Recurring() {
  const {
    transactions = [], recurringTransactions = [], notifications = [], categories = [], wallets = [], currency, dataLoading,
    addRecurringTransaction, updateRecurringTransaction, deleteRecurringTransaction, addNotification,
  } = useApp();
  const notRepeats = useNotRepeats();
  const { book } = useTags();
  const m = (v) => money(v, currency);
  const ms = (v) => moneyShort(v, currency);
  const today = startOfDay(new Date());
  const expenseCats = categories.filter((c) => c && c.name && (c.type || 'expense') === 'expense');
  const incomeCats = categories.filter((c) => c && c.name && c.type === 'income');
  const catsFor = (type) => { const list = type === 'income' ? incomeCats : expenseCats; return list.length ? list : categories.filter((c) => c && c.name); };

  // Saved items, read whether nextDue was stored as a day or a timestamp.
  const saved = useMemo(() => (recurringTransactions || []).filter(Boolean), [recurringTransactions]);
  // The entries recorded for each saved item, oldest first.
  const history = useMemo(() => {
    const out = {};
    const opts = { tagsOf: (t) => tagKeysOf(t, book) };
    saved.forEach((r) => { try { out[r.id] = entriesOf(r, transactions, saved, opts); } catch (err) { console.error('Spentro: repeat history failed', err); out[r.id] = []; } });
    return out;
  }, [saved, transactions, book]);
  // Each one's next date, moved on past the dates an entry already paid
  // (recorded without Mark paid), so a paid bill isn't shown as overdue.
  const tracked = useMemo(() => saved.map((r) => {
    let s = { due: storedDay(r.nextDue), paid: [] };
    try { s = settleDue(r, history[r.id] || [], new Date()); } catch (err) { console.error('Spentro: settling a repeat failed', err); }
    const due = s.due ? startOfDay(s.due) : null;
    return { ...r, due, paid: s.paid, status: statusOf(due && s.paid.length ? { ...r, nextDue: dayKey(due) } : r) };
  }), [saved, history]);
  const [histFor, setHistFor] = useState(null);
  const byDue = (a, b) => (a.due ? a.due.getTime() : Infinity) - (b.due ? b.due.getTime() : Infinity);
  const active = tracked.filter((r) => r.status === 'active').sort(byDue);
  const paused = tracked.filter((r) => r.status === 'paused').sort(byDue);
  const ended = tracked.filter((r) => r.status === 'ended').sort((a, b) => (endOf(b) || 0) - (endOf(a) || 0));

  // What looks like it repeats in the entries, apart from what's saved and
  // what the person said isn't a repeat.
  const found = useMemo(() => {
    try {
      return suggestRepeats({ transactions, recurring: recurringTransactions, dismissed: notRepeats.list, now: new Date(), limit: 12 });
    } catch (err) {
      console.error('Spentro: finding repeats failed', err);
      return [];
    }
  }, [transactions, recurringTransactions, notRepeats.list]);
  const [showHidden, setShowHidden] = useState(false);
  const [showEnded, setShowEnded] = useState(false);
  // The one repeat whose actions are open, and the due rings filling in.
  const [openId, setOpenId] = useState(null);
  const [ringOn, setRingOn] = useState(false);
  useEffect(() => { const t = setTimeout(() => setRingOn(true), 90); return () => clearTimeout(t); }, []);

  const perMonth = active.filter((r) => kindOf(r) === 'expense').reduce((s, r) => s + (Number(r.amount) || 0) * perMonthOf(freqFor(r)), 0);
  const perMonthIn = active.filter((r) => kindOf(r) === 'income').reduce((s, r) => s + (Number(r.amount) || 0) * perMonthOf(freqFor(r)), 0);
  // Month by month: what was paid in each and what is still to come in it,
  // so a refill every few weeks shows at its price in the months it lands.
  // The page shows spending or income, switched at the top; spending first
  // unless there is only income.
  const [kindPick, setKindPick] = useState(null);
  const kindOfFound = (x) => (x.kind === 'income' ? 'income' : 'expense');
  const kindShown = kindPick || (tracked.some((r) => kindOf(r) === 'expense') || found.some((x) => kindOfFound(x) === 'expense') || !(tracked.some((r) => kindOf(r) === 'income') || found.some((x) => kindOfFound(x) === 'income')) ? 'expense' : 'income');
  const ofView = (r) => kindOf(r) === kindShown;
  const countOf = (k) => ({ repeats: tracked.filter((r) => kindOf(r) === k && r.status !== 'ended').length, found: found.filter((x) => kindOfFound(x) === k).length });
  const months = useMemo(() => {
    try { return repeatMonths({ repeats: tracked, history, kind: kindShown, now: new Date() }); } catch (err) { console.error('Spentro: month totals failed', err); return []; }
  }, [tracked, history, kindShown]);
  const [monthKey, setMonthKey] = useState(() => format(new Date(), 'yyyy-MM'));
  const month = months.find((x) => x.key === monthKey) || months.find((x) => x.current) || null;
  const stripRef = useRef(null);
  useEffect(() => {
    // Start with this month in view, the months before it to its left.
    const strip = stripRef.current;
    const el = strip && strip.querySelector('[data-current="true"]');
    if (el) strip.scrollLeft = Math.max(0, el.offsetLeft - strip.clientWidth + el.offsetWidth * 3.5);
  }, [months.length]);
  const week = [...Array(7)].map((_, i) => addDays(today, i));
  const soon = active.filter((r) => ofView(r) && r.due && daysUntil(r.due) >= 0 && daysUntil(r.due) <= 6);
  const soonTotal = soon.reduce((s, r) => s + (Number(r.amount) || 0), 0);

  // Reminders, as on the classic screen, but at most once per item per due date
  // (the classic screen added a new one on every visit), and none for paused
  // or ended items.
  const reminded = useRef(new Set());
  useEffect(() => {
    if (dataLoading) return;
    const now = Date.now();
    tracked.forEach((r) => {
      if (r.status !== 'active' || !r.reminder || !r.due) return;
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

  // ---- The set-up sheet: a new repeat, one found in the entries, or a saved one.
  const [sheet, setSheet] = useState(null);
  const setDraft = (fn) => setSheet((s) => (s ? { ...s, draft: typeof fn === 'function' ? fn(s.draft) : fn } : s));
  const blank = (type = 'expense') => ({ type, description: '', category: catsFor(type)[0]?.name || categories[0]?.name || 'Other', amount: '', walletId: '', frequency: 'monthly', everyDays: '28', dayRule: 'same', nextDue: '', howLong: 'open', endsOn: '', times: '12', reminder: type !== 'income', varies: false });
  const openNew = (type) => { setError(''); setSheet({ mode: 'new', draft: blank(type) }); };
  const hasWallet = (id) => id != null && id !== '' && (wallets || []).some((w) => w && sameId(w.id, id));
  const openFound = (s) => {
    setError('');
    setSheet({
      mode: 'suggest', key: s.key, sourceId: s.sourceId, found: s,
      draft: { type: s.kind === 'income' ? 'income' : 'expense', description: s.description, category: s.category || catsFor(s.kind)[0]?.name || 'Other', amount: String(s.amount), walletId: hasWallet(s.walletId) ? String(s.walletId) : '', frequency: s.f.id, everyDays: String(s.f.days || 28), dayRule: s.dayRule || 'same', nextDue: dayKey(s.next), howLong: 'open', endsOn: '', times: '12', reminder: s.kind !== 'income', varies: !!s.changes },
    });
  };
  const openEdit = (r, choice) => {
    setError('');
    setFreqOpen(null);
    const learnt = gapStats((history[r.id] || []).map((x) => x.date));
    setSheet({
      mode: 'edit', id: r.id, item: r,
      draft: { type: kindOf(r), description: r.description || '', category: r.category || catsFor(kindOf(r))[0]?.name || 'Other', amount: r.amount != null ? String(r.amount) : '', walletId: hasWallet(r.walletId) ? String(r.walletId) : '', frequency: choice || freqFor(r).id, everyDays: String(daysOf(r) || (learnt && learnt.average) || 28), dayRule: ruleOf(r), nextDue: r.due ? dayKey(r.due) : '', howLong: r.endsOn ? 'until' : 'open', endsOn: isDayString(r.endsOn) ? r.endsOn : '', times: '12', reminder: !!r.reminder , varies: !!r.varies },
    });
  };

  // /recurring?add=income (or expense) opens a new one of that kind;
  // ?suggest=<key> opens a found repeat (from After card bills).
  const asked = useRef(null);
  if (asked.current === null) {
    try { const q = new URLSearchParams(window.location.search); asked.current = { add: q.get('add'), suggest: q.get('suggest') }; } catch { asked.current = {}; }
  }
  useEffect(() => {
    const a = asked.current;
    if (a.add === 'income' || a.add === 'expense') { setKindPick(a.add); openNew(a.add); }
    a.add = null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const a = asked.current;
    if (!a.suggest || dataLoading) return;
    const s = found.find((x) => x.key === a.suggest);
    if (s) { setKindPick(kindOfFound(s)); openFound(s); }
    a.suggest = null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [found, dataLoading]);

  // The dates of the entries behind the sheet's repeat, for an average gap:
  // a saved one's history, a found one's entries, or entries already named
  // what is being typed.
  const sheetSeen = useMemo(() => {
    if (!sheet) return [];
    try {
      if (sheet.mode === 'edit') return (history[sheet.id] || []).map((x) => x.date);
      const name = sheet.mode === 'suggest' ? sheet.found.description : sheet.draft.description.trim();
      if (name.length < 3) return [];
      return entriesOf({ type: sheet.draft.type, description: name, sourceId: sheet.mode === 'suggest' ? sheet.sourceId : null, category: sheet.draft.category, amount: parseFloat(sheet.draft.amount) || 0 }, transactions, tracked).map((x) => x.date);
    } catch (err) {
      console.error('Spentro: sheet history failed', err);
      return [];
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheet && sheet.mode, sheet && sheet.id, sheet && sheet.draft.description, sheet && sheet.draft.type, sheet && sheet.draft.category, sheet && sheet.draft.amount, history, transactions, tracked]);

  const saveSheet = async (fields) => {
    if (!sheet || busy) return;
    const { mode, id, sourceId, item } = sheet;
    setBusy('sheet'); setError('');
    try {
      if (mode === 'edit') {
        const sameEnd = (fields.endsOn || null) === (isDayString(item.endsOn) ? item.endsOn : null);
        await updateRecurringTransaction(id, { ...fields, stoppedOn: sameEnd ? item.stoppedOn || null : null });
      } else {
        const add = Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== null && v !== undefined));
        await addRecurringTransaction({ ...add, ...(mode === 'suggest' && sourceId != null ? { sourceId: String(sourceId) } : {}) });
      }
      setSheet(null);
      setKindPick(fields.type === 'income' ? 'income' : 'expense');
      const next = parseISO(fields.nextDue);
      say(mode === 'edit' ? `${fields.description} saved` : `${fields.description} set up`, `${freqFor(fields).every} · next ${format(next, 'EEE d MMM yyyy')}${fields.endsOn ? ` · ends ${format(parseISO(fields.endsOn), 'd MMM yyyy')}` : ''}`);
    } catch (err) {
      console.error('Spentro: save recurring failed', err);
      setError("Couldn't save it. Check your connection and try again.");
    } finally { setBusy(null); }
  };

  // A found repeat that isn't one: not suggested again (it can be brought back).
  const dismiss = (s) => {
    notRepeats.hide(s.key);
    say(`${s.description} isn't a repeat`, "It won't be suggested again", () => { setToast(null); notRepeats.show(s.key); });
  };

  // Saves `updates`, says so, and offers to put `undo` back.
  const run = async (r, updates, title, detail, undo) => {
    setBusy(r.id); setError(''); setConfirm(null);
    try {
      await updateRecurringTransaction(r.id, updates);
      say(title, detail, undo ? async () => {
        setToast(null);
        try { await updateRecurringTransaction(r.id, undo); say('Undone', r.description); } catch (err) { console.error('Spentro: undo failed', err); setError("Couldn't undo. Check your connection and try again."); }
      } : undefined);
    } catch (err) {
      console.error('Spentro: update recurring failed', err);
      setError("Couldn't update it. Check your connection and try again.");
    } finally { setBusy(null); }
  };
  const was = (r) => ({ paused: r.paused || null, pausedOn: r.pausedOn || null, endsOn: r.endsOn || null, stoppedOn: r.stoppedOn || null, nextDue: r.nextDue || null });
  const word = (r) => (kindOf(r) === 'income' ? 'expected' : 'due');

  const pause = (r) => run(r, { paused: true, pausedOn: dayKey(today) }, `${r.description} paused`, 'Left out of reminders, the forecast and pay plans until you resume it', was(r));
  const resume = (r) => {
    const next = resumeFrom(r, today);
    let skipped = 0;
    if (r.due && r.due < today) { let d = startOfDay(r.due); while (d < next && skipped < 600) { skipped++; d = stepOn(d, r, 1); } }
    const back = { ...r, paused: null, nextDue: keepAs(next, r.nextDue) };
    run(r, { paused: null, pausedOn: null, nextDue: keepAs(next, r.nextDue) }, `${r.description} resumed`,
      statusOf(back) === 'ended' ? 'Its last day has passed, so it has ended' : `Next ${word(r)} ${format(next, 'EEE d MMM yyyy')}${skipped ? ` · ${skipped} skipped while paused` : ''}`, was(r));
  };
  // Ending sets its last day to the day before its next date, so nothing more comes.
  const end = (r) => {
    const from = r.due && r.due < today ? startOfDay(r.due) : today;
    run(r, { endsOn: dayKey(addDays(from, -1)), stoppedOn: dayKey(today), paused: null, pausedOn: null }, `${r.description} ended`, 'Nothing more is expected from it. Your past entries stay.', was(r));
  };
  const restart = (r) => {
    const next = resumeFrom(r, today);
    run(r, { endsOn: null, stoppedOn: null, paused: null, pausedOn: null, nextDue: keepAs(next, r.nextDue) }, `${r.description} started again`, `Next ${word(r)} ${format(next, 'EEE d MMM yyyy')} · no end`, was(r));
  };

  // The date after this one is paid. One that comes about every so many days
  // goes on from when it last came (an entry recorded around now, or today),
  // by the gap its entries show now.
  const payNext = (r) => {
    const f = freqFor(r);
    if (!f.average || !r.due) {
      let next = stepOn(startOfDay(r.due), r, 1);
      while (next < today) next = stepOn(next, r, 1);
      return { next, f };
    }
    const seen = history[r.id] || [];
    const st = gapStats(seen.map((x) => x.date));
    const gap = st && st.count >= 2 ? st.average : f.days;
    const lastSeen = seen.length ? seen[seen.length - 1].date : null;
    const from = lastSeen && lastSeen <= today && lastSeen >= addDays(startOfDay(r.due), -Math.round(f.days / 2)) ? lastSeen : today;
    let next = addDays(from, gap);
    while (next <= today) next = addDays(next, gap);
    return { next, f, gap, from, learnt: gap !== f.days ? gap : null };
  };

  // Paid: move the due date to the next one, in the format it was saved in.
  const markPaid = async (r) => {
    const { next, f, gap, from, learnt } = payNext(r);
    const previous = r.nextDue;
    const value = keepAs(next, previous);
    const income = kindOf(r) === 'income';
    const last = statusOf({ ...r, nextDue: value }) === 'ended';
    setBusy(r.id); setError('');
    try {
      await updateRecurringTransaction(r.id, { nextDue: value, lastPaid: dayKey(today), ...(learnt ? { everyDays: learnt } : {}) });
      say(last ? `That was the last ${r.description}` : `${r.description} marked ${income ? 'received' : 'paid'}`, last ? 'It has ended. You can start it again any time.' : `Next ${word(r)} ${format(next, 'd MMM yyyy')}${f.average ? ` · ${gap} days from ${from.getTime() === today.getTime() ? 'today' : format(from, 'd MMM')}` : ''}`, async () => {
        setToast(null);
        try { await updateRecurringTransaction(r.id, { nextDue: previous, lastPaid: r.lastPaid ?? null, ...(learnt ? { everyDays: r.everyDays ?? null } : {}) }); say('Undone', `${r.description} is ${word(r)} ${format(r.due, 'd MMM')} again`); } catch (err) { console.error('Spentro: undo failed', err); setError("Couldn't undo. Check your connection and try again."); }
      });
    } catch (err) {
      console.error('Spentro: mark paid failed', err);
      setError("Couldn't update it. Check your connection and try again.");
    } finally { setBusy(null); }
  };

  // The amount it has been lately, after a price change.
  const takeAmount = (r, amount) => run(r, { amount }, `${r.description} is ${m(amount)} now`, `It was ${m(r.amount)}`, { amount: r.amount ?? null });
  // A bill whose amount changes with use: counted at about its usual amount.
  const markVaries = (r, amount) => run(r, { varies: true, amount }, `${r.description} changes each time`, `Counted at about ${m(amount)}, the average of its last ${word(r) === 'due' ? 'bills' : 'payments'}`, { varies: r.varies ?? null, amount: r.amount ?? null });
  // An entry that was counted for it but isn't it.
  const notThis = (r, entries) => {
    const ids = entries.map((t) => String(t.id)).filter(Boolean);
    if (!ids.length) return;
    const before = Array.isArray(r.notIds) ? r.notIds : null;
    run(r, { notIds: [...new Set([...(before || []), ...ids])].slice(-200) }, 'Left out', `${entries[0].description || 'That entry'} no longer counts for ${r.description}`, { notIds: before });
  };
  // Use the gap the entries show: about every so many days from now on, the
  // next one that gap after the last entry.
  const learn = (r, gap) => {
    const seen = history[r.id] || [];
    const lastSeen = seen.length ? seen[seen.length - 1].date : null;
    let next = lastSeen ? addDays(lastSeen, gap) : r.due || addDays(today, gap);
    while (next < today) next = addDays(next, gap);
    run(r, { everyDays: gap, gapRule: 'average', frequency: nearestFreqId(gap), dayRule: null, payDay: null, nextDue: keepAs(next, r.nextDue) },
      `${r.description} comes ${daysFreq(gap, true).every}`, `Next ${word(r)} ${format(next, 'EEE d MMM yyyy')}, learnt from your entries`,
      { everyDays: r.everyDays ?? null, gapRule: r.gapRule ?? null, frequency: r.frequency || 'monthly', dayRule: r.dayRule ?? null, payDay: r.payDay ?? null, nextDue: r.nextDue ?? null });
  };

  // The open "how often" popover (frequency and which day).
  const [freqOpen, setFreqOpen] = useState(null);

  // Which day a monthly item lands on: its date, the month's last working day,
  // or the working day before its date when that is a weekend.
  const changeRule = async (r, id) => {
    setFreqOpen(null);
    if (id === ruleOf(r)) return;
    const base = r.due ? startOfDay(r.due) : today;
    let updates;
    let next = r.due;
    if (id === 'same') updates = { dayRule: null };
    else {
      const ruled = { frequency: r.frequency, dayRule: id, payDay: base.getDate() };
      next = nearestOnRule(base, ruled, today);
      updates = { dayRule: id, nextDue: keepAs(next, r.nextDue), ...(id === 'working-day-before' ? { payDay: base.getDate() } : {}) };
    }
    setBusy(r.id); setError('');
    try {
      await updateRecurringTransaction(r.id, updates);
      say(`${r.description} lands on ${id === 'same' ? 'the same date' : PAY_RULES.find((x) => x.id === id).label.toLowerCase()}`, next ? `Next ${word(r)} ${format(next, 'EEE d MMM yyyy')}` : undefined);
    } catch (err) {
      console.error('Spentro: change pay day failed', err);
      setError("Couldn't update it. Check your connection and try again.");
    } finally { setBusy(null); }
  };

  // How often an item repeats can change (a bill that moves to every 2 months).
  const changeFreq = async (r, id) => {
    setFreqOpen(null);
    if (id === freqFor(r).id) return;
    setBusy(r.id); setError('');
    try {
      await updateRecurringTransaction(r.id, { frequency: id, everyDays: null, gapRule: null });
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
    if (d === 0) return { text: kindOf(r) === 'income' ? 'Expected today' : 'Due today', bg: '#FDF0D5', fg: '#7A4700' };
    const label = `${kindOf(r) === 'income' ? 'Expected' : 'Due'} ${when} · ${d} day${d === 1 ? '' : 's'}`;
    if (d <= 3) return { text: label, bg: '#FDF0D5', fg: '#7A4700' };
    return { text: label, bg: '#EEF4F2', fg: '#37524E' };
  };
  const walletName = (id) => { const w = id != null && id !== '' ? (wallets || []).find((x) => x && sameId(x.id, id)) : null; return w ? w.name : null; };

  // When a repeat is next, in a word or two, and how close it is.
  const whenText = (r) => {
    if (r.status === 'paused') return { text: 'Paused', fg: '#526663' };
    if (r.status === 'ended') return { text: 'Ended', fg: '#526663' };
    if (!r.due) return { text: 'No date', fg: '#526663' };
    const d = daysUntil(r.due);
    if (d < 0) return { text: `${-d} day${d === -1 ? '' : 's'} late`, fg: '#B23C17', tone: 'late' };
    if (d === 0) return { text: 'Today', fg: '#8A4F00', tone: 'soon' };
    if (d === 1) return { text: 'Tomorrow', fg: '#8A4F00', tone: 'soon' };
    if (d <= 3) return { text: `In ${d} days`, fg: '#8A4F00', tone: 'soon' };
    if (d <= 7) return { text: `In ${d} days`, fg: '#37524E' };
    return { text: format(r.due, 'd MMM'), fg: '#37524E' };
  };
  // Open one repeat's actions (and only one), and bring it into view.
  const toggle = (id) => { setOpenId((x) => (x === id ? null : id)); setFreqOpen(null); setConfirm(null); if (histFor !== id) setHistFor(null); };
  const reveal = (id) => {
    setOpenId(id); setFreqOpen(null); setConfirm(null); if (histFor !== id) setHistFor(null);
    setTimeout(() => { const el = document.getElementById(`rep-${id}`); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 80);
  };

  const tool = (label, d, onClick, extra = {}) => (
    <button type="button" onClick={onClick} disabled={extra.disabled} aria-label={extra.aria} aria-expanded={extra.expanded}
      style={{ minWidth: 0, height: 58, padding: '0 4px', borderRadius: 16, background: extra.expanded ? '#0B3F38' : '#F3F8F7', color: extra.expanded ? '#FFFFFF' : extra.danger ? '#B23C17' : '#0A1F1C', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 5, fontSize: 11.5, fontWeight: 600, opacity: extra.disabled ? 0.55 : 1 }}>
      <Ico d={d} size={16} stroke={2.2} />
      <span style={{ maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label}</span>
    </button>
  );

  const row = (r) => {
    const look = catLook(r.category, categories);
    const income = kindOf(r) === 'income';
    const live = r.status === 'active';
    const due = dueText(r);
    const when = whenText(r);
    const d = r.due ? daysUntil(r.due) : null;
    const f = freqFor(r);
    const seen = history[r.id] || [];
    const lastSeen = seen.length ? seen[seen.length - 1].date : null;
    // One that comes about every so many days can be marked once it has come.
    const came = f.average && r.due && lastSeen && lastSeen <= today && lastSeen >= addDays(startOfDay(r.due), -Math.round(f.days / 2));
    const canPay = live && d !== null && (d <= 7 || came);
    const working = busy === r.id;
    const left = live ? timesLeft(r, r.due) : null;
    const last = endOf(r);
    const wallet = walletName(r.walletId);
    const open = openId === r.id;
    // How far through its gap it is: the ring fills as the date comes.
    const span = f.days || (f.weeks ? f.weeks * 7 : f.months * 30.44);
    const pct = !live || d === null ? 0 : d < 0 ? 1 : Math.min(1, Math.max(0.05, (span - d) / span));
    const rule = ruleOf(r) !== 'same' ? ` · ${ruleLabel(r).toLowerCase()}` : '';
    const sub = [income ? 'Income' : null, cap(f.every) + rule, r.category, wallet].filter(Boolean).join(' · ');
    const tools = [
      tool(seen.length ? `History ${seen.length}` : 'History', CHART, () => setHistFor(histFor === r.id ? null : r.id), { aria: `${r.description} history, ${seen.length} recorded`, expanded: histFor === r.id }),
      tool('Edit', P.pencil, () => openEdit(r), { disabled: working, aria: `Edit ${r.description}` }),
      live && tool('Pause', PAUSE, () => pause(r), { disabled: working, aria: `Pause ${r.description}` }),
      r.status !== 'ended' && tool('End', STOP, () => end(r), { disabled: working, aria: `End ${r.description}` }),
      tool('Remove', P.trash, () => setConfirm(r.id), { disabled: working, aria: `Remove ${r.description}`, danger: true }),
    ].filter(Boolean);
    return (
      <article key={r.id} id={`rep-${r.id}`} aria-label={r.description} style={{ position: 'relative', overflow: 'hidden', borderRadius: 24, background: live ? '#FFFFFF' : '#F7FAF9', border: `1px solid ${open ? '#BCD6D0' : '#E1ECE9'}`, boxShadow: open ? '0 20px 32px -28px rgba(5,46,41,.6)' : 'none', transition: 'border-color .3s ease, box-shadow .3s ease' }}>
        <button type="button" aria-expanded={open} aria-controls={`rep-${r.id}-more`} onClick={() => toggle(r.id)} aria-label={`${r.description}, ${r.varies ? 'about ' : ''}${income ? '+' : ''}${m(r.amount)}, ${when.text}. ${open ? 'Hide' : 'Show'} actions`}
          style={{ width: '100%', minHeight: 72, padding: '12px 12px 12px 10px', display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left', background: 'transparent', color: 'inherit' }}>
          <DueRing pct={pct} tone={when.tone} live={live} on={ringOn}>
            <span className="sp-ic" style={{ width: 38, height: 38, fontSize: 17, background: look.tint, color: look.ink, filter: live ? 'none' : 'grayscale(.7)', opacity: live ? 1 : 0.7 }}>{look.emoji || <Ico d={look.d} size={17} />}</span>
          </DueRing>
          <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
            <strong style={{ fontSize: 15, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: live ? '#0A1F1C' : '#37524E' }}>{r.description}</strong>
            <span style={{ fontSize: 12, color: '#526663', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{sub}</span>
          </span>
          <span style={{ flex: 'none', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 2 }}>
            <strong className="sp-money" style={{ fontSize: 15, fontWeight: 700, whiteSpace: 'nowrap', color: !live ? '#526663' : income ? '#0B7A5C' : '#0A1F1C' }}>{r.varies ? '≈ ' : ''}{income ? '+' : ''}{ms(r.amount)}</strong>
            <span style={{ fontSize: 11.5, fontWeight: 600, whiteSpace: 'nowrap', color: when.fg }}>{when.text}</span>
          </span>
          <Ico d={P.down} size={12} stroke={2.6} style={{ flex: 'none', color: '#7D928E', transform: open ? 'rotate(180deg)' : 'none', transition: 'transform .35s var(--sp-out)' }} />
        </button>
        {open && (
          <div id={`rep-${r.id}-more`} className="sp-fade" style={{ padding: '0 12px 12px', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, paddingTop: 12, borderTop: '1px solid #EDF3F1' }}>
              {live ? (
                <button type="button" className="sp-badge" aria-expanded={freqOpen === r.id} aria-label={`Repeats ${f.every}. Change how often`} onClick={() => setFreqOpen(freqOpen === r.id ? null : r.id)} style={{ height: 28, background: '#0B3F38', color: '#FFFFFF', border: 0, cursor: 'pointer' }}>
                  <Ico d={P.repeat} size={11} stroke={2.6} />{f.every}{rule}<Ico d={P.down} size={10} stroke={3} />
                </button>
              ) : (
                <span className="sp-badge" style={{ height: 28, boxSizing: 'border-box', background: '#E4ECEA', color: '#37524E' }}><Ico d={P.repeat} size={11} stroke={2.6} />{f.every}{rule}</span>
              )}
              {live && <span className="sp-badge" style={{ height: 28, boxSizing: 'border-box', background: due.bg, color: due.fg }}>{due.text}</span>}
              {live && left !== null && <span className="sp-badge" style={{ height: 28, boxSizing: 'border-box', background: '#EEEAFB', color: '#4B3A9E' }}>{left <= 1 ? 'Last one' : `${left} more`} · ends {format(last, 'd MMM yyyy')}</span>}
              {r.status === 'paused' && <span className="sp-badge" style={{ height: 28, boxSizing: 'border-box', background: '#E4ECEA', color: '#37524E' }}><Ico d={PAUSE} size={11} stroke={2.8} />Paused{isDayString(r.pausedOn) ? ` since ${format(parseISO(r.pausedOn), 'd MMM')}` : ''}</span>}
              {r.status === 'ended' && <span className="sp-badge" style={{ height: 28, boxSizing: 'border-box', background: '#E4ECEA', color: '#37524E' }}><Ico d={STOP} size={10} stroke={2.8} />{isDayString(r.stoppedOn) ? `Ended ${format(parseISO(r.stoppedOn), 'd MMM yyyy')}` : last ? `Finished ${format(last, 'd MMM yyyy')}` : 'Ended'}</span>}
              {live && r.paid && r.paid.length > 0 && <span className="sp-badge" style={{ height: 28, boxSizing: 'border-box', background: '#DDF3EC', color: '#075E46' }}><Ico d={P.check} size={11} stroke={2.8} />{income ? 'Received' : 'Paid'} {format(r.paid[r.paid.length - 1].by.date, 'd MMM')} · from your entries</span>}
              {live && r.reminder && <span className="sp-badge" style={{ height: 28, boxSizing: 'border-box', background: '#E2F5F0', color: '#0B5A4F' }}><Ico d={BELL} size={11} stroke={2.6} />Reminder</span>}
            </div>
            {live && freqOpen === r.id && (
              <div className="sp-rise" role="group" aria-label={`How often ${r.description} repeats`} style={{ display: 'flex', flexWrap: 'wrap', gap: 6, padding: 10, borderRadius: 18, background: '#F7FAF9' }}>
                {FREQS.map((x) => <button key={x.id} type="button" className="sp-chip" aria-pressed={f.id === x.id} disabled={working} onClick={() => changeFreq(r, x.id)} style={{ height: 38 }}>{x.label}</button>)}
                <button type="button" className="sp-chip" aria-pressed={f.id === 'days'} disabled={working} onClick={() => openEdit(r, 'days')} style={{ height: 38 }}>{f.id === 'days' ? f.label : 'Every N days'}</button>
                <button type="button" className="sp-chip" aria-pressed={f.id === 'average'} disabled={working} onClick={() => openEdit(r, 'average')} style={{ height: 38 }}>{f.id === 'average' ? `Average · ${f.days} days` : 'Average gap'}</button>
                {!!f.months && (
                  <div role="group" aria-label={`Which day ${r.description} lands on`} style={{ flex: '1 0 100%', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginTop: 4 }}>
                    <span style={{ flex: '1 0 100%', fontSize: 11, fontWeight: 600, color: '#526663' }}>Lands on</span>
                    {PAY_RULES.map((x) => <button key={x.id} type="button" className="sp-chip" aria-pressed={ruleOf(r) === x.id} disabled={working} onClick={() => changeRule(r, x.id)} style={{ height: 38 }}>{x.label}</button>)}
                  </div>
                )}
              </div>
            )}
            {canPay && (
              <button type="button" className="sp-btn sp-btn-dark sp-btn-sm" disabled={working} onClick={() => markPaid(r)} aria-label={`Mark ${r.description} ${income ? 'received' : 'paid'}`} style={{ width: '100%', height: 48 }}>
                <Ico d={P.check} size={15} stroke={2.6} />{working ? 'Saving…' : `${income ? 'Mark received' : 'Mark paid'} · next ${format(payNext(r).next, 'd MMM')}`}
              </button>
            )}
            {r.status === 'paused' && (
              <button type="button" className="sp-btn sp-btn-dark sp-btn-sm" disabled={working} onClick={() => resume(r)} aria-label={`Resume ${r.description}`} style={{ width: '100%', height: 48 }}>
                <Ico d={PLAY} size={13} stroke={2.4} />{working ? 'Saving…' : `Resume · next ${format(resumeFrom(r, today), 'd MMM')}`}
              </button>
            )}
            {r.status === 'ended' && (
              <button type="button" className="sp-btn sp-btn-dark sp-btn-sm" disabled={working} onClick={() => restart(r)} aria-label={`Start ${r.description} again`} style={{ width: '100%', height: 48 }}>
                <Ico d={PLAY} size={13} stroke={2.4} />{working ? 'Saving…' : 'Start again'}
              </button>
            )}
            <div style={{ display: 'grid', gridTemplateColumns: `repeat(${tools.length}, minmax(0, 1fr))`, gap: 6 }}>{tools}</div>
            {histFor === r.id && <RepeatHistory r={r} seen={seen} m={m} ms={ms} today={today} onLearn={learn} working={working} onAmount={takeAmount} onNotThis={notThis} onVaries={markVaries} />}
          </div>
        )}
        {confirm === r.id && (
          <div className="sp-pop" role="alertdialog" aria-label={`Remove ${r.description}?`} style={{ position: 'absolute', inset: 0, padding: 20, background: 'rgba(4,31,27,.96)', color: '#FFFFFF', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 12 }}>
            <strong style={{ fontSize: 16 }}>Remove {r.description}?</strong>
            <span style={{ fontSize: 13, color: '#C6EEE4' }}>{r.status === 'active' ? 'To stop it for a while, pause or end it instead. ' : ''}Your past entries stay.</span>
            <span style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="sp-btn" autoFocus onClick={() => setConfirm(null)} style={{ flex: 1, background: '#FFFFFF', color: '#0A1F1C' }}>Keep</button>
              <button type="button" className="sp-btn" disabled={working} onClick={() => remove(r)} style={{ flex: 1, background: '#C2410C', color: '#FFFFFF' }}>{working ? 'Removing…' : 'Remove'}</button>
            </span>
          </div>
        )}
      </article>
    );
  };

  const foundCard = (s) => {
    const look = catLook(s.category, categories);
    const income = s.kind === 'income';
    const doubt = s.sure ? null : s.wanders ? `Gap moves, ${s.gap.low} to ${s.gap.high} days` : s.count < 3 ? 'Seen only twice' : 'Amounts differ a lot';
    return (
      <article role="listitem" key={s.key} aria-label={`${s.description}, found in your entries`} style={{ flex: '0 0 min(286px, 84%)', minWidth: 0, padding: 14, borderRadius: 24, background: '#FFFFFF', border: '1px solid #E4DDF7', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span className="sp-ic" style={{ width: 38, height: 38, fontSize: 17, background: look.tint, color: look.ink }}>{look.emoji || <Ico d={look.d} size={17} />}</span>
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}>
            <strong style={{ fontSize: 15, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.description}</strong>
            <span style={{ fontSize: 12, color: '#526663', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{cap(s.f.every)}{s.dayRule === 'last-working-day' ? ' · last working day' : ''} · {income ? 'Income' : s.category}</span>
          </div>
          <strong className="sp-money" style={{ fontSize: 15, fontWeight: 700, whiteSpace: 'nowrap', color: income ? '#0B7A5C' : '#0A1F1C' }}>{s.varies ? '≈ ' : ''}{income ? '+' : ''}{ms(s.amount)}</strong>
        </div>
        <Seen s={s} m={m} />
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, fontSize: 11.5 }}>
          <span className="sp-badge" style={{ background: '#EEEAFB', color: '#4B3A9E' }}>Seen {s.count}×{s.varies ? ` · ${ms(s.low)}–${ms(s.high)}` : ''}</span>
          {doubt && <span className="sp-badge" style={{ background: '#FDF0D5', color: '#7A4700' }}><Ico d={P.info} size={11} stroke={2.6} />{doubt}</span>}
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 'auto' }}>
          <button type="button" className="sp-btn sp-btn-dark sp-btn-sm" onClick={() => openFound(s)} aria-label={`Set up ${s.description}`} style={{ flex: 1, height: 44 }}>
            <Ico d={P.repeat} size={14} stroke={2.4} />Set up
          </button>
          <button type="button" className="sp-btn sp-btn-ghost sp-btn-sm" onClick={() => dismiss(s)} aria-label={`${s.description} is not a repeat`} style={{ flex: 1, height: 44 }}>
            <Ico d={P.eyeOff} size={14} stroke={2.2} />Not a repeat
          </button>
        </div>
      </article>
    );
  };

  // Each repeat keeps one colour in every month: the five biggest over all
  // the months get the series colours, the rest grey.
  const colorOf = (() => {
    const sum = new Map();
    months.forEach((mo) => mo.items.forEach((it) => sum.set(it.id, (sum.get(it.id) || 0) + it.total)));
    const order = [...sum.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
    return (id) => { const i = order.indexOf(id); return i >= 0 && i < SERIES.length ? SERIES[i] : NEUTRAL; };
  })();
  const monthMax = months.reduce((a, mo) => Math.max(a, mo.total), 0);
  const hatch = (c, a = 0.18) => `repeating-linear-gradient(135deg, ${c} 0 1.6px, ${c}${Math.round(a * 255).toString(16).padStart(2, '0')} 1.6px 5px)`;
  const monthName = month ? (month.current ? 'this month' : format(month.start, month.start.getFullYear() === today.getFullYear() ? 'MMMM' : 'MMMM yyyy')) : '';
  // Spending is paid and due; income is received and expected.
  const inView = kindShown === 'income';
  const PAID = inView ? 'Received' : 'Paid';
  const DUE = inView ? 'Expected' : 'Due';
  const monthSub = (() => {
    if (!month) return '';
    const n = month.items.reduce((a, it) => a + it.payments.length + it.dates.length, 0);
    const times = `${n} payment${n === 1 ? '' : 's'}`;
    if (!month.total) return month.past ? `Nothing ${PAID.toLowerCase()}` : `Nothing ${DUE.toLowerCase()}`;
    if (month.past) return `${PAID} · ${times}`;
    if (month.future) return `Expected · ${times}`;
    if (month.paid && month.due) return `${ms(month.paid)} ${PAID.toLowerCase()} · ${ms(month.due)} to come`;
    return month.due ? `${ms(month.due)} to come · ${times}` : `All ${PAID.toLowerCase()} · ${times}`;
  })();
  const statusOfItem = (it) => {
    const d = (x) => format(x, 'd MMM');
    const paidText = it.payments.length === 1 ? `${PAID} ${d(it.payments[0].date)}` : it.payments.length ? `${PAID} ${it.payments.length}× · last ${d(it.payments[it.payments.length - 1].date)}` : '';
    const dueText = it.late ? `Late · was ${DUE.toLowerCase()} ${d(it.dates[0])}` : it.dates.length === 1 ? `${DUE} ${d(it.dates[0])}` : it.dates.length ? `${it.dates.length} dates from ${d(it.dates[0])}` : '';
    if (paidText && dueText) return `${paidText} · ${it.late ? dueText : dueText.replace(new RegExp(`^${DUE}`), 'next')}`;
    return paidText || dueText;
  };
  const shown = active.filter(ofView);
  const pausedShown = paused.filter(ofView);
  const endedShown = ended.filter(ofView);
  const foundShown = found.filter((x) => kindOfFound(x) === kindShown);
  const late = shown.filter((r) => r.due && daysUntil(r.due) < 0);
  const lateTotal = late.reduce((s, r) => s + (Number(r.amount) || 0), 0);
  const week7 = shown.filter((r) => r.due && daysUntil(r.due) >= 0 && daysUntil(r.due) <= 7);
  const later = shown.filter((r) => !r.due || daysUntil(r.due) > 7);
  const income = kindShown === 'income';
  const kinds = [['expense', 'Spending'], ['income', 'Income']].map(([id, name]) => {
    const c = countOf(id);
    return { id, label: `${name}${c.repeats ? ` · ${c.repeats}` : ''}${c.found ? ` · ${c.found} found` : ''}` };
  });
  const group = (label, list, color) => list.length > 0 && (
    <div role="group" aria-label={label} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ margin: '18px 8px 2px', display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600, color: color || '#526663' }}>
        {label}<span style={{ minWidth: 20, height: 20, padding: '0 6px', borderRadius: 999, background: color ? '#FDE4DD' : '#E4EEEB', color: color || '#37524E', fontSize: 11, fontWeight: 700, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>{list.length}</span>
      </div>
      {list.map(row)}
    </div>
  );

  const nothing = !tracked.length && !found.length;
  const next = shown.find((r) => r.due && daysUntil(r.due) >= 0);
  return (
    <>
      <div className="sp-topbar">
        <BackLink to="/menu" label="Back to all features" />
        <button type="button" className="sp-btn sp-btn-dark sp-btn-sm" onClick={() => openNew(kindShown)} aria-label={income ? 'Add income' : 'Add a bill'} style={{ height: 46 }}>
          <Ico d={P.plus} size={16} stroke={2.4} />Add
        </button>
      </div>
      <header className="sp-rise" style={{ padding: '10px 24px 0', fontFamily: 'var(--sp-display)', letterSpacing: '-0.025em' }}>
        <h1 style={{ margin: 0, fontSize: 34, fontWeight: 600 }}>Recurring</h1>
        <p style={{ margin: 0, fontSize: 20, color: '#6B807C' }}>
          {tracked.length ? `${shown.length} active${pausedShown.length ? ` · ${pausedShown.length} paused` : ''}${next ? ` · next ${format(next.due, 'd MMM')}` : ''}` : 'Bills, subscriptions and income'}
        </p>
      </header>
      {error && !sheet && <Note tone="error" style={{ margin: '14px 16px 0' }}>{error}</Note>}

      {!nothing && (
        <div className="sp-rise" style={{ padding: '16px 16px 0' }}>
          <Seg label="Spending or income" value={kindShown} onChange={(k) => { setKindPick(k); setOpenId(null); setHistFor(null); }} options={kinds} />
        </div>
      )}

      {!nothing && shown.length === 0 && (
        <div className="sp-card sp-empty sp-rise sp-d1" style={{ margin: '16px 16px 0' }}>
          <span className="sp-ic" style={{ width: 56, height: 56, background: income ? '#DDF3EC' : '#E2F5F0', color: income ? '#0B7A5C' : '#0F766E' }}><Ico d={income ? P.plus : P.repeat} size={24} /></span>
          <strong style={{ fontSize: 16, fontWeight: 600 }}>{income ? 'No repeating income yet' : 'No repeating spending yet'}</strong>
          <span style={{ fontSize: 13, color: '#526663', lineHeight: 1.5 }}>
            {foundShown.length ? `${foundShown[0].description}${foundShown.length > 1 ? ` and ${foundShown.length - 1} more` : ''} ${foundShown.length > 1 ? 'were' : 'was'} found in your entries. Set ${foundShown.length > 1 ? 'them' : 'it'} up below to see ${income ? "what's coming in" : "what's due"}, month by month.`
              : income ? 'Add your salary or other income that comes in regularly, to see it month by month.' : 'Add your bills and subscriptions to see what is due, month by month.'}
          </span>
          <button type="button" className="sp-btn sp-btn-dark" onClick={() => openNew(kindShown)} style={{ marginTop: 6 }}>{income ? 'Add income' : 'Add a bill'}</button>
        </div>
      )}

      {shown.length > 0 && (
        <section className="sp-hero sp-rise sp-d1" aria-label="Recurring summary">
          <div style={{ padding: '0 12px 4px' }}>
            <div style={{ fontSize: 12, color: '#C6EEE4' }}>{kindShown === 'income' ? 'Repeating income' : 'Repeating spend'} · {monthName}</div>
            <div key={month ? month.key : 'none'} className="sp-pop" style={{ fontFamily: 'var(--sp-display)', fontSize: 46, lineHeight: 1.08, fontWeight: 600, letterSpacing: '-0.04em' }}>{ms(month ? month.total : 0)}</div>
            <div style={{ fontSize: 12, color: '#C6EEE4' }}>{monthSub}</div>
          </div>
          {months.length > 0 && (
            <div ref={stripRef} role="group" aria-label="Choose a month" style={{ display: 'flex', gap: 2, overflowX: 'auto', scrollbarWidth: 'none', padding: '10px 4px 2px', margin: '0 4px' }}>
              {months.map((mo) => {
                const on = month && mo.key === month.key;
                const h = monthMax > 0 && mo.total > 0 ? Math.max(5, Math.round((mo.total / monthMax) * 72)) : 0;
                const paidH = mo.total > 0 ? Math.round((h * mo.paid) / mo.total) : 0;
                const dueH = h - paidH - (paidH && h - paidH > 0 ? 2 : 0);
                const tone = on ? '#8CF3DA' : 'rgba(140, 243, 218, 0.5)';
                const year = mo.start.getMonth() === 0 || mo.key === months[0].key;
                return (
                  <button key={mo.key} type="button" data-current={mo.current ? 'true' : undefined} aria-pressed={!!on} onClick={() => setMonthKey(mo.key)}
                    aria-label={`${mo.long}: ${money(mo.total, currency)}${mo.current ? ', this month' : ''}${mo.due > 0 ? `, ${money(mo.due, currency)} to come` : ''}`}
                    style={{ flex: 'none', width: 42, padding: '6px 0 5px', borderRadius: 14, background: on ? 'rgba(255, 255, 255, 0.16)' : 'transparent', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5, transition: 'background .2s' }}>
                    <span aria-hidden="true" className="sp-grow" style={{ height: 72, width: 18, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', gap: paidH && dueH > 0 ? 2 : 0 }}>
                      {dueH > 0 && <span style={{ height: dueH, borderRadius: paidH ? '4px 4px 1px 1px' : '4px 4px 0 0', background: hatch('#8CF3DA', on ? 0.22 : 0.1), boxShadow: `inset 0 0 0 1px ${tone}` }} />}
                      {paidH > 0 && <span style={{ height: paidH, borderRadius: dueH > 0 ? '1px 1px 0 0' : '4px 4px 0 0', background: tone }} />}
                      {!h && <span style={{ height: 2, borderRadius: 2, background: 'rgba(198, 238, 228, 0.35)' }} />}
                    </span>
                    <span style={{ fontSize: 11, lineHeight: 1, fontWeight: on ? 700 : 500, color: on ? '#FFFFFF' : '#C6EEE4' }}>{mo.label}</span>
                    <span style={{ fontSize: 9.5, lineHeight: 1, height: 10, color: mo.current ? '#8CF3DA' : '#9FD9CB' }}>{mo.current ? 'now' : year ? format(mo.start, 'yyyy') : ''}</span>
                  </button>
                );
              })}
            </div>
          )}
          <div style={{ padding: '6px 12px 0', fontSize: 11.5, color: '#9FD9CB', display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><span aria-hidden="true" style={{ width: 9, height: 9, borderRadius: 3, background: '#8CF3DA' }} />{PAID}</span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><span aria-hidden="true" style={{ width: 9, height: 9, borderRadius: 3, background: hatch('#8CF3DA', 0.22), boxShadow: 'inset 0 0 0 1px #8CF3DA' }} />To come</span>
            <span style={{ marginLeft: 'auto' }}>Averages {ms(kindShown === 'income' ? perMonthIn : perMonth)} a month</span>
          </div>
          <div className="sp-tiles" style={{ marginTop: 12 }}>
            {month && (
              <div className="sp-tile" style={{ padding: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10 }}>
                  <span style={{ fontSize: 12, fontWeight: 600, color: '#37524E' }}>In {month.current ? format(month.start, 'MMMM') : month.long}</span>
                  {month.items.length > 0 && <span style={{ fontSize: 12, color: '#526663' }}>{month.items.length} repeat{month.items.length === 1 ? '' : 's'}</span>}
                </div>
                {month.items.length === 0 && <div style={{ marginTop: 8, fontSize: 13, color: '#526663' }}>{month.past ? `Nothing repeating was ${PAID.toLowerCase()} in ${format(month.start, 'MMMM')}.` : `Nothing repeating is ${DUE.toLowerCase()} in ${format(month.start, 'MMMM')}.`}</div>}
                {month.items.length > 1 && (
                  <div key={month.key} role="img" aria-label={`Split of ${ms(month.total)} in ${month.long}: ${month.items.map((it) => `${it.name} ${ms(it.total)}`).join(', ')}`} className="sp-fillx" style={{ display: 'flex', gap: 2, height: 12, marginTop: 10 }}>
                    {month.items.map((it) => {
                      const c = colorOf(it.id);
                      return (
                        <span key={it.id} title={`${it.name} · ${m(it.total)}`} style={{ flex: `${it.total / month.total} 1 0`, minWidth: 6, display: 'flex', gap: it.paid && it.due ? 2 : 0 }}>
                          {it.paid > 0 && <span style={{ flex: `${it.paid} 1 0`, minWidth: 3, borderRadius: 4, background: c }} />}
                          {it.due > 0 && <span style={{ flex: `${it.due} 1 0`, minWidth: 3, borderRadius: 4, background: hatch(c, 0.16), boxShadow: `inset 0 0 0 1px ${c}` }} />}
                        </span>
                      );
                    })}
                  </div>
                )}
                {month.items.length > 0 && (
                  <div role="list" aria-label={`Repeats in ${month.long}`} style={{ display: 'flex', flexDirection: 'column', marginTop: 8, marginInline: -6 }}>
                    {month.items.map((it) => {
                      const c = colorOf(it.id);
                      const status = statusOfItem(it);
                      return (
                        <div role="listitem" key={it.id}>
                          <button type="button" onClick={() => reveal(it.id)} aria-label={`${it.name}, ${status}, ${it.due > 0 && it.r.varies ? 'about ' : ''}${money(it.total, currency)}. Show it`}
                            style={{ width: '100%', minHeight: 44, padding: '6px', borderRadius: 12, display: 'flex', alignItems: 'center', gap: 10, textAlign: 'left', background: 'transparent' }}>
                            <span aria-hidden="true" style={{ flex: 'none', width: 10, height: 10, borderRadius: 3, background: it.paid > 0 ? c : hatch(c, 0.16), boxShadow: it.paid > 0 ? 'none' : `inset 0 0 0 1px ${c}` }} />
                            <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}>
                              <span style={{ fontSize: 13, fontWeight: 600, color: '#0A1F1C', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{it.name}</span>
                              <span style={{ fontSize: 11.5, color: it.late ? '#B23C17' : '#526663', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{status}</span>
                            </span>
                            <strong className="sp-money" style={{ fontSize: 13, color: '#0A1F1C', whiteSpace: 'nowrap' }}>{it.due > 0 && it.r.varies ? '≈ ' : ''}{ms(it.total)}</strong>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
            {month && month.current && (
            <div className="sp-tile" style={{ padding: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10 }}>
                <span style={{ fontSize: 12, fontWeight: 600, color: '#37524E' }}>Next 7 days</span>
                <strong className="sp-money" style={{ fontSize: 13, whiteSpace: 'nowrap' }}>{soon.length ? `${ms(soonTotal)} ${DUE.toLowerCase()}` : `Nothing ${DUE.toLowerCase()}`}</strong>
              </div>
              <div role="list" aria-label="Next 7 days" style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 4, marginTop: 10 }}>
                {week.map((day, i) => {
                  const hits = shown.filter((r) => r.due && isSameDay(r.due, day));
                  const on = hits.length > 0;
                  const label = `${format(day, 'EEEE d MMMM')}${on ? `: ${hits.map((r) => r.description).join(', ')}` : ''}`;
                  const look = { width: '100%', padding: '7px 0 5px', borderRadius: 14, background: on ? '#0B3F38' : '#F1F7F5', color: on ? '#FFFFFF' : '#0A1F1C', boxShadow: i === 0 && !on ? 'inset 0 0 0 1.5px #0B3F38' : 'none', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1 };
                  const inner = (
                    <>
                      <span style={{ fontSize: 10, color: on ? '#C6EEE4' : '#526663' }}>{i === 0 ? 'Today' : format(day, 'EEE')}</span>
                      <strong style={{ fontSize: 15, fontWeight: 600 }}>{format(day, 'd')}</strong>
                      <span aria-hidden="true" style={{ display: 'flex', gap: 2, height: 5 }}>{hits.slice(0, 3).map((r) => <span key={r.id} style={{ width: 5, height: 5, borderRadius: 999, background: '#8CF3DA' }} />)}</span>
                    </>
                  );
                  return (
                    <div role="listitem" key={dayKey(day)} aria-label={label}>
                      {on ? <button type="button" onClick={() => reveal(hits[0].id)} aria-label={`${label}. Show it`} style={look}>{inner}</button> : <div style={look}>{inner}</div>}
                    </div>
                  );
                })}
              </div>
              {late.length > 0 && (
                <button type="button" onClick={() => reveal(late[0].id)} style={{ marginTop: 10, width: '100%', minHeight: 40, padding: '0 12px', borderRadius: 12, background: '#FDE4DD', color: '#9F3412', display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, fontWeight: 600 }}>
                  <Ico d={P.alert} size={14} stroke={2.4} />
                  <span style={{ flex: 1, textAlign: 'left' }}>{late.length} overdue{lateTotal ? ` · ${ms(lateTotal)}` : ''}</span>
                  <span style={{ fontSize: 11.5 }}>{late.length === 1 ? late[0].description : 'Show'}</span>
                </button>
              )}
            </div>
            )}
          </div>
        </section>
      )}

      {nothing && (
        <div className="sp-card sp-empty sp-rise sp-d1">
          <span className="sp-ic" style={{ width: 64, height: 64, background: '#E2F5F0', color: '#0F766E' }}><Ico d={P.repeat} size={28} /></span>
          <strong style={{ fontSize: 17, fontWeight: 600 }}>Nothing repeating yet</strong>
          <span style={{ fontSize: 13, color: '#526663', lineHeight: 1.5 }}>Add subscriptions, bills and income to see what's due and get reminders. When something repeats in your entries, it shows up here to set up.</span>
          <span style={{ display: 'flex', gap: 8, marginTop: 6 }}>
            <button type="button" className="sp-btn sp-btn-dark" onClick={() => openNew('expense')}>Add a bill</button>
            <button type="button" className="sp-btn sp-btn-ghost" onClick={() => openNew('income')}>Add income</button>
          </span>
        </div>
      )}

      {shown.length > 0 && (
        <section aria-label="Repeating" className="sp-rise sp-d2" style={{ display: 'flex', flexDirection: 'column', padding: '4px 16px 0' }}>
          {group('Overdue', late, '#B23C17')}
          {group('This week', week7)}
          {group('Later', later)}
        </section>
      )}

      {foundShown.length > 0 && (
        <section aria-label="Found in your entries" className="sp-rise sp-d2" style={{ display: 'flex', flexDirection: 'column', gap: 10, paddingTop: tracked.length ? 26 : 18 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '0 24px' }}>
            <span className="sp-ic" style={{ width: 32, height: 32, background: '#EEEAFB', color: FOUND }}><Ico d={P.sparkle} size={15} /></span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <h2 className="sp-h2" style={{ margin: 0, fontSize: 16 }}>Found in your entries · {foundShown.length}</h2>
              <p style={{ margin: '1px 0 0', fontSize: 12, color: '#526663' }}>Not counted until you set them up.</p>
            </div>
            {foundShown.length > 1 && <span aria-hidden="true" style={{ flex: 'none', display: 'inline-flex', alignItems: 'center', gap: 2, fontSize: 11.5, fontWeight: 600, color: '#6B807C' }}>Swipe<Ico d={P.chevron} size={11} stroke={2.6} /></span>}
          </div>
          <div className="sp-hscroll" role="list" aria-label="Found repeats" style={{ gap: 10, padding: '0 16px 4px', alignItems: 'flex-start' }}>
            {foundShown.map(foundCard)}
          </div>
        </section>
      )}

      {pausedShown.length > 0 && (
        <section aria-label="Paused" style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '0 16px' }}>
          <div style={{ margin: '24px 8px 2px', fontSize: 13, fontWeight: 600, color: '#526663' }}>Paused · {pausedShown.length}</div>
          {pausedShown.map(row)}
        </section>
      )}
      {endedShown.length > 0 && (
        <section aria-label="Ended" style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '0 16px' }}>
          <button type="button" aria-expanded={showEnded} onClick={() => setShowEnded(!showEnded)} style={{ margin: '24px 8px 2px', alignSelf: 'flex-start', minHeight: 32, display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 600, color: '#526663', background: 'transparent' }}>
            Ended · {endedShown.length}<Ico d={P.down} size={11} stroke={2.6} style={{ transform: showEnded ? 'rotate(180deg)' : 'none', transition: 'transform .3s var(--sp-out)' }} />
          </button>
          {(showEnded ? endedShown : endedShown.filter((r) => r.id === openId)).map(row)}
        </section>
      )}

      {notRepeats.list.length > 0 && (
        <section aria-label="Not repeats" style={{ padding: '18px 16px 0', display: 'flex', flexDirection: 'column', gap: 8 }}>
          <button type="button" className="sp-chip" aria-expanded={showHidden} onClick={() => setShowHidden(!showHidden)} style={{ alignSelf: 'center', height: 38, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Ico d={P.eyeOff} size={13} stroke={2.2} />Marked not a repeat · {notRepeats.list.length}<Ico d={P.down} size={11} stroke={2.6} style={{ transform: showHidden ? 'rotate(180deg)' : 'none' }} />
          </button>
          {showHidden && (
            <div className="sp-card sp-rise" style={{ margin: 0, padding: '6px 14px' }}>
              {notRepeats.list.map((k) => (
                <div key={k} style={{ minHeight: 52, display: 'flex', alignItems: 'center', gap: 10, borderBottom: '1px solid #EDF3F1', fontSize: 13 }}>
                  <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 600 }}>{nameOfKey(k)}</span>
                  <span style={{ fontSize: 11, color: '#526663' }}>{k.startsWith('income|') ? 'Income' : 'Spending'}</span>
                  <button type="button" className="sp-btn sp-btn-ghost sp-btn-sm" onClick={() => { notRepeats.show(k); say(`${nameOfKey(k)} can be suggested again`, 'It shows up when it still looks like it repeats'); }} style={{ height: 38 }}>Suggest again</button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {tracked.length > 0 && (
        <p style={{ margin: '18px 32px 0', fontSize: 11.5, lineHeight: 1.5, color: '#6B807C', textAlign: 'center' }}>
          Mark paid moves a repeat to its next date; it doesn't add an entry.
        </p>
      )}
      <div className="sp-spacer" />
      {sheet && (
        <RepeatSheet
          sheet={sheet} setDraft={setDraft} onClose={() => { setSheet(null); setError(''); }} onSave={saveSheet}
          busy={busy === 'sheet'} error={error} cats={catsFor(sheet.draft.type)} catsFor={catsFor} wallets={wallets} m={m} today={today} seen={sheetSeen}
        />
      )}
      {toast && <Toast key={toast.at} title={toast.title} detail={toast.detail} action={toast.undo ? 'Undo' : undefined} onAction={toast.undo} />}
    </>
  );
}

// A ring round a repeat's icon that fills as its date comes: teal, amber in
// the last three days, red once it's late. Paused and ended ones get a
// dashed ring.
function DueRing({ pct, tone, live, on, children }) {
  const c = tone === 'late' ? '#C2410C' : tone === 'soon' ? '#D97706' : '#0D9488';
  return (
    <span style={{ position: 'relative', flex: 'none', width: 48, height: 48, display: 'grid', placeItems: 'center' }}>
      <svg width="48" height="48" viewBox="0 0 48 48" aria-hidden="true" style={{ position: 'absolute', inset: 0, transform: 'rotate(-90deg)' }}>
        <circle cx="24" cy="24" r="22.5" fill="none" stroke={live ? '#E4EEEB' : '#CFDDDA'} strokeWidth="2.5" strokeDasharray={live ? undefined : '2.5 4'} />
        {live && pct > 0 && <circle cx="24" cy="24" r="22.5" fill="none" stroke={c} strokeWidth="2.5" strokeLinecap="round" pathLength="1" strokeDasharray="1 1" strokeDashoffset={on ? 1 - pct : 1} style={{ transition: 'stroke-dashoffset 1s var(--sp-out), stroke .3s ease' }} />}
      </svg>
      {children}
    </span>
  );
}

// The dates a found repeat was seen on, and the next one it points to.
function Seen({ s, m }) {
  const dots = [...s.seen.slice(-5).map((x) => ({ date: x.date, amount: x.amount, seen: true })), { date: s.next, seen: false }];
  const w = 100 / dots.length;
  return (
    <div role="list" aria-label={`Seen on ${s.seen.map((x) => format(x.date, 'd MMMM')).join(', ')}`} style={{ position: 'relative', display: 'grid', gridTemplateColumns: `repeat(${dots.length}, minmax(0, 1fr))` }}>
      <span aria-hidden="true" style={{ position: 'absolute', top: 6, left: `${w / 2}%`, width: `${w * (dots.length - 2)}%`, height: 2, background: '#C9BFF0' }} />
      <span aria-hidden="true" style={{ position: 'absolute', top: 6, left: `${w * (dots.length - 1.5)}%`, width: `${w}%`, borderTop: '2px dashed #C9BFF0' }} />
      {dots.map((x, i) => (
        <div role="listitem" key={i} aria-label={x.seen ? `${format(x.date, 'd MMMM yyyy')}, ${m(x.amount)}` : `Next expected ${format(x.date, 'd MMMM yyyy')}`} style={{ position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}>
          <span aria-hidden="true" style={{ width: 14, height: 14, borderRadius: 999, boxSizing: 'border-box', background: x.seen ? FOUND : '#FFFFFF', border: x.seen ? '3px solid #FFFFFF' : `2px dashed ${FOUND}`, boxShadow: x.seen ? `0 0 0 1.5px ${FOUND}` : 'none' }} />
          <span style={{ fontSize: 10.5, color: x.seen ? '#37524E' : '#4B3A9E', fontWeight: x.seen ? 500 : 700, whiteSpace: 'nowrap' }}>{format(x.date, 'd MMM')}</span>
          {!x.seen && <span style={{ fontSize: 9.5, fontWeight: 600, color: '#4B3A9E', textTransform: 'uppercase', letterSpacing: '0.04em' }}>next</span>}
        </div>
      ))}
    </div>
  );
}

// How often, which day and how long a repeat runs, with the dates it gives.
function RepeatSheet({ sheet, setDraft, onClose, onSave, busy, error, cats, catsFor, wallets, m, today, seen = [] }) {
  const { mode, draft: d, found } = sheet;
  // Every N days takes the gap typed; an average gap takes the one the
  // entries show (or the gap typed until there are entries).
  const custom = d.frequency === 'days' || d.frequency === 'average';
  const learnt = gapStats(seen);
  const typed = Math.round(Number(d.everyDays));
  const gap = d.frequency === 'average' && learnt ? learnt.average : typed;
  const gapOk = gap >= 2 && gap <= 400;
  const f = custom ? daysFreq(gapOk ? gap : 28, d.frequency === 'average') : freqOf(d.frequency);
  const rule = f.months ? d.dayRule || 'same' : 'same';
  const picked = isDayString(d.nextDue) ? parseISO(d.nextDue) : null;
  const base = picked || (rule === 'same' ? addDays(today, custom ? f.days : 30) : today);
  const ruled = { frequency: custom ? nearestFreqId(f.days) : f.id, dayRule: rule, ...(custom ? { everyDays: f.days, gapRule: f.average ? 'average' : null } : {}), ...(rule === 'working-day-before' ? { payDay: base.getDate() } : {}) };
  // A saved item can stay overdue; anything new starts from today.
  const from = mode === 'edit' && picked && picked < today ? startOfDay(picked) : today;
  const first = rule === 'same' ? startOfDay(base) : nearestOnRule(base, ruled, from);
  const amount = parseFloat(d.amount);
  const times = Math.max(0, Math.min(600, parseInt(d.times, 10) || 0));
  const until = isDayString(d.endsOn) ? parseISO(d.endsOn) : null;
  let endsOn = null;
  let count = null;
  let problem = custom && !gapOk ? 'Enter a gap of 2 to 400 days.' : '';
  if (problem) { /* the gap comes first */ } else if (d.howLong === 'times') {
    if (times < 1) problem = 'Enter how many times it comes.';
    else { endsOn = dayKey(nthOn(first, ruled, times - 1)); count = times; }
  } else if (d.howLong === 'until') {
    if (!until) problem = 'Pick its last day.';
    else if (until < first) problem = `That's before its first date, ${format(first, 'd MMM yyyy')}.`;
    else { endsOn = d.endsOn; count = timesLeft({ ...ruled, endsOn }, first); }
  }
  const lastDate = count ? nthOn(first, ruled, count - 1) : null;
  const coming = [...Array(Math.min(6, count || 6))].map((_, k) => nthOn(first, ruled, k));
  const valid = d.description.trim() !== '' && amount > 0 && !problem;
  const income = d.type === 'income';
  const setType = (type) => setDraft((x) => (x.type === type ? x : { ...x, type, category: catsFor(type)[0]?.name || x.category, reminder: type !== 'income' }));
  // From the last entry, the next date at this gap that's still to come.
  const after = (n) => { const last = seen.length ? seen[seen.length - 1] : null; if (!last || !(n >= 2)) return null; let x = addDays(last, n); while (x < today) x = addDays(x, n); return x; };
  const pickFreq = (id) => setDraft((x) => {
    const y = { ...x, frequency: id };
    const n = id === 'average' && learnt ? learnt.average : Math.round(Number(x.everyDays));
    if (id === 'average' && learnt) y.everyDays = String(learnt.average);
    const next = (id === 'average' || id === 'days') && x.frequency !== id ? after(n) : null;
    if (next) y.nextDue = dayKey(next);
    return y;
  });
  const pickRule = (id) => setDraft((x) => (id === 'last-working-day' && !x.nextDue ? { ...x, dayRule: id, nextDue: dayKey(nearestOnRule(today, { frequency: x.frequency, dayRule: id }, today)) } : { ...x, dayRule: id }));
  const submit = (e) => {
    e.preventDefault();
    if (!valid || busy) return;
    onSave({
      type: income ? 'income' : 'expense', description: d.description.trim(), amount, category: d.category, frequency: custom ? nearestFreqId(f.days) : f.id, nextDue: dayKey(first), reminder: !!d.reminder,
      everyDays: custom ? f.days : null, gapRule: custom && f.average ? 'average' : null,
      dayRule: rule === 'same' ? null : rule, payDay: rule === 'working-day-before' ? base.getDate() : null,
      walletId: d.walletId ? String(d.walletId) : null, endsOn,
      varies: d.varies ? true : null,
    });
  };
  const title = mode === 'edit' ? `Edit ${d.description || 'repeat'}` : mode === 'suggest' ? `Set up ${found.description}` : 'New repeat';
  const moved = picked && first.getTime() !== startOfDay(picked).getTime();
  return (
    <Sheet title={title} sub={mode === 'suggest' ? `Found in your entries · seen ${found.count} times${found.changes ? ` · ${m(found.low)} to ${m(found.high)}` : ''}` : undefined} label={title} onClose={onClose}>
      <form onSubmit={submit} aria-label={title} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <Seg label="Kind" value={d.type} onChange={setType} options={[{ id: 'expense', label: 'Spending' }, { id: 'income', label: 'Income' }]} />
        <label className="sp-field">Name<input className="sp-input" type="text" maxLength={60} placeholder={income ? 'Salary, rent received' : 'Netflix, rent, gym'} value={d.description} onChange={(e) => setDraft({ ...d, description: e.target.value })} /></label>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
          <label className="sp-field">{d.varies ? 'Usual amount' : 'Amount'}<input className="sp-input" type="text" inputMode="decimal" placeholder="649" value={d.amount} onChange={(e) => setDraft({ ...d, amount: clean(e.target.value) })} /></label>
          <label className="sp-field">Category
            <select className="sp-input" value={d.category} onChange={(e) => setDraft({ ...d, category: e.target.value })}>
              {!cats.some((c) => c.name === d.category) && d.category && <option value={d.category}>{d.category}</option>}
              {cats.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
            </select>
          </label>
        </div>
        <label style={{ minHeight: 44, display: 'flex', alignItems: 'flex-start', gap: 12, fontSize: 14, fontWeight: 500, cursor: 'pointer', marginTop: -6 }}>
          <input type="checkbox" checked={!!d.varies} onChange={(e) => setDraft({ ...d, varies: e.target.checked })} style={{ flex: 'none', width: 22, height: 22, marginTop: 1, accentColor: '#0F766E' }} />
          <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            The amount changes each time
            <span className="sp-help" style={{ fontWeight: 400 }}>Like an electricity or water bill read from a meter. It's counted at about this amount, and its history shows the range.</span>
          </span>
        </label>
        {(wallets || []).length > 0 && (
          <label className="sp-field">{income ? 'Comes into' : 'Paid from'}
            <select className="sp-input" value={d.walletId} onChange={(e) => setDraft({ ...d, walletId: e.target.value })}>
              <option value="">Any wallet</option>
              {(wallets || []).filter(Boolean).map((w) => <option key={w.id} value={String(w.id)}>{w.name}{w.type === 'credit' ? ' (card)' : ''}</option>)}
            </select>
            {!income && <span className="sp-help">A repeat on a credit card is counted in that card's bills.</span>}
          </label>
        )}
        <div className="sp-field">How often
          <div role="group" aria-label="How often" style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {FREQS.map((x) => <button key={x.id} type="button" className="sp-chip" aria-pressed={d.frequency === x.id} onClick={() => pickFreq(x.id)} style={{ height: 40 }}>{x.label}</button>)}
            <button type="button" className="sp-chip" aria-pressed={d.frequency === 'days'} onClick={() => pickFreq('days')} style={{ height: 40 }}>Every N days</button>
            <button type="button" className="sp-chip" aria-pressed={d.frequency === 'average'} onClick={() => pickFreq('average')} style={{ height: 40 }}>Average gap</button>
          </div>
          {d.frequency === 'days' && (
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginTop: 2 }}>
              <span style={{ fontSize: 13, fontWeight: 500, color: '#37524E' }}>Every</span>
              <input className="sp-input" type="text" inputMode="numeric" aria-label="Days between" value={d.everyDays} onChange={(e) => setDraft({ ...d, everyDays: e.target.value.replace(/\D/g, '').slice(0, 3) })} style={{ width: 72, textAlign: 'center' }} />
              <span style={{ fontSize: 13, fontWeight: 500, color: '#37524E', marginRight: 4 }}>days</span>
              {[14, 28, 56, 84, 90].map((n) => <button key={n} type="button" className="sp-chip" aria-pressed={typed === n} onClick={() => setDraft({ ...d, everyDays: String(n) })} style={{ height: 38, padding: '0 12px' }}>{n}</button>)}
              <span className="sp-help" style={{ flex: '1 0 100%' }}>A fixed gap, such as a 28-day phone recharge.</span>
            </div>
          )}
          {d.frequency === 'average' && (
            learnt ? (
              <div style={{ padding: '12px 14px', borderRadius: 16, background: '#EEEAFB', color: '#3B2E85', fontSize: 12.5, lineHeight: 1.5, fontWeight: 500 }}>
                From your {learnt.count + 1} entries it comes about every <strong>{learnt.average} days</strong> ({learnt.low} to {learnt.high}). The next date is predicted from the last one, and the gap is learnt again each time you mark it {income ? 'received' : 'paid'}.
              </div>
            ) : (
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginTop: 2 }}>
                <span style={{ fontSize: 13, fontWeight: 500, color: '#37524E' }}>Start at about</span>
                <input className="sp-input" type="text" inputMode="numeric" aria-label="Days between" value={d.everyDays} onChange={(e) => setDraft({ ...d, everyDays: e.target.value.replace(/\D/g, '').slice(0, 3) })} style={{ width: 72, textAlign: 'center' }} />
                <span style={{ fontSize: 13, fontWeight: 500, color: '#37524E' }}>days</span>
                <span className="sp-help" style={{ flex: '1 0 100%' }}>No entries named this yet. Once you record a few, the gap is learnt from them, such as a gas refill or a power bill whose date moves.</span>
              </div>
            )
          )}
        </div>
        {!!f.months && (
          <div className="sp-field">Lands on
            <div role="group" aria-label="Lands on" style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {PAY_RULES.map((x) => <button key={x.id} type="button" className="sp-chip" aria-pressed={rule === x.id} onClick={() => pickRule(x.id)} style={{ height: 40 }}>{x.label}</button>)}
            </div>
            <span className="sp-help">{PAY_RULES.find((x) => x.id === rule).hint}{rule === 'last-working-day' ? ', as many salaries are paid' : ''}.</span>
          </div>
        )}
        <label className="sp-field">{rule === 'last-working-day' ? 'Month it is next expected' : rule === 'working-day-before' ? 'Its usual date' : income ? 'Next expected on' : 'Next due date'}
          <input className="sp-input" type="date" value={d.nextDue} onChange={(e) => setDraft({ ...d, nextDue: e.target.value })} style={{ paddingRight: 8 }} />
          <span className="sp-help">{picked || rule !== 'same' ? <>Next on <strong>{format(first, 'EEEE d MMM yyyy')}</strong>{moved ? ', moved from the date picked' : ''}.</> : `Leave empty for ${custom ? f.days : 30} days from today.`}</span>
        </label>
        <div className="sp-field">How long
          <Seg label="How long" value={d.howLong} onChange={(id) => setDraft({ ...d, howLong: id, endsOn: id === 'until' && !d.endsOn ? dayKey(nthOn(first, ruled, 11)) : d.endsOn })} options={HOW_LONG} />
          <span className="sp-help">{HOW_LONG.find((x) => x.id === d.howLong).hint}.</span>
          {d.howLong === 'times' && (
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
              <input className="sp-input" type="text" inputMode="numeric" aria-label="How many times" value={d.times} onChange={(e) => setDraft({ ...d, times: e.target.value.replace(/\D/g, '').slice(0, 3) })} style={{ width: 84, textAlign: 'center' }} />
              <span style={{ fontSize: 13, fontWeight: 500, color: '#37524E', marginRight: 4 }}>times</span>
              {[3, 6, 12, 24].map((n) => <button key={n} type="button" className="sp-chip" aria-pressed={times === n} onClick={() => setDraft({ ...d, times: String(n) })} style={{ height: 38, padding: '0 14px' }}>{n}</button>)}
            </div>
          )}
          {d.howLong === 'until' && (
            <input className="sp-input" type="date" aria-label="Last day" min={dayKey(first)} value={d.endsOn} onChange={(e) => setDraft({ ...d, endsOn: e.target.value })} style={{ paddingRight: 8 }} />
          )}
        </div>
        <div aria-label="Coming up" style={{ padding: 14, borderRadius: 20, background: '#F1F7F5', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div role="list" aria-label="Next dates" style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {coming.map((x, i) => (
              <span role="listitem" key={i} className="sp-badge" style={{ background: i === 0 ? '#0B3F38' : '#FFFFFF', color: i === 0 ? '#FFFFFF' : '#0A1F1C', border: i === 0 ? 0 : '1px solid #DCE8E5', height: 28 }}>{format(x, f.weeks ? 'EEE d MMM' : 'd MMM yy')}</span>
            ))}
            {(count === null || count > coming.length) && <span className="sp-badge" style={{ background: 'transparent', color: '#526663', height: 28 }}>{count === null ? '… and on' : `… ${count - coming.length} more`}</span>}
          </div>
          <span style={{ fontSize: 12.5, lineHeight: 1.45, color: '#37524E' }}>
            {problem ? <span style={{ color: '#9F3412', fontWeight: 600 }}>{problem}</span>
              : count ? <><strong>{count} time{count === 1 ? '' : 's'}</strong>, the last on {format(lastDate, 'EEE d MMM yyyy')}{amount > 0 ? <> · <strong className="sp-money">{m(amount * count)}</strong> in all</> : ''}.</>
                : <>Repeats {f.every} until you pause or end it{amount > 0 ? <> · about <strong className="sp-money">{m(amount * perMonthOf(f))}</strong> a month</> : ''}.</>}
          </span>
        </div>
        <label style={{ minHeight: 48, display: 'flex', alignItems: 'center', gap: 12, fontSize: 14, fontWeight: 500, cursor: 'pointer' }}>
          <input type="checkbox" checked={!!d.reminder} onChange={(e) => setDraft({ ...d, reminder: e.target.checked })} style={{ width: 22, height: 22, accentColor: '#0F766E' }} />
          {income ? "Remind me in the 3 days before it's expected" : "Remind me in the 3 days before it's due"}
        </label>
        {error && <Note tone="error">{error}</Note>}
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="sp-btn sp-btn-ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="sp-btn sp-btn-dark" disabled={!valid || busy} style={{ flex: 1 }}>{busy ? 'Saving…' : mode === 'edit' ? 'Save changes' : mode === 'suggest' ? 'Start tracking' : 'Add repeat'}</button>
        </div>
      </form>
    </Sheet>
  );
}

// Every time a repeat was paid or received, on a chart by date with the gaps
// between, the next dates it is expected on, and the list of them.
function RepeatHistory({ r, seen, m, ms, today, onLearn, working, onAmount, onNotThis, onVaries }) {
  const [all, setAll] = useState(false);
  const income = kindOf(r) === 'income';
  const verb = income ? 'Received' : 'Paid';
  const f = freqFor(r);
  const st = gapStats(seen.map((x) => x.date));
  const last = seen.length ? seen[seen.length - 1].date : null;
  const live = r.status === 'active';
  const coming = live && r.due ? [0, 1, 2, 3].map((k) => nthOn(r.due, r, k)).filter((x) => !last || x > last).slice(0, 2) : [];
  const shown = seen.slice(-24);
  const lead = seen.length - shown.length;
  const label = (x) => ({ label: format(x, 'EEE d MMM yyyy'), tick: format(x, 'd MMM'), year: format(x, 'yyyy') });
  const points = [
    ...shown.map((x, i) => ({ key: `p${x.date.getTime()}`, time: x.date.getTime(), amount: x.amount, gap: i ? differenceInCalendarDays(x.date, shown[i - 1].date) : lead ? differenceInCalendarDays(x.date, seen[lead - 1].date) : 0, ...label(x.date) })),
    ...coming.map((x, k) => ({ key: `e${k}`, time: x.getTime(), amount: Number(r.amount) || 0, expected: true, gap: k ? differenceInCalendarDays(x, coming[k - 1]) : last ? differenceInCalendarDays(x, last) : 0, ...label(x) })),
  ];
  const total = seen.reduce((a, x) => a + x.amount, 0);
  const each = seen.length ? total / seen.length : 0;
  // A gap the entries show that the schedule doesn't follow.
  const sched = f.days || (f.weeks ? f.weeks * 7 : f.months * 30.44);
  let tip = null;
  if (st && f.average && st.average !== f.days) tip = { text: `Your entries now come about every ${st.average} days; this repeat still uses ${f.days}.`, action: `Use ${st.average} days` };
  else if (st && !f.average && st.count >= 2 && Math.abs(st.average - sched) > Math.max(3, sched * 0.2)) tip = { text: `Your entries come about every ${st.average} days, not ${f.every}.`, action: 'Use the average gap' };
  // A steady gap a little off the calendar (a 28-day plan saved as monthly)
  // drifts a few days each time, so the date shown goes wrong.
  else if (st && !f.days && st.count >= 3 && st.high - st.low <= 3 && Math.abs(st.average - sched) >= 2) tip = { text: `Your entries come every ${st.average} days (${st.low === st.high ? 'every time' : `${st.low} to ${st.high}`}), not ${f.every}, so the next date drifts about ${Math.round(Math.abs(sched - st.average))} days each time.`, action: `Use ${st.average} days` };
  const rows = [...seen].reverse().map((x, i, arr) => ({ ...x, gap: i < arr.length - 1 ? differenceInCalendarDays(x.date, arr[i + 1].date) : null, as: x.loose ? [...new Set(x.entries.map((t) => String(t.description || '').trim()).filter((n) => n && n.toLowerCase() !== String(r.description || '').trim().toLowerCase()))].join(', ') : '' }));
  const looseCount = rows.filter((x) => x.loose).length;
  // A lasting price change, and what it usually is now when that isn't what the repeat says.
  const price = priceSteps(seen);
  const lastStep = price.steps.length ? price.steps[price.steps.length - 1] : null;
  const saved = Number(r.amount) || 0;
  const offNow = price.now && saved && Math.abs(price.now - saved) > Math.max(1, saved * 0.02) && seen.length >= 2;
  // An amount that moves with use (a meter-read bill): its range and usual
  // amount, in place of price changes.
  const usual = usualAmount(seen);
  const offUsual = !!(r.varies && usual && saved && Math.abs(usual.average - saved) > Math.max(1, saved * 0.03));
  // A price change is a step with steady amounts before it; amounts that
  // already swung before the latest one move with use.
  const before = seen.slice(-6, -1).map((x) => x.amount).filter((a) => a > 0);
  const moves = !r.varies && usual && usual.count >= 4 && usual.high / Math.max(1, usual.low) > 1.3 && before.length >= 3 && Math.max(...before) / Math.max(1, Math.min(...before)) > 1.15;
  const list = all ? rows : rows.slice(0, 5);
  return (
    <div className="sp-rise" aria-label={`${r.description} history`} style={{ marginTop: 2, padding: 14, borderRadius: 20, background: '#F7FAF9', border: '1px solid #E4EEEB', display: 'flex', flexDirection: 'column', gap: 12 }}>
      {seen.length === 0 ? (
        <span style={{ fontSize: 12.5, lineHeight: 1.5, color: '#526663' }}>No entries named "{r.description}" yet. When you record one with this name, it shows here by date{coming.length ? `, next to the next ${income ? 'expected' : 'due'} date` : ''}.</span>
      ) : (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6 }}>
            {[
              { k: verb, v: `${seen.length}×`, sub: `since ${format(seen[0].date, 'MMM yyyy')}` },
              { k: 'In all', v: ms(total), sub: `${ms(each)} each` },
              { k: 'Gap', v: st ? `${st.average} days` : '–', sub: st ? (st.low !== st.high ? `${st.low} to ${st.high} days` : st.gaps.slice(-8).length > st.count ? 'usually' : 'every time') : 'needs 2 entries' },
            ].map((t) => (
              <div key={t.k} style={{ padding: '9px 10px', borderRadius: 14, background: '#FFFFFF', border: '1px solid #E4EEEB', minWidth: 0 }}>
                <div style={{ fontSize: 10.5, fontWeight: 600, color: '#526663' }}>{t.k}</div>
                <strong className="sp-money" style={{ display: 'block', fontSize: 15, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{t.v}</strong>
                <div style={{ fontSize: 10.5, lineHeight: 1.3, color: '#526663' }}>{t.sub}</div>
              </div>
            ))}
          </div>
          <RepeatChart points={points} format={m} average={seen.length >= 2 ? each : null} color={SERIES[0]} verb={verb} label={`${r.description}: ${seen.length} ${income ? 'received' : 'paid'} by date${coming.length ? ', and the next expected' : ''}`} />
          <div aria-hidden="true" style={{ display: 'flex', flexWrap: 'wrap', gap: 12, fontSize: 11, color: '#526663' }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}><span style={{ width: 10, height: 10, borderRadius: 3, background: SERIES[0] }} />{verb}</span>
            {coming.length > 0 && <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}><span style={{ width: 10, height: 10, borderRadius: 3, border: `1.5px dashed ${SERIES[0]}`, background: 'repeating-linear-gradient(135deg, rgba(13,148,136,.45) 0 1.5px, rgba(13,148,136,.1) 1.5px 4px)' }} />Expected</span>}
            {seen.length >= 2 && <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}><span style={{ width: 14, borderTop: '1.5px dashed #6B807C' }} />Average amount</span>}
            <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}><strong style={{ fontSize: 10, color: '#37524E' }}>{st ? st.average : 30}d</strong>days between</span>
          </div>
          {tip && (
            <div style={{ padding: '10px 12px', borderRadius: 14, background: '#EEEAFB', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
              <span style={{ flex: '1 1 180px', fontSize: 12, lineHeight: 1.45, color: '#3B2E85', fontWeight: 500 }}>{tip.text}</span>
              <button type="button" className="sp-btn sp-btn-dark sp-btn-sm" disabled={working} onClick={() => onLearn(r, st.average)} style={{ height: 38 }}>{tip.action}</button>
            </div>
          )}
          {!tip && f.average && <span style={{ fontSize: 12, color: '#526663' }}>The gap is learnt from these entries each time you mark it {income ? 'received' : 'paid'}.</span>}
          {r.varies && usual && (
            <div role="note" aria-label="Amount changes each time" style={{ padding: '10px 12px', borderRadius: 14, background: '#E2F5F0', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
              <span style={{ flex: '1 1 180px', display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span style={{ fontSize: 12, lineHeight: 1.45, color: '#0B4F45', fontWeight: 500 }}>
                  Changes each time. Your last {usual.count}: {m(usual.low)} to {m(usual.high)}, about <strong className="sp-money">{m(usual.average)}</strong>. {offUsual ? `This repeat still counts ${m(saved)}.` : 'That is what this repeat counts.'}
                </span>
                <span aria-hidden="true" style={{ position: 'relative', height: 8, borderRadius: 4, background: '#C9E9E0' }}>
                  {[...seen].slice(-6).map((x, i) => <span key={i} style={{ position: 'absolute', top: 0, width: 8, height: 8, borderRadius: 4, background: '#0D9488', opacity: 0.55, left: `calc(${usual.high > usual.low ? ((x.amount - usual.low) / (usual.high - usual.low)) * 100 : 50}% - 4px)` }} />)}
                  <span style={{ position: 'absolute', top: -3, width: 3, height: 14, borderRadius: 2, background: '#0A1F1C', left: `calc(${usual.high > usual.low ? ((usual.average - usual.low) / (usual.high - usual.low)) * 100 : 50}% - 1.5px)` }} />
                </span>
              </span>
              {offUsual && <button type="button" className="sp-btn sp-btn-dark sp-btn-sm" disabled={working} onClick={() => onAmount(r, usual.average)} style={{ height: 38 }}>Use {m(usual.average)}</button>}
            </div>
          )}
          {moves && (
            <div style={{ padding: '10px 12px', borderRadius: 14, background: '#E2F5F0', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
              <span style={{ flex: '1 1 180px', fontSize: 12, lineHeight: 1.45, color: '#0B4F45', fontWeight: 500 }}>
                The amount changes each time: {m(usual.low)} to {m(usual.high)} over your last {usual.count}. If it's read from a meter (electricity, water), count it at about {m(usual.average)}.
              </span>
              <button type="button" className="sp-btn sp-btn-dark sp-btn-sm" disabled={working} onClick={() => onVaries(r, usual.average)} style={{ height: 38 }}>It changes each time</button>
            </div>
          )}
          {!r.varies && !moves && (lastStep || offNow) && (
            <div style={{ padding: '10px 12px', borderRadius: 14, background: '#FDF0D5', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
              <span style={{ flex: '1 1 180px', fontSize: 12, lineHeight: 1.45, color: '#6B4A12', fontWeight: 500 }}>
                {lastStep ? `Price changed: ${m(lastStep.from)} → ${m(lastStep.to)} from ${format(lastStep.date, 'd MMM yyyy')}. ` : ''}
                {offNow ? `Lately it's about ${m(price.now)}; this repeat still says ${m(saved)}.` : `This repeat already uses ${m(saved)}.`}
              </span>
              {offNow && <button type="button" className="sp-btn sp-btn-dark sp-btn-sm" disabled={working} onClick={() => onAmount(r, price.now)} style={{ height: 38 }}>Use {m(price.now)}</button>}
            </div>
          )}
          {looseCount > 0 && <span style={{ fontSize: 12, lineHeight: 1.45, color: '#526663' }}>{looseCount === 1 ? '1 entry is' : `${looseCount} entries are`} saved under another name, category or price. {looseCount === 1 ? 'It counts' : 'They count'} because a word of the name or a tag matches and the amount and date fit. If one isn't this, tap Not this one.</span>}
          <div role="list" aria-label={`${r.description} entries`} style={{ display: 'flex', flexDirection: 'column' }}>
            {list.map((x) => (
              <div role="listitem" key={x.date.getTime()} style={{ minHeight: 40, padding: x.as ? '6px 0' : 0, display: 'flex', alignItems: 'center', gap: 10, borderBottom: '1px solid #EAF1EF', fontSize: 12.5 }}>
                <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}>
                  <span style={{ color: '#0A1F1C', fontWeight: 500 }}>{format(x.date, 'EEE d MMM yyyy')}</span>
                  {x.as && <span style={{ fontSize: 11, lineHeight: 1.35, color: '#4B3A9E', overflowWrap: 'anywhere' }}>Saved as "{x.as}"</span>}
                  {x.loose && <button type="button" disabled={working} onClick={() => onNotThis(r, x.entries)} aria-label={`${format(x.date, 'd MMM yyyy')} is not ${r.description}`} style={{ alignSelf: 'flex-start', height: 26, padding: 0, background: 'none', fontSize: 11, fontWeight: 600, color: '#9F3412' }}>Not this one</button>}
                </span>
                {x.gap !== null && <span style={{ fontSize: 11, color: '#526663', whiteSpace: 'nowrap' }}>{x.gap} days after</span>}
                <strong className="sp-money" style={{ minWidth: 76, textAlign: 'right', whiteSpace: 'nowrap', color: income ? '#0B7A5C' : '#0A1F1C' }}>{income ? '+' : ''}{m(x.amount)}</strong>
              </div>
            ))}
          </div>
          {rows.length > 5 && (
            <button type="button" className="sp-btn sp-btn-ghost sp-btn-sm" onClick={() => setAll(!all)} aria-expanded={all} style={{ alignSelf: 'center', height: 38 }}>{all ? 'Show fewer' : `Show all ${rows.length}`}</button>
          )}
        </>
      )}
    </div>
  );
}
