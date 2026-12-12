// Money calculations for the Spentro screens. These mirror the classic screens
// exactly (Dashboard.jsx and AddTransaction.jsx) so both interfaces show and
// save the same numbers.
import { parseISO, addMonths, format, differenceInDays } from 'date-fns';
import { getWalletSummary, getBillingCycleDates, formatCurrency } from '../../utils/helpers';
import { getWalletEMIMetrics } from '../../utils/emiCalculator';

export const money = (amount, currency = 'USD') => formatCurrency(Number(amount) || 0, currency);

// Whole units without decimals, for compact tiles.
export const moneyShort = (amount, currency = 'USD') =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: 0 }).format(Math.round(Number(amount) || 0));

export const sameId = (a, b) => String(a) === String(b);

export function walletsWithSummary(wallets, transactions, emiLoans) {
  return (wallets || []).map((w) => ({ ...w, ...getWalletSummary(w, transactions || [], emiLoans || []) }));
}

const addMonthsSafe = (date, months) => { const next = new Date(date); next.setMonth(next.getMonth() + months); return next; };

// Copied from Dashboard.jsx: fractional remainder carried into the current cycle.
export function currentCycleCarryforward(wallet, transactions) {
  if (!wallet || wallet.type !== 'credit' || !wallet.billingDate) return 0;
  const walletTransactions = transactions.filter((t) => sameId(t.walletId, wallet.id));
  const initialBalance = Number(wallet.balance ?? 0) || 0;
  const cycleDates = getBillingCycleDates(Number(wallet.billingDate), wallet.lastBillingDate || null, Number(wallet.dueDateDuration ?? 20));
  if (!cycleDates?.lastBillingDate) return 0;
  const lastBillingDate = cycleDates.lastBillingDate;
  const billingDay = Number(wallet.billingDate);
  const firstTransactionDate = walletTransactions.length > 0 ? new Date(Math.min(...walletTransactions.map((t) => new Date(t.date).getTime()))) : new Date();
  let currentBillingDate = new Date(firstTransactionDate.getFullYear(), firstTransactionDate.getMonth(), billingDay);
  if (currentBillingDate > firstTransactionDate) currentBillingDate = new Date(currentBillingDate.getFullYear(), currentBillingDate.getMonth() - 1, billingDay);
  let carryforward = 0;
  let isFirstCycle = true;
  const targetCycleStart = new Date(lastBillingDate);
  targetCycleStart.setHours(0, 0, 0, 0);
  while (currentBillingDate <= targetCycleStart) {
    const nextBillingDate = addMonthsSafe(currentBillingDate, 1);
    const cycle = walletTransactions.filter((t) => { const d = new Date(t.date); return d >= currentBillingDate && d < nextBillingDate; });
    const expenses = cycle.filter((t) => t.type === 'expense' && (!t.isTransfer || t.transferType === 'interest')).reduce((s, t) => s + t.amount, 0);
    const income = cycle.filter((t) => t.type === 'income' && !t.isTransfer && t.tag !== 'bill-payment' && t.category !== 'Bill Payment').reduce((s, t) => s + t.amount, 0);
    const transfers = cycle.filter((t) => t.type === 'transfer' || (t.isTransfer && t.transferType === 'source_debit')).reduce((s, t) => (t.type === 'transfer' ? s + t.amount : t.isTransfer && t.transferType === 'source_debit' ? s - t.amount : s), 0);
    let exact = Math.max(0, expenses - (income + transfers));
    if (isFirstCycle && initialBalance > 0) exact += initialBalance;
    exact += carryforward;
    const next = exact - Math.round(exact);
    if (nextBillingDate.getTime() === targetCycleStart.getTime()) return next;
    carryforward = next;
    currentBillingDate = nextBillingDate;
    isFirstCycle = false;
  }
  return 0;
}

