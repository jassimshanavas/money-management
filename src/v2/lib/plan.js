import { addMonths, addWeeks, addDays, startOfDay, endOfMonth, differenceInCalendarMonths, differenceInCalendarDays, parseISO, format, getDaysInMonth } from 'date-fns';
import { storedDay, toDate } from './finance';
import { plainTags, lev } from './tags';

// A month's money plan: what's come in and gone out so far, what the things
// the person marked as repeating will still add, and how much the budgets
// leave room for. Savings = income expected - spending expected.
//
// Repeating items live in the existing recurringTransactions collection
// (description, category, amount, frequency, nextDue, reminder). Two optional
// fields are new and the classic screen ignores them: type ('income'; absent
// means spending) and sourceId (the entry it was marked from).
//
// dayRule (also new, and optional) says which day of the month an item lands
// on: 'last-working-day' (the last Monday to Friday, as many salaries are
// paid) or 'working-day-before' (the day in payDay, or the Friday before it
// when that is a weekend). nextDue is always saved as the real date, so the
// classic screen still shows the right day.
//
// A repeat can also come every so many days (everyDays, such as 28 for a
// phone recharge), or about every so many days, learnt from its entries
// (gapRule: 'average', for a gas refill or a power bill whose date moves).
// frequency then keeps the nearest standard value, so the classic screen
// still shows something sensible.
//
// A repeat can also be paused (paused: true, pausedOn) or have an end:
// endsOn is the last day it can land on, so it has ended once its next date
// is after that; stoppedOn says the person ended it early. The classic screen
// ignores these fields too.

export const FREQS = [
  { id: 'monthly', label: 'Monthly', short: 'Monthly', every: 'every month', months: 1 },
  { id: 'bimonthly', label: 'Every 2 months', short: '2 months', every: 'every 2 months', months: 2 },
  { id: 'quarterly', label: 'Every 3 months', short: '3 months', every: 'every 3 months', months: 3 },
  { id: 'halfyearly', label: 'Every 6 months', short: '6 months', every: 'every 6 months', months: 6 },
  { id: 'yearly', label: 'Yearly', short: 'Yearly', every: 'every year', months: 12 },
  { id: 'weekly', label: 'Weekly', short: 'Weekly', every: 'every week', weeks: 1 },
];
const BY_ID = Object.fromEntries(FREQS.map((f) => [f.id, f]));
export const freqOf = (id) => BY_ID[id] || BY_ID.monthly;
// A gap in days, as a frequency.
export const daysFreq = (n, average = false) => ({ id: average ? 'average' : 'days', days: n, average, label: average ? `About every ${n} days` : `Every ${n} days`, short: `${n} days`, every: average ? `about every ${n} days` : `every ${n} days` });
export const daysOf = (r) => { const n = Math.round(Number(r && r.everyDays)); return n >= 2 && n <= 400 ? n : null; };
// An item's frequency: its own gap in days when it has one.
export function freqFor(r) {
  const n = daysOf(r);
  return n ? daysFreq(n, r.gapRule === 'average') : freqOf(r && r.frequency);
}
// The standard frequency nearest a gap in days (saved as frequency).
export const nearestFreqId = (n) => (n <= 10 ? 'weekly' : n <= 45 ? 'monthly' : n <= 75 ? 'bimonthly' : n <= 135 ? 'quarterly' : n <= 270 ? 'halfyearly' : 'yearly');
export const perMonth = (f) => (f.days ? 30.4375 / f.days : f.weeks ? 52 / 12 / f.weeks : 1 / f.months);
export const step = (date, f, n = 1) => (f.days ? addDays(date, n * f.days) : f.weeks ? addWeeks(date, n * f.weeks) : addMonths(date, n * f.months));
export const kindOf = (r) => (r && r.type === 'income' ? 'income' : 'expense');
export const norm = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
export const dayKey = (d) => format(d, 'yyyy-MM-dd');

// Which day of the month a repeat lands on. Holidays aren't known, so a
// working day is Monday to Friday.
export const PAY_RULES = [
  { id: 'same', label: 'Same date', hint: 'On the same date every time' },
  { id: 'last-working-day', label: 'Last working day', hint: 'The last weekday (Mon–Fri) of the month' },
  { id: 'working-day-before', label: 'Working day before', hint: 'On its date, or the Friday before when that is a weekend' },
];
export const ruleOf = (r) => { const f = r ? freqFor(r) : null; return f && f.months && PAY_RULES.some((x) => x.id === r.dayRule) ? r.dayRule : 'same'; };
export const ruleLabel = (r) => PAY_RULES.find((x) => x.id === ruleOf(r)).label;
const isWeekend = (d) => d.getDay() === 0 || d.getDay() === 6;
const weekdayOnOrBefore = (d) => { let x = startOfDay(d); while (isWeekend(x)) x = addDays(x, -1); return x; };
export const lastWorkingDay = (d) => weekdayOnOrBefore(endOfMonth(d));
// The day an item lands on in the month of `d`, by its rule.
export function onRule(d, r) {
  if (!d) return d;
  const rule = ruleOf(r);
  if (rule === 'last-working-day') return lastWorkingDay(d);
  if (rule === 'working-day-before') {
    const want = Math.max(1, Math.min(31, Number(r.payDay) || d.getDate()));
    return weekdayOnOrBefore(new Date(d.getFullYear(), d.getMonth(), Math.min(want, getDaysInMonth(d))));
  }
  return d;
}
// The occurrence n steps after `date` (an occurrence of r), by r's rule.
export const stepOn = (date, r, n = 1) => onRule(step(date, freqFor(r), n), r);
// A repeat's state: 'active', 'paused' (no dates until it is resumed) or
// 'ended' (its next date is after its last day).
const dayOnly = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? parseISO(v) : null);
export const endOf = (r) => (r ? dayOnly(r.endsOn) : null);
export function statusOf(r) {
  if (!r) return 'ended';
  if (r.paused) return 'paused';
  const end = endOf(r);
  const due = storedDay(r.nextDue);
  return end && due && startOfDay(due) > end ? 'ended' : 'active';
}
export const isLive = (r) => statusOf(r) === 'active';
export const liveRepeats = (list) => (list || []).filter((r) => r && isLive(r));
// The date k occurrences after `first` (k = 0 is `first`), counted from
// `first` itself so a 31st doesn't drift to the 28th.
export const nthOn = (first, r, k) => (k === 0 ? startOfDay(first) : stepOn(startOfDay(first), r, k));
// How many dates are left from `first` up to the item's last day (null when
// it has no end).
export function timesLeft(r, first) {
  const end = endOf(r);
  if (!end || !first) return null;
  let n = 0;
  while (n < 600 && nthOn(first, r, n) <= end) n++;
  return n;
}
// The first date on or after `from`, going on from the item's saved date:
// where a paused or ended item picks up again.
export function resumeFrom(r, from) {
  const due = storedDay(r && r.nextDue);
  const start = startOfDay(from);
  if (!due) return start;
  const d = startOfDay(due);
  return d >= start ? d : nextFrom(d, freqFor(r), start, r);
}

