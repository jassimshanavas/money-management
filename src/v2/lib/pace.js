import { parseISO, getDaysInMonth, format } from 'date-fns';
import { toDate } from './finance';

// Spending pace for one category: how a month's spending built up day by day,
// next to an even spread of the budget (the diagonal) and the person's own
// best and highest months. Entries are counted the same way as
// getCategoryTotals in utils/helpers, so every total matches the Budget screen.

const counted = (t) => (t.type === 'expense' || t.type === 'income') && (!t.isTransfer || t.transferType === 'interest');
const categoryOf = (t) => (t.isTransfer || t.type === 'transfer' ? (t.transferType === 'interest' ? 'Interest' : 'Transfer') : t.category);
const whenOf = (t) => {
  const d = typeof t.date === 'string' ? parseISO(t.date) : toDate(t.date);
  return d && !Number.isNaN(d.getTime()) ? d : null;
};

export const keyOf = (year, month) => `${year}-${month}`;
export const monthOfKey = (key) => {
  const [year, month] = String(key).split('-').map(Number);
  return Number.isInteger(year) && Number.isInteger(month) && month >= 0 && month <= 11 ? { year, month } : null;
};

// A first month that starts after this day is a partial month (the person
// started tracking part way through), so it isn't used as a best month.
const LATE_START_DAY = 7;

// Running total: out[d] is everything spent up to the end of day d; out[0] is 0.
const running = (daily) => {
  const out = [0];
  for (let d = 1; d < daily.length; d++) out.push(out[d - 1] + daily[d]);
  return out;
};

// Stretch or squeeze another month's running total onto this month's days, so
// a 31-day month still ends on its full total in a 30-day chart.
const fit = (cum, days) => {
  const from = cum.length - 1;
  return Array.from({ length: days + 1 }, (_, d) => cum[Math.round((d * from) / days)]);
};

function monthsFor(transactions, name) {
  const byMonth = new Map();
  const firstDay = new Map();
  for (const t of transactions || []) {
    if (!t) continue;
    const d = whenOf(t);
    if (!d) continue;
    const key = keyOf(d.getFullYear(), d.getMonth());
    if (!firstDay.has(key) || firstDay.get(key) > d.getDate()) firstDay.set(key, d.getDate());
    if (!counted(t) || categoryOf(t) !== name) continue;
    let m = byMonth.get(key);
    if (!m) {
      const days = getDaysInMonth(d);
      m = { daily: new Array(days + 1).fill(0), total: 0, entries: [] };
      byMonth.set(key, m);
    }
    const amount = Number(t.amount) || 0;
    m.daily[d.getDate()] += amount;
    m.total += amount;
    m.entries.push({ ...t, when: d });
  }
  return { byMonth, firstDay };
}

// For targets with the same total: best month, then budget, then highest.
const TARGET_ORDER = { best: 0, budget: 1, highest: 2 };

// How a day's spending compares with that day's limits (tightest first):
// none (nothing spent), good (within all), warn (over some), alert (over all
// of two or more).
const judge = (spend, limits) => {
  if (!(spend > 0)) return 'none';
  const over = limits.filter((l) => spend > l.limit + 0.005).length;
  if (!over) return 'good';
  return limits.length >= 2 && over === limits.length ? 'alert' : 'warn';
};

const ordinal = (n) => {
  const s = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th';
  return `${n}${s}`;
};

