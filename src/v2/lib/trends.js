// Category trend maths for the Spentro Trends screen. Copied from the classic
// CategoryTrends.jsx so both layouts show the same totals, series and forecast.
import {
  parseISO, subDays, subMonths, addMonths, startOfDay, endOfDay, startOfMonth, endOfMonth,
  differenceInDays, format, eachDayOfInterval, eachWeekOfInterval, eachMonthOfInterval,
  isSameDay, isAfter, isBefore, addDays,
} from 'date-fns';
import { formatCurrency } from '../../utils/helpers';

export const trendCategoryName = (t) => {
  const isTransfer = t.isTransfer || t.type === 'transfer';
  return isTransfer ? (t.transferType === 'interest' ? 'Interest' : 'Transfer') : (t.category || 'Other');
};

export const matchesType = (t, type) => {
  if (!t) return false;
  const isTransfer = t.isTransfer || t.type === 'transfer';
  return type === 'expense' ? (t.type === 'expense' || (isTransfer && t.transferType === 'interest')) : (t.type === 'income' && !t.isTransfer);
};

// Categories that have entries of this type in the chosen wallet(s).
export function usedCategories(walletTransactions, type, categories) {
  const used = new Set(walletTransactions.filter((t) => {
    if (!t) return false;
    return type === 'expense' ? (t.type === 'expense' || (t.isTransfer && t.transferType === 'interest')) : (t.type === 'income' && !t.isTransfer);
  }).map((t) => (t ? trendCategoryName(t) : 'Other')));
  return categories.filter((c) => used.has(c.name));
}

export const scopedTransactions = (walletTransactions, categoryName, type) =>
  walletTransactions.filter((t) => t && trendCategoryName(t) === categoryName && matchesType(t, type));

export function presetRange(preset, walletTransactions) {
  const end = new Date();
  let start;
  switch (preset) {
    case '7days': start = subDays(end, 7); break;
    case '30days': start = subDays(end, 30); break;
    case '3months': start = subMonths(end, 3); break;
    case '6months': start = subMonths(end, 6); break;
    case '1year': start = subMonths(end, 12); break;
    case 'thisYear': start = new Date(end.getFullYear(), 0, 1); break;
    case 'lastYear': start = new Date(end.getFullYear() - 1, 0, 1); end.setFullYear(end.getFullYear() - 1, 11, 31); break;
    case 'all':
      if (walletTransactions.length === 0) start = subDays(end, 30);
      else start = parseISO([...walletTransactions].sort((a, b) => new Date(a.date) - new Date(b.date))[0].date);
      break;
    default: start = subDays(end, 30);
  }
  return { from: startOfDay(start), to: endOfDay(end) };
}

const within = (d, from, to) => (isAfter(d, startOfDay(from)) || isSameDay(d, from)) && (isBefore(d, endOfDay(to)) || isSameDay(d, to));

export function splitPeriods(scoped, range) {
  const current = scoped.filter((t) => within(parseISO(t.date), range.from, range.to));
  const daysDiff = differenceInDays(range.to, range.from) || 1;
  const prevTo = subDays(range.from, 1);
  const prevFrom = subDays(prevTo, daysDiff);
  const previous = scoped.filter((t) => within(parseISO(t.date), prevFrom, prevTo));
  return { current: current.sort((a, b) => new Date(b.date) - new Date(a.date)), previous };
}

export function intervalFor(range, chartType) {
  if (chartType === 'bar') return 'month';
  const days = differenceInDays(range.to, range.from);
  if (days <= 35) return 'day';
  if (days <= 180) return 'week';
  return 'month';
}

export function inBucket(d, start, interval) {
  if (interval === 'day') return isSameDay(d, start);
  if (interval === 'week') return (isAfter(d, start) || isSameDay(d, start)) && isBefore(d, addDays(start, 7));
  return d?.getMonth?.() === start.getMonth() && d?.getFullYear?.() === start.getFullYear();
}

function buckets(range, interval) {
  if (interval === 'day') return eachDayOfInterval({ start: range.from, end: range.to });
  if (interval === 'week') return eachWeekOfInterval({ start: range.from, end: range.to });
  return eachMonthOfInterval({ start: range.from, end: range.to });
}