// The entries recorded for a repeat, by day, oldest first:
// [{ date, amount, entries, loose }].
// Entries saved under its name (or the entry it was made from) always count.
// Others count too (marked loose) when they are clearly the same thing saved
// another way: they share a word of its name or one of the tags its own
// entries carry, no other saved repeat fits them better, there's no entry for
// it within a third of a gap, and
//  - the category matches and the amount is within 4% of its amount, of what
//    it usually is, or of the payment before or after, or
//  - the category matches, the amount is within 30% of the payment before or
//    after (a price change, ₹375 to ₹399) and it came when one was due, or
//  - the amount matches closely and it came when one was due, under another
//    category.
// Entries the person said aren't this one (notIds) never count.
// opts.tagsOf gives an entry's tag keys (merged spellings as one).
export function entriesOf(r, transactions, others = [], opts = {}) {
  if (!r || (!norm(r.description) && r.sourceId == null)) return [];
  const kind = kindOf(r);
  const skip = new Set(Array.isArray(r.notIds) ? r.notIds.map(String) : []);
  const tagsOf = typeof opts.tagsOf === 'function' ? opts.tagsOf : plainTags;
  const own = (t) => (r.sourceId != null && String(t.id) === String(r.sourceId)) || sameName(t.description, r.description);
  const pool = (transactions || []).filter((t) => t && !skip.has(String(t.id)) && !t.isEmiConverted && !NOT_A_REPEAT.test(t.tag || '') && (kind === 'income' ? isIncome(t) : isSpend(t)) && whenOf(t));
  const byDay = new Map();
  const add = (t, loose) => {
    const day = startOfDay(whenOf(t));
    const k = day.getTime();
    const at = byDay.get(k) || { date: day, amount: 0, entries: [], loose: false };
    at.amount += Number(t.amount) || 0;
    at.entries.push(t);
    at.loose = at.loose || loose;
    byDay.set(k, at);
  };
  const named = pool.filter(own);
  named.forEach((t) => add(t, false));
  // What it is: the words of its name, words most of its own entries share,
  // and the tags they carry (not ones that only say what kind of payment).
  const words = new Set(keyWords(r.description));
  if (named.length >= 2) {
    const n = {};
    named.forEach((t) => keyWords(t.description).forEach((w) => { n[w] = (n[w] || 0) + 1; }));
    Object.entries(n).forEach(([w, c]) => { if (c >= named.length / 2) words.add(w); });
  }
  const tagCount = {};
  named.forEach((t) => tagsOf(t).forEach((k) => { tagCount[k] = (tagCount[k] || 0) + 1; }));
  const plain = new Set([norm(r.category), ...FILLER]);
  const sig = new Set(Object.keys(tagCount).filter((k) => !plain.has(k) && !k.split(' ').every((w) => plain.has(w)) && tagCount[k] >= Math.max(1, named.length * 0.4)));
  const sorted = named.map((t) => Number(t.amount) || 0).sort((a, b) => a - b);
  const refs = [Number(r.amount) || 0, sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0].filter((a) => a > 0);
  if (!(words.size || sig.size) || !refs.length || !r.category) return [...byDay.values()].sort((a, b) => a.date - b.date);
  const f = freqFor(r);
  const span = f.days || (f.weeks ? f.weeks * 7 : f.months * 30.44);
  const near = Math.max(2, Math.round(span * 0.3));
  const rest = (others || []).filter((o) => o && o !== r && (o.id == null || o.id !== r.id) && kindOf(o) === kind);
  const theirs = (t) => rest.some((o) => (o.sourceId != null && String(t.id) === String(o.sourceId)) || sameName(t.description, o.description));
  const restWords = rest.map((o) => new Set(keyWords(o.description))).filter((x) => x.size);
  const fitsBetter = (tw) => restWords.some((ow) => {
    let a = 0;
    let b = 0;
    tw.forEach((w) => { if (ow.has(w)) a += 1; if (words.has(w)) b += 1; });
    return a > b;
  });
  const close = (x, a) => Math.abs(x - a) <= Math.max(1, a * 0.04);
  const amountOf = (day) => (day.entries.length === 1 ? Number(day.entries[0].amount) || 0 : day.amount);
  // The usual gap between its entries (from them when they show one).
  const gapNow = () => {
    const ds = [...byDay.values()].map((x) => x.date).sort((a, b) => a - b);
    const gs = ds.slice(1).map((d, i) => differenceInCalendarDays(d, ds[i])).filter((g) => g >= span * 0.5 && g <= span * 1.6).sort((a, b) => a - b);
    return gs.length ? gs[Math.floor((gs.length - 1) / 2)] : span;
  };
  pool
    .filter((t) => (Number(t.amount) || 0) > 0 && !own(t))
    .map((t) => {
      const tw = keyWords(t.description);
      const wordHit = tw.some((w) => words.has(w));
      const tagHit = sig.size > 0 && tagsOf(t).some((k) => sig.has(k));
      return wordHit || tagHit ? { t, tw, wordHit, when: whenOf(t) } : null;
    })
    .filter((x) => x && !theirs(x.t) && !fitsBetter(x.tw))
    .sort((a, b) => a.when - b.when)
    .forEach(({ t, wordHit, when }) => {
      const day = startOfDay(when);
      const days = [...byDay.values()];
      if (days.some((x) => Math.abs(differenceInCalendarDays(x.date, day)) < near)) return;
      const amt = Number(t.amount) || 0;
      let prev = null;
      let next = null;
      days.forEach((x) => {
        if (x.date < day && (!prev || x.date > prev.date)) prev = x;
        if (x.date > day && (!next || x.date < next.date)) next = x;
      });
      const g = gapNow();
      const slack = Math.max(3, Math.round(g * 0.15));
      const onTime = (prev && Math.abs(differenceInCalendarDays(day, prev.date) - g) <= slack) || (next && Math.abs(differenceInCalendarDays(next.date, day) - g) <= slack);
      const sides = [prev, next].filter(Boolean).map(amountOf).filter((a) => a > 0);
      const strict = [...refs, ...sides].some((a) => close(amt, a));
      const moved = sides.some((a) => amt >= a * 0.7 && amt <= a * 1.3);
      const sameCat = t.category === r.category;
      // A bill whose amount changes with use (a meter reading): on time and
      // in its usual range is enough.
      const usual = r.varies && onTime && (sameCat || wordHit) && refs.some((a) => amt >= a * 0.4 && amt <= a * 2.5);
      if ((sameCat && strict) || (sameCat && moved && onTime) || (strict && onTime && wordHit) || usual) add(t, true);
    });
  return [...byDay.values()].sort((a, b) => a.date - b.date);
}
// How the amount changed over the entries: each lasting change (one that
// isn't undone at the next entry), and what it usually is now.
export function priceSteps(seen) {
  const list = (seen || []).filter((x) => x && x.amount > 0);
  if (list.length < 2) return { steps: [], now: list.length ? list[list.length - 1].amount : null };
  const same = (a, b) => Math.abs(a - b) <= Math.max(1, b * 0.02);
  const steps = [];
  let level = list[0].amount;
  for (let i = 1; i < list.length; i++) {
    const a = list[i].amount;
    if (same(a, level)) continue;
    const after = list[i + 1];
    if (after && same(after.amount, level)) continue;
    if (after && !same(after.amount, a) && !(Math.abs(after.amount - a) <= a * 0.05)) continue;
    steps.push({ date: list[i].date, from: level, to: a });
    level = a;
  }
  const last = list.slice(-3).map((x) => x.amount).sort((a, b) => a - b);
  return { steps, now: last[Math.floor(last.length / 2)] };
}
// Where a repeat really is: its saved date, moved on past each date that an
// entry already paid. An entry pays the date it's near (from a quarter of the
// gap before it to three quarters after, and not in the future); each entry
// pays one date, and none from before the last Mark paid (lastPaid) counts,
// since that was moved on already. One that comes about every so many days
// goes on from the day it came. Read only: Mark paid is what saves a date.
// `seen` is entriesOf(r, ...). Returns { due, paid: [{ date, by }] }.
export function settleDue(r, seen, now = new Date()) {
  const stored = storedDay(r && r.nextDue);
  if (!stored || (r && r.paused)) return { due: stored ? startOfDay(stored) : null, paid: [] };
  const f = freqFor(r);
  const span = f.days || (f.weeks ? f.weeks * 7 : f.months * 30.44);
  const today = startOfDay(now);
  const marked = typeof r.lastPaid === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.lastPaid) ? parseISO(r.lastPaid) : null;
  const pool = (seen || []).filter((x) => x && x.date <= today && (!marked || x.date > marked));
  const stop = endOf(r);
  const used = new Set();
  const paid = [];
  let d = startOfDay(stored);
  for (let k = 0; k < 60 && pool.length && (!stop || d <= stop); k++) {
    const lo = addDays(d, -Math.round(span * 0.25));
    const hi = addDays(d, Math.round(span * 0.75));
    const hit = pool.find((x) => !used.has(x) && x.date >= lo && x.date <= hi);
    if (!hit) break;
    used.add(hit);
    paid.push({ date: d, by: hit });
    d = f.average ? addDays(hit.date, f.days) : stepOn(d, r, 1);
  }
  return { due: d, paid };
}
// The date a repeat is next due once its recorded entries are counted.
export const dueOf = (r, transactions, others = [], now = new Date()) => settleDue(r, entriesOf(r, transactions, others), now).due;