export function categoryPace({ transactions, name, year, month, budget = 0, now = new Date() }) {
  const days = getDaysInMonth(new Date(year, month, 1));
  const key = keyOf(year, month);
  const { byMonth, firstDay } = monthsFor(transactions, name);
  const self = byMonth.get(key) || { daily: new Array(days + 1).fill(0), total: 0, entries: [] };
  const cum = running(self.daily);
  const thisMonthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const isCurrent = key === keyOf(now.getFullYear(), now.getMonth());
  const today = isCurrent ? now.getDate() : days;
  const lastEntryDay = self.daily.reduce((last, v, d) => (v > 0 ? d : last), 0);
  const lineEnd = isCurrent ? Math.max(today, lastEntryDay) : days;
  const spent = cum[today];
  const total = self.total;
  const later = total - spent;

  // Earlier whole months the person was tracking: any month with entries,
  // before this one, except the selected month and a first month that
  // started late.
  const tracked = [...firstDay.keys()].map(monthOfKey).sort((a, b) => a.year - b.year || a.month - b.month);
  const first = tracked[0] ? keyOf(tracked[0].year, tracked[0].month) : null;
  const history = tracked
    .filter((m) => new Date(m.year, m.month, 1) < thisMonthStart)
    .map((m) => ({ ...m, key: keyOf(m.year, m.month) }))
    .filter((m) => m.key !== key && !(m.key === first && firstDay.get(first) > LATE_START_DAY))
    .map((m) => {
      const own = byMonth.get(m.key);
      const mDays = getDaysInMonth(new Date(m.year, m.month, 1));
      const mCum = running(own ? own.daily : new Array(mDays + 1).fill(0));
      return { ...m, total: own ? own.total : 0, cum: fit(mCum, days), label: format(new Date(m.year, m.month, 1), 'MMMM'), long: format(new Date(m.year, m.month, 1), 'MMMM yyyy') };
    });

  // Best is the lowest month that had any spending here (a month with none
  // would be a flat line on the axis); ties go to the most recent month.
  const withSpend = history.filter((m) => m.total > 0);
  let best = null; let highest = null;
  withSpend.forEach((m) => {
    if (!best || m.total <= best.total) best = m;
    if (!highest || m.total >= highest.total) highest = m;
  });
  // With one earlier month of spending there's no best or highest, just that month.
  const onlyMonth = withSpend.length === 1;
  if (best && highest && best.key === highest.key) highest = null;

  const typical = history.length ? history.reduce((s, m) => s + m.total, 0) / history.length : 0;
  const typicalCum = history.length
    ? Array.from({ length: days + 1 }, (_, d) => history.reduce((s, m) => s + m.cum[d], 0) / history.length)
    : null;

  // The diagonal: the budget spread evenly, or a typical month when there's no budget.
  let guide = null;
  if (budget > 0) guide = { kind: 'budget', total: budget };
  else if (typical > 0) guide = { kind: 'typical', total: typical };
  const guideAt = (d) => (guide ? (guide.total * d) / days : 0);
  const paceNow = guideAt(today);
  // Positive means spending faster than the diagonal.
  const diff = guide ? (isCurrent ? spent - paceNow : total - guide.total) : 0;

  // Where this month is likely to end. With two or more earlier months, the
  // rest of the month is assumed to go like a typical one (so early bills
  // don't make it look worse than it is); otherwise the pace so far, once a
  // few days have passed.
  let projected = null; let projectedFrom = null;
  if (isCurrent && today < days) {
    if (history.length >= 2) { projected = spent + Math.max(0, typicalCum[days] - typicalCum[today]); projectedFrom = 'typical'; }
    else if (today >= 5) { projected = (spent / today) * days; projectedFrom = 'pace'; }
    if (projected !== null) projected = Math.max(projected, total);
  }

  const daysLeft = isCurrent ? days - today + 1 : 0;

  // Daily limits. Each target is a month total to finish within: your best
  // month, your budget, your highest month. Its limit for a day is what's left
  // of it at the start of that day, shared evenly over the days left, so a big
  // day lowers the limit for the days after it. For today, entries already
  // dated later this month count as spent.
  const targets = [];
  if (best) targets.push({ key: 'best', total: best.total, month: best });
  if (budget > 0) targets.push({ key: 'budget', total: budget, month: null });
  if (highest) targets.push({ key: 'highest', total: highest.total, month: highest });
  targets.sort((a, b) => a.total - b.total || TARGET_ORDER[a.key] - TARGET_ORDER[b.key]);
  const limitOn = (target, d, planned = 0) => Math.max(0, target.total - cum[d - 1] - planned) / (days - d + 1);
  const plannedOn = (d) => (isCurrent && d === today ? later : 0);

  // Each day up to today (or the whole of a closed month): what was spent and
  // how it compared with that day's limits.
  const marks = [];
  if (targets.length) {
    const markEnd = isCurrent ? today : days;
    for (let d = 1; d <= markEnd; d++) {
      const limits = targets.map((t) => ({ key: t.key, limit: limitOn(t, d, plannedOn(d)) }));
      marks[d] = { spend: self.daily[d], limits, tone: judge(self.daily[d], limits) };
    }
  }

  let todayLimits = null;
  if (isCurrent && targets.length) {
    const spendToday = self.daily[today];
    const rows = targets.map((t) => {
      const limit = limitOn(t, today, later);
      let passedOn = null;
      for (let d = 1; d <= lineEnd; d++) if (cum[d] > t.total + 0.005) { passedOn = d; break; }
      return {
        ...t,
        limit,
        left: limit - spendToday,
        thenPerDay: today < days ? Math.max(0, t.total - cum[today] - later) / (days - today) : null,
        passedOn,
      };
    });
    const tone = judge(spendToday, rows);
    todayLimits = { spend: spendToday, rows, tone: tone === 'none' ? 'good' : tone };
  }
  const safePerDay = budget > 0 && isCurrent ? limitOn({ total: budget }, today, later) : null;

  // Rank among the months used for history, lowest first (closed months only).
  let rank = null;
  if (!isCurrent && history.length) {
    const lower = history.filter((m) => m.total < total).length;
    const position = lower + 1;
    const count = history.length + 1;
    let text = `${ordinal(position)} lowest`;
    if (position === 1) text = 'Lowest';
    else if (position === count) text = 'Highest';
    rank = { position, count, text };
  }

  let runningTotal = 0;
  const entries = self.entries
    .sort((a, b) => a.when - b.when)
    .map((t) => { runningTotal += Number(t.amount) || 0; return { ...t, runningTotal }; });

  return {
    name, year, month, key, days, isCurrent, today, lineEnd, lastEntryDay,
    cum, spent, total, later,
    guide, guideAt, paceNow, diff,
    history, best, highest, onlyMonth, typical, typicalCum,
    projected, projectedFrom, daysLeft, safePerDay, rank, entries,
    targets, marks, todayLimits,
  };
}

