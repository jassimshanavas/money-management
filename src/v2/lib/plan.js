import { addMonths, addWeeks, addDays, startOfDay, endOfMonth, differenceInCalendarMonths, differenceInCalendarDays, parseISO, format, getDaysInMonth } from 'date-fns';
import { storedDay, toDate } from './finance';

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

// The entries recorded for a repeat: the one it was set up from and others of
// the same kind and name (month names and numbers aside). Entries on one day
// are one occurrence. An entry saved under another name counts too when it
// has the repeat's category, nearly its amount and a word of its name, and
// isn't close to another of its dates or another repeat's own: "Google One"
// for "Google One Subscription", "Jio fiber" for "Jio wifi" (marked loose).
// Oldest first: [{ date, amount, entries, loose }].
export function entriesOf(r, transactions, others = []) {
  if (!r || (!norm(r.description) && r.sourceId == null)) return [];
  const kind = kindOf(r);
  const own = (t) => (r.sourceId != null && String(t.id) === String(r.sourceId)) || sameName(t.description, r.description);
  const pool = (transactions || []).filter((t) => t && !t.isEmiConverted && !NOT_A_REPEAT.test(t.tag || '') && (kind === 'income' ? isIncome(t) : isSpend(t)) && whenOf(t));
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
  const words = keyWords(r.description);
  const sorted = named.map((t) => Number(t.amount) || 0).sort((a, b) => a - b);
  const refs = [Number(r.amount) || 0, sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0].filter((a) => a > 0);
  if (words.length && r.category && refs.length) {
    const f = freqFor(r);
    const span = f.days || (f.weeks ? f.weeks * 7 : f.months * 30.44);
    const near = Math.max(2, Math.round(span * 0.3));
    const rest = (others || []).filter((o) => o && o !== r && (o.id == null || o.id !== r.id) && kindOf(o) === kind);
    const theirs = (t) => rest.some((o) => (o.sourceId != null && String(t.id) === String(o.sourceId)) || sameName(t.description, o.description));
    const taken = [...byDay.values()].map((x) => x.date);
    pool
      .filter((t) => t.category === r.category && refs.some((a) => Math.abs((Number(t.amount) || 0) - a) <= Math.max(1, a * 0.04)) && !own(t) && keyWords(t.description).some((w) => words.includes(w)) && !theirs(t))
      .sort((a, b) => whenOf(a) - whenOf(b))
      .forEach((t) => {
        const day = startOfDay(whenOf(t));
        if (taken.some((x) => Math.abs(differenceInCalendarDays(x, day)) < near)) return;
        taken.push(day);
        add(t, true);
      });
  }
  return [...byDay.values()].sort((a, b) => a.date - b.date);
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
export function suggestRepeats({ transactions = [], recurring = [], dismissed = [], now = new Date(), limit = 4 }) {
  const known = new Set((recurring || []).filter(Boolean).map((r) => repeatKey(kindOf(r), r.description)));
  const hidden = new Set(dismissed || []);
  const since = addMonths(now, -14);
  // Entries a saved repeat already counts, under its name or another.
  const claimed = new Set();
  (recurring || []).filter(Boolean).forEach((r) => entriesOf(r, transactions, recurring).forEach((x) => x.entries.forEach((t) => claimed.add(t))));
  const groups = {};
  (transactions || []).forEach((t) => {
    if (!t || !(isSpend(t) || isIncome(t)) || t.isTransfer || t.isEmiConverted || NOT_A_REPEAT.test(t.tag || '') || claimed.has(t)) return;
    const name = looseName(t.description) || norm(t.description);
    if (!name) return;
    const d = whenOf(t);
    if (!d || d < since || d > addDays(now, 1)) return;
    const key = `${t.type}|${name}`;
    (groups[key] = groups[key] || []).push({ t, d });
  });
  const out = [];
  Object.entries(groups).forEach(([key, all]) => {
    if (known.has(key) || hidden.has(key) || all.length < 2) return;
    all.sort((a, b) => a.d - b.d);
    // One a day at most: two entries on one day are one occurrence.
    const list = all.filter((x, i) => i === 0 || differenceInCalendarDays(x.d, all[i - 1].d) > 0);
    if (list.length < 2) return;
    const recent = list.slice(-6);
    const gaps = recent.slice(1).map((x, i) => differenceInCalendarDays(x.d, recent[i].d));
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
    // Two alike could be chance, so they must match closely; more can vary
    // (an electricity bill), within reason.
    if (spread > (recent.length >= 3 ? 1.6 : 1.15)) return;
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
      low, high, varies, sure: list.length >= 3 && spread <= 1.3 && !wanders, wanders,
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