// The gaps in days between dates (oldest first), and their average over the
// last eight. A gap far longer than usual (a time not recorded) is left out
// of the average.
export function gapStats(dates) {
  const gaps = (dates || []).slice(1).map((d, i) => differenceInCalendarDays(d, dates[i])).filter((g) => g > 0);
  if (!gaps.length) return null;
  const recent = gaps.slice(-8);
  const mid = [...recent].sort((a, b) => a - b)[Math.floor((recent.length - 1) / 2)];
  const kept = recent.filter((g) => g <= mid * 1.8);
  const use = kept.length ? kept : recent;
  return { gaps, average: Math.round(use.reduce((a, g) => a + g, 0) / use.length), low: Math.min(...use), high: Math.max(...use), count: use.length };
}

// A rule the dates themselves show: every one on its month's last working day.
export const ruleFromDates = (dates) => (dates.length >= 2 && dates.every((d) => d && differenceInCalendarDays(lastWorkingDay(d), d) === 0) ? 'last-working-day' : null);
// A name without month names and numbers, so "November salary" and
// "Salary 12/2026" both read as "salary".
const MONTHS = /\b(jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|june?|july?|aug(ust)?|sep(t(ember)?)?|oct(ober)?|nov(ember)?|dec(ember)?)\b/g;
export const looseName = (s) => norm(s).replace(MONTHS, ' ').replace(/[\d/.,#:-]+/g, ' ').replace(/\s+/g, ' ').trim();
// "November salary" -> "Salary": the name a repeat is saved under.
export const seriesName = (s) => {
  const loose = looseName(s);
  const raw = String(s || '').trim();
  return loose && loose !== norm(raw) ? loose.charAt(0).toUpperCase() + loose.slice(1) : raw;
};
// The words of a name that say what it is for, leaving out ones that only say
// what kind of payment it is ("bill", "subscription") or whose ("me").
const FILLER = new Set(['bill', 'bills', 'sub', 'subs', 'subscription', 'subscriptions', 'recharge', 'payment', 'pay', 'paid', 'renewal', 'renew', 'monthly', 'yearly', 'annual', 'plan', 'fee', 'fees', 'charge', 'charges', 'for', 'the', 'of', 'to', 'and', 'my', 'me', 'mine', 'new', 'online', 'auto', 'autopay']);
export const keyWords = (s) => [...new Set(norm(s).replace(/(\p{L})-(\p{L})/gu, '$1$2').replace(MONTHS, ' ').replace(/[^\p{L} ]+/gu, ' ').split(' ').filter((w) => w.length >= 2 && !FILLER.has(w)))];
const sameName = (a, b) => {
  if (!norm(a) || !norm(b)) return false;
  if (norm(a) === norm(b)) return true;
  const la = looseName(a);
  return la.length >= 3 && la === looseName(b);
};

// Entries count the way the rest of the app counts them (calculateTotals and
// getCategoryTotals): transfers are left out, apart from interest paid on one.
const whenOf = (t) => {
  if (!t || !t.date) return null;
  const d = typeof t.date === 'string' ? parseISO(t.date) : toDate(t.date);
  return d && !Number.isNaN(d.getTime()) ? d : null;
};
const isSpend = (t) => t.type === 'expense' && (!t.isTransfer || t.transferType === 'interest');
const isIncome = (t) => t.type === 'income' && !t.isTransfer;
const categoryOf = (t) => (t.isTransfer ? (t.transferType === 'interest' ? 'Interest' : 'Transfer') : t.category);
const NOT_A_REPEAT = /^(bill-payment|emi-)/;

// The occurrences of a series anchored on `anchor` that fall in [start, end].
// With the item `r`, each lands on the day its rule gives.
export function occurrencesIn(anchor, f, start, end, r) {
  const out = [];
  const a = startOfDay(anchor);
  let n = f.days ? Math.floor(differenceInCalendarDays(start, a) / f.days) - 1
    : f.weeks ? Math.floor(differenceInCalendarDays(start, a) / (7 * f.weeks)) - 1
      : Math.floor(differenceInCalendarMonths(start, a) / f.months) - 2;
  for (let guard = 0; guard < 80; guard++, n++) {
    const nominal = step(a, f, n);
    if (nominal > addDays(end, 31)) break;
    const d = onRule(nominal, r);
    if (d >= start && d <= end && !out.some((x) => x.getTime() === d.getTime())) out.push(d);
  }
  return out;
}

// What a bill whose amount changes each time usually comes to, from its
// last six (or fewer) payments: the range and the average.
export function usualAmount(seen) {
  const list = (seen || []).map((x) => Number(x && x.amount) || 0).filter((a) => a > 0).slice(-6);
  if (list.length < 2) return null;
  const average = list.reduce((a, v) => a + v, 0) / list.length;
  return { count: list.length, low: Math.min(...list), high: Math.max(...list), average: Math.round(average), last: list[list.length - 1] };
}

// Month by month, what the saved repeats took and what they still will: the
// entries recorded for each in that month (paid), and its dates from the next
// one due (to come). A date already gone by and not paid shows in the current
// month, as late. Past months count only what was paid, and a repeat with
// nothing in a month is left out of it, so a refill every 6 or 7 weeks is
// in the months it lands in, at its full price.
// `repeats` carry their settled `due` and `status`; `history` maps id → the
// days entriesOf found.
export function repeatMonths({ repeats = [], history = {}, kind = 'expense', now = new Date(), back = 11, ahead = 6 } = {}) {
  const today = startOfDay(now);
  const here = new Date(today.getFullYear(), today.getMonth(), 1);
  const keyOf = (d) => format(d, 'yyyy-MM');
  const last = endOfMonth(addMonths(here, ahead));
  const months = new Map();
  const slot = (key, r) => {
    if (!months.has(key)) months.set(key, new Map());
    const m = months.get(key);
    if (!m.has(r.id)) m.set(r.id, { r, id: r.id, name: r.description || r.category || 'Repeat', paid: 0, due: 0, late: false, payments: [], dates: [] });
    return m.get(r.id);
  };
  let first = here;
  (repeats || []).forEach((r) => {
    if (!r || kindOf(r) !== kind) return;
    (history[r.id] || []).forEach((x) => {
      const d = x && x.date ? startOfDay(x.date) : null;
      const amount = Number(x && x.amount) || 0;
      if (!d || amount <= 0 || d > last) return;
      if (d < first) first = new Date(d.getFullYear(), d.getMonth(), 1);
      const it = slot(keyOf(d), r);
      it.paid += amount;
      it.payments.push({ date: d, amount });
    });
    const amount = Number(r.amount) || 0;
    if (r.status !== 'active' || !r.due || amount <= 0) return;
    const stop = endOf(r);
    const start = startOfDay(r.due);
    for (let k = 0; k < 400; k++) {
      const d = k ? stepOn(start, r, k) : start;
      if (d > last || (stop && d > stop)) break;
      if (d < today) {
        // Only the one due first counts as late, as in the list below.
        if (k) continue;
        const it = slot(keyOf(today), r);
        it.due += amount; it.late = true; it.dates.push(d);
        continue;
      }
      const it = slot(keyOf(d), r);
      it.due += amount;
      it.dates.push(d);
    }
  });
  const from = addMonths(here, -back) > first ? addMonths(here, -back) : first;
  const out = [];
  for (let d = from; d <= last; d = addMonths(d, 1)) {
    const key = keyOf(d);
    const items = [...(months.get(key) || new Map()).values()]
      .map((it) => ({ ...it, total: it.paid + it.due }))
      .filter((it) => it.total > 0)
      .sort((a, b) => b.total - a.total);
    const paid = items.reduce((a, it) => a + it.paid, 0);
    const due = items.reduce((a, it) => a + it.due, 0);
    const current = key === keyOf(here);
    out.push({ key, start: d, label: format(d, 'MMM'), long: format(d, 'MMMM yyyy'), current, past: d < here, future: d > here, items, paid, due, total: paid + due });
  }
  return out;
}

// The date an item lands on by its rule near `base`: the closest one that
// isn't before `from`. So a salary saved as due 1 Jan becomes 31 Dec, the
// last working day just before it, while that is still to come.
export function nearestOnRule(base, r, from) {
  const b = startOfDay(base);
  const start = startOfDay(from);
  const near = [-1, 0, 1].map((k) => onRule(addMonths(b, k), r)).filter((d) => d >= start);
  if (!near.length) return nextFrom(b, freqFor(r), start, r);
  return near.sort((x, y) => Math.abs(x - b) - Math.abs(y - b))[0];
}

// The first occurrence on or after `from` (by the rule of `r`, if given).
export function nextFrom(anchor, f, from, r) {
  const d = startOfDay(anchor);
  const target = startOfDay(from);
  const at = (k) => onRule(step(d, f, k), r);
  let n = 0;
  while (at(n) < target && n < 2000) n++;
  while (n > 0 && at(n - 1) >= target) n--;
  return at(n);
}

// Card EMI instalments post on the statement day, as on the Loans screen.
export function emiPostingDate(loan, entry) {
  if (!loan || !loan.statementDate) return toDate(entry.emiDate);
  const base = new Date(loan.statementDate);
  if (Number.isNaN(base.getTime())) return toDate(entry.emiDate);
  const d = new Date(base);
  d.setMonth(d.getMonth() + Math.max(0, Number(entry.month || 1) - 1));
  return d;
}

export function monthPlan({ transactions = [], recurring = [], emiLoans = [], budgets = {}, categories = [], year, month, now = new Date() }) {
  const start = new Date(year, month, 1);
  const end = endOfMonth(start);
  const today = startOfDay(now);
  const isCurrent = now.getFullYear() === year && now.getMonth() === month;
  const isPast = end < today;
  const incomeCats = new Set(categories.filter((c) => c && c.type === 'income').map((c) => c.name));

  const inMonth = [];
  (transactions || []).forEach((t) => {
    if (!t) return;
    const d = whenOf(t);
    if (d && d >= start && d <= end) inMonth.push({ t, d });
  });
  inMonth.sort((a, b) => a.d - b.d);

  const spentBy = {};
  let spent = 0;
  let received = 0;
  inMonth.forEach(({ t }) => {
    const amount = Number(t.amount) || 0;
    if (isSpend(t)) { spent += amount; const c = categoryOf(t); spentBy[c] = (spentBy[c] || 0) + amount; }
    else if (isIncome(t)) received += amount;
  });

  // Repeating items and their occurrences this month.
  // A paused item adds nothing; one with an end adds nothing after it.
  const items = (recurring || []).filter((r) => r && (Number(r.amount) || 0) > 0 && !r.paused).map((r) => {
    const f = freqFor(r);
    const due = storedDay(r.nextDue);
    const anchor = due ? startOfDay(due) : null;
    const stop = endOf(r);
    const dates = (anchor ? occurrencesIn(anchor, f, start, end, r) : (f.months === 1 ? [null] : [])).filter((d) => !stop || !d || d <= stop);
    return { r, f, kind: kindOf(r), amount: Number(r.amount) || 0, anchor, dates, matched: [] };
  });

  // Entries already recorded for an item: same name (or the entry it was
  // marked from) first, then same category and an amount within 10%.
  const used = new Set();
  const pool = (kind) => inMonth.filter(({ t }) => !used.has(t) && (kind === 'income' ? isIncome(t) : isSpend(t)) && !NOT_A_REPEAT.test(t.tag || ''));
  const take = (it, test) => {
    if (it.matched.length >= it.dates.length) return;
    pool(it.kind).forEach(({ t, d }) => {
      if (it.matched.length >= it.dates.length || !test(t)) return;
      used.add(t); it.matched.push({ t, d });
    });
  };
  items.forEach((it) => take(it, (t) => (it.r.sourceId && String(t.id) === String(it.r.sourceId)) || sameName(t.description, it.r.description)));
  items.forEach((it) => take(it, (t) => t.category === it.r.category && Math.abs((Number(t.amount) || 0) - it.amount) <= Math.max(1, it.amount * 0.1)));

  const events = [];
  const fixedBy = {};
  let fixed = 0;
  let coming = 0;
  items.forEach((it) => {
    // Occurrences before the saved due date were settled earlier (Mark paid);
    // recorded entries cover those first, then the ones still due.
    const settled = it.dates.filter((d) => d && it.anchor && d < it.anchor).length;
    let spare = Math.max(0, it.matched.length - settled);
    let doneLeft = Math.min(settled, it.matched.length);
    it.dates.forEach((d, i) => {
      const before = d && it.anchor && d < it.anchor;
      let status;
      if (before) { status = doneLeft > 0 ? 'recorded' : 'paid'; if (doneLeft > 0) doneLeft--; }
      else if (spare > 0) { status = 'recorded'; spare--; }
      else status = isPast || (d && d < today) ? 'late' : 'upcoming';
      const left = status === 'upcoming' || status === 'late' ? it.amount : 0;
      if (left) {
        if (it.kind === 'income') coming += left;
        else { fixed += left; fixedBy[it.r.category] = (fixedBy[it.r.category] || 0) + left; }
      }
      events.push({ key: `${it.r.id}-${i}`, id: it.r.id, kind: it.kind, name: it.r.description || it.r.category, category: it.r.category, amount: it.amount, date: d, status, freq: it.f, left, source: 'repeat' });
    });
  });

  // Card EMI instalments not posted yet. Posted ones are already entries.
  (emiLoans || []).forEach((loan) => {
    if (!loan || loan.status !== 'active') return;
    (loan.schedule || []).forEach((e) => {
      if (!e || e.status === 'paid') return;
      const d = emiPostingDate(loan, e);
      if (!d || d < start || d > end) return;
      const principal = (Number(e.principalAmount) || 0) + (Number(e.igstOnInterest) || 0);
      const interest = Number(e.interestAmount) || 0;
      const total = Number(e.totalPayable) || principal + interest;
      fixed += total;
      fixedBy.Bills = (fixedBy.Bills || 0) + (total - interest);
      if (interest) fixedBy.Interest = (fixedBy.Interest || 0) + interest;
      events.push({ key: `emi-${loan.id}-${e.month}`, id: loan.id, kind: 'expense', name: `${loan.transactionDescription || 'Card'} EMI`, category: 'Bills', amount: total, date: startOfDay(d), status: d < today ? 'late' : 'upcoming', left: total, source: 'emi', sub: `${e.month} of ${loan.tenureMonths}` });
    });
  });
  events.sort((a, b) => (a.date ? a.date.getTime() : 0) - (b.date ? b.date.getTime() : 0));

  // Category by category: a budget is the expected spend unless what's spent
  // plus what's fixed to come is already more.
  const names = new Set([...Object.keys(spentBy), ...Object.keys(fixedBy)]);
  Object.entries(budgets || {}).forEach(([name, v]) => { if (Number(v) > 0 && !incomeCats.has(name)) names.add(name); });
  let budgetLeft = 0;
  const cats = [...names].map((name) => {
    const budget = incomeCats.has(name) ? 0 : Number(budgets[name]) || 0;
    const actual = spentBy[name] || 0;
    const fix = fixedBy[name] || 0;
    const room = budget > 0 ? Math.max(0, budget - actual - fix) : 0;
    budgetLeft += room;
    return { name, budget, spent: actual, fixed: fix, room, expected: actual + fix + room, over: budget > 0 && actual + fix > budget + 0.005 };
  }).filter((c) => c.expected > 0).sort((a, b) => b.expected - a.expected);

  const spending = { spent, fixed, budgetLeft, total: spent + fixed + budgetLeft };
  const income = { received, coming, total: received + coming };
  const savings = income.total - spending.total;
  return {
    year, month, start, end, isCurrent, isPast, today: isCurrent ? now.getDate() : null,
    label: format(start, 'MMMM'), long: format(start, 'MMMM yyyy'),
    income, spending, savings, rate: income.total > 0 ? savings / income.total : null,
    cats, events,
    marked: { income: items.filter((x) => x.kind === 'income').length, expense: items.filter((x) => x.kind === 'expense').length },
    unbudgeted: cats.filter((c) => !c.budget),
  };
}

// What usually goes to spending categories that have no budget, from the last
// three full months: a caution, as budgets are what the plan counts on.
export function usualUnbudgeted({ transactions = [], budgets = {}, categories = [], now = new Date() }) {
  const incomeCats = new Set(categories.filter((c) => c && c.type === 'income').map((c) => c.name));
  const first = new Date(now.getFullYear(), now.getMonth() - 3, 1);
  const last = new Date(now.getFullYear(), now.getMonth(), 1);
  const by = {};
  (transactions || []).forEach((t) => {
    if (!t || !isSpend(t)) return;
    const d = whenOf(t);
    if (!d || d < first || d >= last) return;
    const c = categoryOf(t);
    if (incomeCats.has(c) || Number(budgets[c]) > 0) return;
    by[c] = (by[c] || 0) + (Number(t.amount) || 0) / 3;
  });
  return { total: Object.values(by).reduce((a, b) => a + b, 0), by };
}

// Entries that look like they repeat but aren't marked: the same name about a
// week, a month (or two, three, six) or a year apart, at a similar amount, and
// seen lately. They are only suggestions: the person sets one up or says it
// isn't a repeat (`dismissed` holds those keys). Each comes with what it was
// found from: the dates and amounts seen. Seen only twice, or at amounts that
// differ a lot, it may be chance (`sure: false`).
const GAPS = [
  { f: 'weekly', lo: 6, hi: 8 },
  { f: 'monthly', lo: 25, hi: 35 },
  { f: 'bimonthly', lo: 55, hi: 66 },
  { f: 'quarterly', lo: 85, hi: 97 },
  { f: 'halfyearly', lo: 170, hi: 195 },
  { f: 'yearly', lo: 350, hi: 380 },
];
export const repeatKey = (kind, description) => `${kind === 'income' ? 'income' : 'expense'}|${looseName(description) || norm(description)}`;
// Entries are grouped by the words that say what they are, in any order and
// leaving out ones like "recharge" ("Vi umma", "Umma vi recharge" are one);
// a name of only such words is grouped by itself.
const groupName = (s, fix) => { const w = [...new Set(keyWords(s).map((x) => (fix ? fix(x) : x)))].sort(); return w.length ? w.join(' ') : looseName(s) || norm(s); };
// A word typed one letter off one used far more often ("salaray", "tat" for
// salary, tata) is read as that one, so a typo doesn't split a repeat.
function typoFixer(transactions) {
  const freq = new Map();
  (transactions || []).forEach((t) => { if (t && t.description) keyWords(t.description).forEach((w) => freq.set(w, (freq.get(w) || 0) + 1)); });
  const common = [...freq.entries()].filter(([w, c]) => c >= 3 && w.length >= 3 && !/\d/.test(w)).sort((a, b) => b[1] - a[1]);
  const memo = new Map();
  return (w) => {
    if (memo.has(w)) return memo.get(w);
    const c = freq.get(w) || 0;
    const hit = w.length >= 3 && !/\d/.test(w) ? common.find(([v, n]) => v !== w && n >= Math.max(3, c * 2) && Math.min(v.length, w.length) >= 3 && lev(v, w) === 1) : null;
    const out = hit ? hit[0] : w;
    memo.set(w, out);
    return out;
  };
}
export function suggestRepeats({ transactions = [], recurring = [], dismissed = [], now = new Date(), limit = 4 }) {
  const saved = (recurring || []).filter(Boolean);
  const fix = typoFixer(transactions);
  const known = new Set([...saved.map((r) => repeatKey(kindOf(r), r.description)), ...saved.map((r) => `${kindOf(r)}|${groupName(r.description)}`), ...saved.map((r) => `${kindOf(r)}|${groupName(r.description, fix)}`)]);
  const hidden = new Set(dismissed || []);
  const since = addMonths(now, -14);
  // Entries a saved repeat already counts, under its name or another.
  const claimed = new Set();
  (recurring || []).filter(Boolean).forEach((r) => entriesOf(r, transactions, recurring).forEach((x) => x.entries.forEach((t) => claimed.add(t))));
  const groups = {};
  (transactions || []).forEach((t) => {
    if (!t || !(isSpend(t) || isIncome(t)) || t.isTransfer || t.isEmiConverted || NOT_A_REPEAT.test(t.tag || '') || claimed.has(t)) return;
    const name = groupName(t.description, fix);
    if (!name) return;
    const d = whenOf(t);
    if (!d || d < since || d > addDays(now, 1)) return;
    const group = `${t.type}|${name}`;
    (groups[group] = groups[group] || []).push({ t, d });
  });
  const out = [];
  Object.entries(groups).forEach(([group, all]) => {
    if (all.length < 2 || known.has(group) || all.some((x) => known.has(repeatKey(x.t.type, x.t.description)))) return;
    // Kept under the name it was last saved with, so "not a repeat" (and a
    // link to it) means the same as before.
    const latest = all.reduce((a, b) => (b.d > a.d ? b : a));
    const key = repeatKey(latest.t.type, latest.t.description);
    if (hidden.has(group) || all.some((x) => hidden.has(repeatKey(x.t.type, x.t.description)))) return;
    all.sort((a, b) => a.d - b.d);
    // One a day at most: two entries on one day are one occurrence.
    const list = all.filter((x, i) => i === 0 || differenceInCalendarDays(x.d, all[i - 1].d) > 0);
    if (list.length < 2) return;
    const recent = list.slice(-6);
    const raw = recent.slice(1).map((x, i) => differenceInCalendarDays(x.d, recent[i].d));
    // One left out (a month not entered) shows as a gap twice the usual:
    // count it as two, once.
    const mid0 = [...raw].sort((a, b) => a - b)[Math.floor(raw.length / 2)];
    let split = 0;
    const gaps = raw.length >= 3 ? raw.flatMap((g) => (split < 1 && Math.abs(g - 2 * mid0) <= Math.max(3, mid0 * 0.12) && ++split ? [g / 2, g / 2] : [g])) : raw;
    const mid = [...gaps].sort((a, b) => a - b)[Math.floor(gaps.length / 2)];
    const band = GAPS.find((g) => mid >= g.lo && mid <= g.hi);
    // A month apart but on a drifting date at a fixed gap (a 28-day recharge)
    // is every so many days. Steady gaps that fit no calendar step, or ones
    // that wander (a gas refill), are about every so many days, on average.
    const dom = (d) => (d.getDate() >= 28 ? 30 : d.getDate());
    const sameDate = recent.every((x) => Math.abs(dom(x.d) - dom(recent[recent.length - 1].d)) <= 2);
    const steady = gaps.every((g) => Math.abs(g - mid) <= Math.max(2, mid * 0.06));
    const fits = band && gaps.every((g) => Math.abs(g - mid) <= Math.max(3, mid * 0.25));
    let f = null;
    let wanders = false;
    if (band && band.f === 'monthly' && steady && gaps.length >= 2 && !sameDate) f = daysFreq(mid);
    else if (fits) f = BY_ID[band.f];
    else if (gaps.length >= 2 && steady && mid >= 4 && mid <= 200) f = daysFreq(mid);
    else if (gaps.length >= 2 && mid >= 10 && mid <= 200 && gaps.every((g) => g >= mid * 0.55 && g <= mid * 1.6)) {
      f = daysFreq(gapStats(recent.map((x) => x.d)).average, true);
      wanders = true;
    }
    if (!f) return;
    const kind = list[0].t.type;
    const amounts = recent.map((x) => Number(x.t.amount) || 0);
    const low = Math.min(...amounts);
    const high = Math.max(...amounts);
    const spread = high / Math.max(1, low);
    // Two alike could be chance, so they must match closely; more can vary.
    // When the dates keep to a calendar step or a steady gap, it's a bill
    // even if the amount moves with use (a meter-read electricity bill).
    const timed = !wanders && !!(fits || steady);
    const most = recent.length < 3 ? 1.15 : timed ? (recent.length >= 4 ? 3 : 2.2) : 1.6;
    if (spread > most) return;
    const lastOne = recent[recent.length - 1];
    if (differenceInCalendarDays(now, lastOne.d) > Math.max(mid, f.days || 0) * 1.6 + 3) return;
    const varies = spread > (kind === 'income' ? 1.05 : 1.02);
    const average = amounts.reduce((s2, v) => s2 + v, 0) / amounts.length;
    // Pay that keeps landing on the month's last working day is saved that way.
    const dayRule = f.months === 1 ? ruleFromDates(recent.map((x) => x.d)) : null;
    const rule = { frequency: f.id, ...(dayRule ? { dayRule } : {}) };
    out.push({
      key, kind, description: seriesName(lastOne.t.description), category: lastOne.t.category,
      amount: varies ? Math.round(average) : Number(lastOne.t.amount) || 0,
      f, next: nextFrom(lastOne.d, f, addDays(startOfDay(now), 1), rule), count: list.length, sourceId: lastOne.t.id,
      walletId: lastOne.t.walletId != null ? String(lastOne.t.walletId) : null,
      seen: recent.map((x) => ({ date: x.d, amount: Number(x.t.amount) || 0 })),
      low, high, varies, changes: spread > 1.3, sure: list.length >= 3 && !wanders && (spread <= 1.3 || (timed && list.length >= 4)), wanders,
      gap: gapStats(recent.map((x) => x.d)),
      ...(dayRule ? { dayRule } : {}),
    });
  });
  return out.sort((a, b) => (a.kind !== b.kind ? (a.kind === 'income' ? -1 : 1) : a.sure !== b.sure ? (a.sure ? -1 : 1) : b.amount * perMonth(b.f) - a.amount * perMonth(a.f))).slice(0, limit);
}

// The fields saved for a repeating item, from an entry. Monthly income
// received on the month's last working day (as salaries often are) repeats on
// the last working day, unless dayRule says otherwise.
export function repeatFromEntry({ type, description, category, amount, date, frequency, walletId, sourceId, dayRule, now = new Date() }) {
  const f = freqOf(frequency);
  const anchor = startOfDay(date instanceof Date ? date : parseISO(date));
  const rule = dayRule !== undefined ? dayRule
    : type === 'income' && f.months === 1 && differenceInCalendarDays(lastWorkingDay(anchor), anchor) === 0 ? 'last-working-day' : null;
  const ruled = rule && rule !== 'same' && !f.weeks ? { frequency: f.id, dayRule: rule, payDay: anchor.getDate() } : null;
  // The entry is one occurrence, so the next one due comes after it (and after today).
  const after = anchor > startOfDay(now) ? anchor : startOfDay(now);
  const next = nextFrom(anchor, f, addDays(after, 1), ruled);
  const item = { description: seriesName(description) || String(category || '').trim(), category, amount: Number(amount) || 0, frequency: f.id, nextDue: dayKey(next), reminder: type !== 'income', type: type === 'income' ? 'income' : 'expense' };
  if (ruled) { item.dayRule = ruled.dayRule; if (ruled.dayRule === 'working-day-before') item.payDay = ruled.payDay; }
  if (walletId !== undefined && walletId !== null && walletId !== '') item.walletId = String(walletId);
  if (sourceId !== undefined && sourceId !== null) item.sourceId = String(sourceId);
  return item;
}

// The repeating item an entry belongs to, if any.
export function repeatOf(entry, recurring) {
  if (!entry) return null;
  const list = (recurring || []).filter(Boolean);
  const kind = entry.type === 'income' ? 'income' : 'expense';
  return list.find((r) => r.sourceId && String(r.sourceId) === String(entry.id))
    || (norm(entry.description) ? list.find((r) => kindOf(r) === kind && sameName(r.description, entry.description)) : null)
    || null;
}