// Copied from AddTransaction.jsx: unpaid billing cycles for a credit card,
// most recent first, with the EMI-blocked amount taken off.
export function unpaidCycles(card, transactions, emiLoans) {
  if (!card || card.type !== 'credit' || !card.billingDate) return [];
  const history = [];
  const billingDay = card.billingDate;
  const dueDateDuration = card.dueDateDuration || 20;
  const walletTransactions = transactions.filter((t) => sameId(t.walletId, card.id));
  const initialBalance = Number(card.balance ?? 0) || 0;
  const firstTransactionDate = walletTransactions.length > 0 ? new Date(Math.min(...walletTransactions.map((t) => parseISO(t.date).getTime()))) : new Date();
  let currentBillingDate = new Date(firstTransactionDate.getFullYear(), firstTransactionDate.getMonth(), billingDay);
  if (currentBillingDate > firstTransactionDate) currentBillingDate = new Date(currentBillingDate.getFullYear(), currentBillingDate.getMonth() - 1, billingDay);
  const today = new Date();
  let count = 0;
  let isFirstCycle = true;
  while (currentBillingDate <= today && count < 24) {
    const nextBillingDate = addMonths(currentBillingDate, 1);
    const dueDate = new Date(currentBillingDate);
    dueDate.setDate(dueDate.getDate() + dueDateDuration);
    const cycle = walletTransactions.filter((t) => { const d = parseISO(t.date); return d >= currentBillingDate && d < nextBillingDate; });
    const expenses = cycle.filter((t) => t.type === 'expense' && (!t.isTransfer || t.transferType === 'interest')).reduce((s, t) => s + t.amount, 0);
    const income = cycle.filter((t) => t.type === 'income' && !t.isTransfer && t.tag !== 'bill-payment' && t.category !== 'Bill Payment').reduce((s, t) => s + t.amount, 0);
    const transfers = cycle.filter((t) => t.type === 'transfer' || (t.isTransfer && t.transferType === 'source_debit')).reduce((s, t) => (t.type === 'transfer' ? s + t.amount : t.isTransfer && t.transferType === 'source_debit' ? s - t.amount : s), 0);
    let exact = Math.max(0, expenses - (income + transfers));
    if (isFirstCycle && initialBalance > 0) exact += initialBalance;
    // Same as the classic screen: earlier entries carry no carryforward value, so this adds 0.
    exact += (history[history.length - 1] || {}).carryforward || 0;
    const billedAmount = Math.round(exact);
    const payments = (card.payments || []).filter((p) => { const d = parseISO(p.date); return d >= nextBillingDate && d < addMonths(nextBillingDate, 1); });
    const remainingBalance = Math.max(0, billedAmount - payments.reduce((s, p) => s + p.amount, 0));
    if (remainingBalance > 0) history.push({ billingDate: currentBillingDate, nextBillingDate, dueDate, billedAmount, remainingBalance, monthLabel: format(currentBillingDate, 'MMM yyyy') });
    currentBillingDate = nextBillingDate;
    count++;
    isFirstCycle = false;
  }
  const reversed = history.reverse();
  const { emiBlockedAmount } = getWalletEMIMetrics(emiLoans, card.id);
  if (emiBlockedAmount > 0) {
    let toDeduct = emiBlockedAmount;
    for (let i = 0; i < reversed.length && toDeduct > 0; i++) {
      const d = Math.min(toDeduct, reversed[i].remainingBalance);
      reversed[i] = { ...reversed[i], remainingBalance: parseFloat((reversed[i].remainingBalance - d).toFixed(2)) };
      toDeduct -= d;
    }
  }
  return reversed.filter((c) => c.remainingBalance > 0);
}