const longLabel = (d, interval) => format(d, interval === 'day' ? 'EEE d MMM yyyy' : interval === 'week' ? "'Week of' d MMM yyyy" : 'MMMM yyyy');
const tickLabel = (d, interval) => format(d, interval === 'day' ? 'd MMM' : interval === 'week' ? 'd MMM' : 'MMM');

export function series(range, current, interval) {
  return buckets(range, interval).map((date) => {
    let amount = 0;
    current.forEach((t) => { if (inBucket(parseISO(t.date), date, interval)) amount += t.amount || 0; });
    return { date, amount, label: longLabel(date, interval), tick: tickLabel(date, interval) };
  });
}

// Compare mode: day, week or month buckets by the range length, as in the classic chart.
export function compareSeries(range, walletTransactions, cats, type) {
  const days = differenceInDays(range.to, range.from);
  const interval = days <= 35 ? 'day' : days <= 180 ? 'week' : 'month';
  return {
    interval,
    points: buckets(range, interval).map((date) => {
      const point = { date, label: longLabel(date, interval), tick: tickLabel(date, interval), values: {} };
      cats.forEach((cat) => {
        let amount = 0;
        walletTransactions.forEach((t) => {
          if (!matchesType(t, type) || trendCategoryName(t) !== cat.name) return;
          if (inBucket(parseISO(t.date), date, interval)) amount += t.amount || 0;
        });
        point.values[cat.name] = amount;
      });
      return point;
    }),
  };
}

