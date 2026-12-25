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
export const perMonth = (f) => (f.weeks ? 52 / 12 / f.weeks : 1 / f.months);
export const step = (date, f, n = 1) => (f.weeks ? addWeeks(date, n * f.weeks) : addMonths(date, n * f.months));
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
export const ruleOf = (r) => (r && !freqOf(r.frequency).weeks && PAY_RULES.some((x) => x.id === r.dayRule) ? r.dayRule : 'same');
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
export const stepOn = (date, r, n = 1) => onRule(step(date, freqOf(r && r.frequency), n), r);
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
  let n = f.weeks
    ? Math.floor(differenceInCalendarDays(start, a) / (7 * f.weeks)) - 1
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
  if (!near.length) return nextFrom(b, freqOf(r && r.frequency), start, r);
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
  const items = (recurring || []).filter((r) => r && (Number(r.amount) || 0) > 0).map((r) => {
    const f = freqOf(r.frequency);
    const due = storedDay(r.nextDue);
    const anchor = due ? startOfDay(due) : null;
    const dates = anchor ? occurrencesIn(anchor, f, start, end, r) : (f.months === 1 ? [null] : []);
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
// month (or two or three) apart, at a steady amount, and seen lately.
export function suggestRepeats({ transactions = [], recurring = [], now = new Date(), limit = 4 }) {
  const known = new Set((recurring || []).filter(Boolean).map((r) => `${kindOf(r)}|${looseName(r.description) || norm(r.description)}`));
  const since = addMonths(now, -8);
  const groups = {};
  (transactions || []).forEach((t) => {
    if (!t || !(isSpend(t) || isIncome(t)) || t.isTransfer || t.isEmiConverted || NOT_A_REPEAT.test(t.tag || '')) return;
    const name = looseName(t.description) || norm(t.description);
    if (!name) return;
    const d = whenOf(t);
    if (!d || d < since || d > addDays(now, 1)) return;
    const key = `${t.type}|${name}`;
    (groups[key] = groups[key] || []).push({ t, d });
  });
  const out = [];
  Object.entries(groups).forEach(([key, list]) => {
    if (known.has(key) || list.length < 2) return;
    list.sort((a, b) => a.d - b.d);
    const recent = list.slice(-4);
    const gaps = recent.slice(1).map((x, i) => differenceInCalendarDays(x.d, recent[i].d));
    const mid = [...gaps].sort((a, b) => a - b)[Math.floor(gaps.length / 2)];
    const f = mid >= 25 && mid <= 35 ? BY_ID.monthly : mid >= 55 && mid <= 66 ? BY_ID.bimonthly : mid >= 85 && mid <= 97 ? BY_ID.quarterly : null;
    if (!f || gaps.some((g) => Math.abs(g - mid) > mid * 0.25)) return;
    const amounts = recent.map((x) => Number(x.t.amount) || 0);
    const kind = list[0].t.type;
    if (Math.max(...amounts) / Math.max(1, Math.min(...amounts)) > (kind === 'income' ? 1.3 : 1.1)) return;
    const lastOne = recent[recent.length - 1];
    if (differenceInCalendarDays(now, lastOne.d) > mid * 1.6) return;
    // Pay that keeps landing on the month's last working day is saved that way.
    const dayRule = f.months === 1 ? ruleFromDates(recent.map((x) => x.d)) : null;
    const rule = dayRule ? { frequency: f.id, dayRule } : null;
    out.push({ key, kind, description: seriesName(lastOne.t.description), category: lastOne.t.category, amount: Number(lastOne.t.amount) || 0, f, next: nextFrom(lastOne.d, f, addDays(startOfDay(now), 1), rule), count: list.length, sourceId: lastOne.t.id, ...(dayRule ? { dayRule } : {}) });
  });
  return out.sort((a, b) => (a.kind === b.kind ? b.amount - a.amount : a.kind === 'income' ? -1 : 1)).slice(0, limit);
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