// Copied from BillingHistoryModal.jsx: every billing cycle of a credit card,
// most recent first, with the payments matched to each statement window.
export function billingHistory(wallet, transactions) {
  if (!wallet || wallet.type !== 'credit' || !wallet.billingDate) return [];
  const history = [];
  const billingDay = wallet.billingDate;
  const dueDateDuration = wallet.dueDateDuration || 20;
  const walletTransactions = transactions.filter((t) => sameId(t.walletId, wallet.id));
  const initialBalance = Number(wallet.balance ?? 0) || 0;
  const firstTransactionDate = walletTransactions.length > 0 ? new Date(Math.min(...walletTransactions.map((t) => parseISO(t.date).getTime()))) : new Date();
  let currentBillingDate = new Date(firstTransactionDate.getFullYear(), firstTransactionDate.getMonth(), billingDay);
  if (currentBillingDate > firstTransactionDate) currentBillingDate = new Date(currentBillingDate.getFullYear(), currentBillingDate.getMonth() - 1, billingDay);
  const today = new Date();
  let cycleCount = 0;
  let isFirstCycle = true;
  const seenPaymentIds = new Set();
  while (currentBillingDate <= today && cycleCount < 24) {
    const nextBillingDate = addMonths(currentBillingDate, 1);
    const dueDate = new Date(currentBillingDate);
    dueDate.setDate(dueDate.getDate() + dueDateDuration);
    const cycleTransactions = walletTransactions.filter((t) => { const d = parseISO(t.date); return d >= currentBillingDate && d < nextBillingDate; });
    const expenses = cycleTransactions.filter((t) => t.type === 'expense' && (!t.isTransfer || t.transferType === 'interest')).reduce((s, t) => s + t.amount, 0);
    const income = cycleTransactions.filter((t) => t.type === 'income' && !t.isTransfer && t.tag !== 'bill-payment' && t.category !== 'Bill Payment').reduce((s, t) => s + t.amount, 0);
    const transfers = cycleTransactions.filter((t) => t.type === 'transfer' || (t.isTransfer && t.transferType === 'source_debit')).reduce((s, t) => (t.type === 'transfer' ? s + t.amount : t.isTransfer && t.transferType === 'source_debit' ? s - t.amount : s), 0);
    let exactBilledAmount = Math.max(0, expenses - (income + transfers));
    if (isFirstCycle && initialBalance > 0) exactBilledAmount += initialBalance;
    const previousCycle = history[history.length - 1];
    exactBilledAmount += previousCycle?.carryforward || 0;
    const billedAmount = Math.round(exactBilledAmount);
    const carryforwardToNext = exactBilledAmount - billedAmount;
    const payments = [];
    const statementDate = nextBillingDate;
    const nextStatementDate = addMonths(nextBillingDate, 1);
    (wallet.payments || []).forEach((p) => {
      if (p.id && seenPaymentIds.has(String(p.id))) return;
      const pDate = parseISO(p.date);
      if (pDate >= statementDate && pDate < nextStatementDate) {
        payments.push(p);
        if (p.id) seenPaymentIds.add(String(p.id));
        if (p.paymentId) seenPaymentIds.add(String(p.paymentId));
      }
    });
    walletTransactions.forEach((t) => {
      const isBillPayment = t.tag === 'bill-payment' || t.category === 'Bill Payment';
      if (!isBillPayment || t.type !== 'income') return;
      const transactionId = String(t.id);
      const linkedPaymentId = t.paymentId ? String(t.paymentId) : null;
      if (seenPaymentIds.has(transactionId) || (linkedPaymentId && seenPaymentIds.has(linkedPaymentId))) return;
      const tDate = parseISO(t.date);
      if (tDate >= statementDate && tDate < nextStatementDate) {
        payments.push({ id: t.id, amount: t.amount, date: t.date, description: t.description, type: 'from-transaction' });
        seenPaymentIds.add(transactionId);
      }
    });
    const totalPayments = payments.reduce((s, p) => s + p.amount, 0);
    const remainingBalance = Math.max(0, billedAmount - totalPayments);
    history.push({
      billingDate: currentBillingDate,
      nextBillingDate,
      dueDate,
      billedAmount,
      exactBilledAmount,
      carryforward: carryforwardToNext,
      payments,
      totalPayments,
      remainingBalance,
      isSettled: remainingBalance === 0 && billedAmount > 0,
      isPartiallyPaid: totalPayments > 0 && remainingBalance > 0,
      isPastDue: dueDate < today && remainingBalance > 0,
      isCurrent: currentBillingDate <= today && nextBillingDate > today,
      transactions: cycleTransactions,
      expenses,
      income,
      transfers,
      initialDebt: isFirstCycle ? initialBalance : 0,
      daysUntilDue: differenceInDays(dueDate, today),
    });
    currentBillingDate = nextBillingDate;
    cycleCount++;
    isFirstCycle = false;
  }
  return history.reverse();
}

export const greeting = (date = new Date()) => {
  const h = date.getHours();
  return h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
};

export const daysUntil = (date) => {
  if (!date) return null;
  const d = date instanceof Date ? date : new Date(date);
  const a = new Date(); a.setHours(0, 0, 0, 0);
  const b = new Date(d); b.setHours(0, 0, 0, 0);
  return Math.round((b - a) / 86400000);
};

// Same conversion as the classic screens: a picked yyyy-MM-dd day is stored as an ISO timestamp.
export const isoFromDay = (day) => {
  const d = new Date(day);
  return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
};

// A yyyy-MM-dd input value as a local date (midnight where the person is).
export const localDay = (value) => {
  if (!value) return null;
  const [y, mo, d] = String(value).split('-').map(Number);
  return y && mo && d ? new Date(y, mo - 1, d) : null;
};

// Short number for tight spaces: 950, 1.2k, 34k, 1.5M.
export const compact = (n) => {
  const v = Math.abs(Number(n) || 0);
  if (v >= 1e6) return `${(v / 1e6).toFixed(1).replace(/\.0$/, '')}M`;
  if (v >= 1e3) return `${(v / 1e3).toFixed(v >= 1e4 ? 0 : 1).replace(/\.0$/, '')}k`;
  return String(Math.round(v));
};

// Accepts ISO strings, Date objects and Firestore timestamps.
export const toDate = (value) => {
  if (!value) return null;
  if (value instanceof Date) return value;
  if (typeof value.toDate === 'function') return value.toDate();
  if (typeof value === 'object' && 'seconds' in value) return new Date(value.seconds * 1000);
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
};

export const shortDate = (date) => (date ? format(date instanceof Date ? date : new Date(date), 'd MMM') : '');

// A stored day that may be a bare yyyy-MM-dd (read as that local day) or a full
// timestamp, as recurring due dates are saved by the classic screen.
export const storedDay = (value) => (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? localDay(value) : toDate(value));