// Next-month forecast: EWMA + least-squares trend + median ensemble, as in the classic screen.
export function forecast(scoped, categoryName, currency) {
  if (!categoryName || scoped.length === 0) return null;
  const today = new Date();
  const historyMonths = eachMonthOfInterval({ start: startOfMonth(subMonths(today, 6)), end: startOfMonth(today) });
  const monthly = historyMonths.map((monthDate) => {
    const monthStart = startOfMonth(monthDate);
    const monthEnd = endOfMonth(monthDate);
    const txns = scoped.filter((t) => { const d = parseISO(t.date); return d >= monthStart && d <= monthEnd; });
    const rawAmount = txns.reduce((s, t) => s + (t.amount || 0), 0);
    const isCurrentMonth = monthDate.getMonth() === today.getMonth() && monthDate.getFullYear() === today.getFullYear();
    const daysInMonth = monthEnd.getDate();
    const daysElapsed = isCurrentMonth ? Math.max(1, today.getDate()) : daysInMonth;
    const completionRatio = daysElapsed / daysInMonth;
    const runRate = isCurrentMonth && completionRatio > 0 ? rawAmount / completionRatio : rawAmount;
    const signalAmount = isCurrentMonth ? (runRate * (1 - completionRatio * 0.5)) + (rawAmount * (completionRatio * 0.5)) : rawAmount;
    return { date: monthDate, label: format(monthDate, 'MMM'), rawAmount, signalAmount, isCurrentMonth, completionRatio };
  });
  const currentMonthData = monthly[monthly.length - 1];

  const lambda = 0.75;
  const historical = monthly.filter((m) => !m.isCurrentMonth);
  let ewma = historical[0]?.signalAmount || 0;
  for (let i = 1; i < historical.length; i++) ewma = lambda * historical[i].signalAmount + (1 - lambda) * ewma;
  ewma = lambda * currentMonthData.signalAmount + (1 - lambda) * ewma;

  const signals = monthly.map((m) => m.signalAmount);
  const n = signals.length;
  const xMean = (n - 1) / 2;
  const yMean = signals.reduce((s, v) => s + v, 0) / n;
  let ssxy = 0;
  let ssxx = 0;
  signals.forEach((v, i) => { ssxy += (i - xMean) * (v - yMean); ssxx += (i - xMean) ** 2; });
  const slope = ssxx > 0 ? ssxy / ssxx : 0;
  const intercept = yMean - slope * xMean;
  const linearForecast = intercept + slope * n;

  const last3 = historical.slice(-3).map((m) => m.signalAmount);
  const sorted3 = [...last3].sort((a, b) => a - b);
  const median3 = sorted3[Math.floor(sorted3.length / 2)] || ewma;

  const trendStrength = Math.min(1, Math.abs(slope) / (Math.max(yMean, 1) * 0.15));
  const rawPrediction = (ewma * 0.45) + (linearForecast * (0.3 + trendStrength * 0.15)) + (median3 * (0.25 - trendStrength * 0.10));
  const maxObserved = Math.max(...signals.filter((v) => v > 0), 1);
  const predictedAmount = Math.max(0, Math.round(Math.min(rawPrediction, maxObserved * 2.0)));

  const variance = signals.reduce((s, v) => s + (v - yMean) ** 2, 0) / (n || 1);
  const stdDev = Math.sqrt(variance);
  const cv = yMean > 0 ? stdDev / yMean : 1;
  const sampleDepth = Math.min(1, scoped.length / 8);
  const trendConsistency = n >= 2 ? Math.min(1, 1 - Math.min(1, Math.abs(slope) / (Math.max(stdDev, 1)))) : 0.5;
  const confidenceScore = Math.round(Math.max(38, Math.min(94, 55 * (1 - Math.min(cv, 1)) + 22 * sampleDepth + 17 * trendConsistency)));

  const corridor = (0.85 + cv * 0.6) * stdDev;
  const lowerBound = Math.max(0, Math.round(predictedAmount - corridor));
  const upperBound = Math.round(predictedAmount + corridor);

  const projectedCurrentMonth = Math.max(currentMonthData.rawAmount, Math.round(currentMonthData.signalAmount));
  const currentMonthGap = Math.max(0, projectedCurrentMonth - currentMonthData.rawAmount);

  const anchorAmount = projectedCurrentMonth || currentMonthData.rawAmount || ewma;
  const delta = predictedAmount - anchorAmount;
  const deadband = Math.max(predictedAmount * 0.05, corridor * 0.2);
  const direction = Math.abs(delta) < deadband ? 'steady' : (delta > 0 ? 'up' : 'down');
  const deltaPercent = anchorAmount > 0 ? (delta / anchorAmount) * 100 : 0;

  const trendLabel = slope > stdDev * 0.1 ? 'Rising' : slope < -stdDev * 0.1 ? 'Falling' : 'Stable';
  const sliceLabel = slope > 0 ? `+${formatCurrency(Math.round(slope), currency)}/mo` : `${formatCurrency(Math.round(slope), currency)}/mo`;

  const nextMonth = startOfMonth(addMonths(today, 1));
  const chart = monthly.map((m) => ({
    label: m.label,
    actual: m.rawAmount || null,
    runRate: m.isCurrentMonth && m.rawAmount < projectedCurrentMonth ? projectedCurrentMonth : null,
    forecastLine: m.isCurrentMonth ? (projectedCurrentMonth || m.rawAmount || null) : (m.rawAmount > 0 ? m.rawAmount : null),
    isForecast: false,
    isCurrentMonth: m.isCurrentMonth,
  }));
  chart.push({ label: format(nextMonth, 'MMM'), actual: null, runRate: null, forecastLine: predictedAmount, lowerBound, upperBound, predicted: predictedAmount, isForecast: true, isCurrentMonth: false });

  const phrases = {
    up: [
      `${categoryName} is on a ${trendLabel.toLowerCase()} trajectory — next month could climb ${Math.abs(deltaPercent).toFixed(0)}% above where this month lands.`,
      `Momentum in ${categoryName} is building. The model expects a ${formatCurrency(Math.abs(delta), currency)} lift heading into ${format(nextMonth, 'MMMM')}.`,
    ],
    down: [
      `${categoryName} looks set to cool down next month — the model projects a ${formatCurrency(Math.abs(delta), currency)} drop from this month's run-rate.`,
      `A ${trendLabel.toLowerCase()} signal in ${categoryName} suggests you may spend less in ${format(nextMonth, 'MMMM')}. Nice.`,
    ],
    steady: [
      `${categoryName} is holding a steady pace. Next month should look very similar to this month's landed total.`,
      `No major momentum detected in ${categoryName}. Forecasting a largely flat ${format(nextMonth, 'MMMM')}.`,
    ],
  };
  const pick = phrases[direction];
  return {
    predictedAmount, projectedCurrentMonth, currentMonthGap, confidenceScore, lowerBound, upperBound, delta, deltaPercent,
    direction, trendLabel, sliceLabel, chart, currentLabel: currentMonthData?.label || format(today, 'MMM'),
    nextLabel: format(nextMonth, 'MMMM'), insight: pick[Math.floor(scoped.length % pick.length)], cv: Math.round(cv * 100),
  };
}