// Messages that sum up the month in plain words. Each has a tone (good, warn,
// info) so the screen can give it an icon.
export function paceMessages(p, { ms, budget }) {
  const out = [];
  const monthName = format(new Date(p.year, p.month, 1), 'MMMM');
  const near = (v) => p.guide && Math.abs(v) < p.guide.total * 0.03;

  if (p.guide && p.guide.kind === 'budget') {
    if (p.isCurrent) {
      if (p.total > budget) out.push({ tone: 'warn', text: `You've gone ${ms(p.total - budget)} over the ${ms(budget)} budget for ${monthName}.` });
      else if (near(p.diff)) out.push({ tone: 'good', text: `Right on budget pace. Keep to about ${ms(p.safePerDay)} a day to finish within ${ms(budget)}.` });
      else if (p.diff < 0) out.push({ tone: 'good', text: `${ms(-p.diff)} below budget pace. You can spend about ${ms(p.safePerDay)} a day and still finish within ${ms(budget)}.` });
      else out.push({ tone: 'warn', text: `${ms(p.diff)} above budget pace. Keeping to ${ms(p.safePerDay)} a day from here still lands within ${ms(budget)}.` });
    } else if (p.total > budget) out.push({ tone: 'warn', text: `Finished ${ms(p.total - budget)} over the ${ms(budget)} budget.` });
    else out.push({ tone: 'good', text: `Finished ${ms(budget - p.total)} under the ${ms(budget)} budget.` });
  } else if (p.guide) {
    const word = p.diff <= 0 ? 'less' : 'more';
    if (p.isCurrent) out.push({ tone: near(p.diff) || p.diff <= 0 ? 'good' : 'warn', text: near(p.diff) ? 'About the same as a typical month by now.' : `${ms(Math.abs(p.diff))} ${word} than a typical month by now. Set a budget to get a daily allowance.` });
    else out.push({ tone: p.diff <= 0 ? 'good' : 'warn', text: `${ms(Math.abs(p.diff))} ${word} than a typical month (${ms(p.typical)}).` });
  }

  const at = p.isCurrent ? p.today : p.days;
  const mine = p.isCurrent ? p.spent : p.total;
  if (p.best && p.onlyMonth) {
    const gap = mine - p.best.cum[at];
    const other = `${p.best.label}, the only earlier month with spending here (${ms(p.best.total)})`;
    if (Math.abs(gap) < 0.5) out.push({ tone: 'info', text: `Level with ${other}${p.isCurrent ? ', at this point' : ''}.` });
    else out.push({ tone: gap < 0 ? 'good' : 'info', text: `${ms(Math.abs(gap))} ${gap < 0 ? 'less' : 'more'} than ${other}${p.isCurrent ? ', at this point' : ''}.` });
  } else if (p.best) {
    const gap = mine - p.best.cum[at];
    if (p.isCurrent) {
      if (gap <= 0) out.push({ tone: 'good', text: `${ms(-gap)} less than at this point in ${p.best.label}, your best month (${ms(p.best.total)}). Keep this up for a new best.` });
      else out.push({ tone: 'info', text: `${ms(gap)} more than at this point in ${p.best.label}, your best month (${ms(p.best.total)}).` });
    } else if (gap < 0) out.push({ tone: 'good', text: `Your best month: lower than ${p.best.long} (${ms(p.best.total)}), the next best.` });
    else if (gap > 0) out.push({ tone: 'info', text: `${ms(gap)} more than your best month, ${p.best.long}.` });
  }
  if (p.highest) {
    const gap = mine - p.highest.cum[at];
    if (p.isCurrent) {
      if (gap < 0) out.push({ tone: 'info', text: `${ms(-gap)} below where ${p.highest.label}, your highest month, was at this point.` });
      else if (gap < p.highest.total * 0.03) out.push({ tone: 'warn', text: `Level with ${p.highest.label}, your highest month (${ms(p.highest.total)}), at this point.` });
      else out.push({ tone: 'warn', text: `${ms(gap)} more than ${p.highest.label}, your highest month, had at this point. It finished at ${ms(p.highest.total)}.` });
    } else if (gap > 0) out.push({ tone: 'warn', text: `Your highest month: ${ms(gap)} more than ${p.highest.long}, the next highest.` });
  }

  if (p.projected !== null) {
    const how = p.projectedFrom === 'typical' ? `If the rest of ${monthName} goes like a typical month` : 'At this pace';
    let end = '';
    if (budget > 0) end = p.projected > budget ? `, ${ms(p.projected - budget)} over budget` : ', within budget';
    out.push({ tone: budget > 0 && p.projected > budget ? 'warn' : 'info', text: `${how}, you'll finish near ${ms(p.projected)}${end}.` });
  }
  if (p.isCurrent && p.later > 0) out.push({ tone: 'info', text: `${ms(p.later)} more is dated later this month. It's in the month's total and the budget.` });
  if (!p.history.length) out.push({ tone: 'info', text: 'Your best and highest months show up here once you have a full month of entries before this one.' });
  return out;
}
