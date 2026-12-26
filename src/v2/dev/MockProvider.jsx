import React, { useMemo, useState } from 'react';
import { AppContext } from '../../context/AppContextFirebase';
import { calculateTotalCost } from '../../utils/emiCalculator';
import { billingHistory } from '../lib/finance';
import { lastWorkingDay } from '../lib/plan';

// Development-only sample data so the Spentro screens can be designed and
// checked without signing in or touching Firebase. Never shipped: V2App only
// imports this under import.meta.env.DEV.

const day = (offset, hour = 12) => { const d = new Date(); d.setDate(d.getDate() - offset); d.setHours(hour, 0, 0, 0); return d.toISOString(); };
const iso = (d) => d.toISOString();

const CATEGORIES = [
  { name: 'Food', icon: '🍔', color: '#f59e0b', type: 'expense' }, { name: 'Travel', icon: '✈️', color: '#3b82f6', type: 'expense' },
  { name: 'Bills', icon: '💳', color: '#ef4444', type: 'expense' }, { name: 'Shopping', icon: '🛍️', color: '#8b5cf6', type: 'expense' },
  { name: 'Entertainment', icon: '🎬', color: '#ec4899', type: 'expense' }, { name: 'Healthcare', icon: '🏥', color: '#10b981', type: 'expense' },
  { name: 'Education', icon: '📚', color: '#06b6d4', type: 'expense' }, { name: 'Transfer', icon: '💱', color: '#14b8a6', type: 'transfer' },
  { name: 'Interest', icon: '📉', color: '#f43f5e', type: 'expense' }, { name: 'Other', icon: '📦', color: '#6b7280', type: 'expense' },
  { name: 'Salary', icon: '💼', color: '#10b981', type: 'income' }, { name: 'Freelance', icon: '💻', color: '#06b6d4', type: 'income' },
];

function seed() {
  const lastBilling = new Date(); lastBilling.setDate(15); if (lastBilling > new Date()) lastBilling.setMonth(lastBilling.getMonth() - 1); lastBilling.setHours(0, 0, 0, 0);
  const wallets = [
    { id: 'w-everyday', name: 'Everyday', type: 'cash', balance: 12000, color: '#14b8a6', icon: '💼', creditLimit: 0 },
    { id: 'w-savings', name: 'Savings', type: 'cash', balance: 81720, color: '#f59e0b', icon: '🏦', creditLimit: 0 },
    { id: 'w-platinum', name: 'Platinum card', type: 'credit', balance: 0, color: '#8b5cf6', icon: '💳', creditLimit: 150000, billingDate: 15, dueDateDuration: 20, lastBillingDate: iso(lastBilling), payments: [{ id: 'pay-1', amount: 4000, date: day(9), billAmount: 12000, type: 'partial' }] },
  ];
  let n = 0;
  const t = (offset, category, amount, walletId, description, extra = {}) => ({ id: 'tx' + n++, type: 'expense', category, amount, walletId, description, date: day(offset, 9 + (n % 10)), userId: 'demo', ...extra });
  const transactions = [
    t(0, 'Food', 320, 'w-platinum', 'Corner Café'), t(0, 'Travel', 500, 'w-everyday', 'Metro recharge'),
    t(2, 'Salary', 8000, 'w-everyday', 'Freelance payment', { type: 'income', category: 'Freelance', tag: 'work' }),
    t(1, 'Food', 760, 'w-everyday', 'Beach shack lunch', { tag: 'vacation' }), t(9, 'Travel', 2400, 'w-platinum', 'Flight change fee', { tag: 'vacation' }),
    t(3, 'Bills', 2140.4, 'w-everyday', 'Electricity bill'), t(4, 'Shopping', 4990, 'w-platinum', 'Headphones', { tag: 'work' }),
    t(6, 'Food', 1540, 'w-platinum', 'Dinner'), t(8, 'Entertainment', 649, 'w-everyday', 'Netflix'), t(10, 'Food', 2460, 'w-everyday', 'Groceries'),
    t(12, 'Healthcare', 1500, 'w-everyday', 'Gym membership'), t(14, 'Travel', 3240, 'w-platinum', 'Train tickets'), t(18, 'Food', 900, 'w-platinum', 'Lunch'),
    t(22, 'Salary', 88000, 'w-everyday', 'November salary', { type: 'income', category: 'Salary' }),
    t(25, 'Shopping', 2890, 'w-platinum', 'Shoes'), t(28, 'Bills', 4300, 'w-platinum', 'Internet'), t(33, 'Food', 2180, 'w-platinum', 'Dinner'),
    t(38, 'Travel', 2900, 'w-everyday', 'Cab rides'), t(45, 'Shopping', 6490, 'w-platinum', 'Headset'), t(52, 'Salary', 88000, 'w-everyday', 'October salary', { type: 'income', category: 'Salary' }),
    { ...t(42, 'Shopping', 24000, 'w-platinum', 'Laptop'), id: 'tx-laptop', isEmiConverted: true, emiLoanId: 'emi-1', emiLoanNumber: 'EMI1096042210', excludeFromBilling: true },
  ];
  transactions.push(
    { id: 'tx-t1', type: 'expense', category: 'Transfer', amount: 10000, walletId: 'w-everyday', description: 'Wallet Transfer (To: Savings)', date: day(5), isTransfer: true, transferType: 'source_debit', tag: 'transfer', userId: 'demo' },
    { id: 'tx-t2', type: 'transfer', category: 'Transfer', amount: 10000, walletId: 'w-savings', description: 'Wallet Transfer (From: Everyday)', date: day(5), isTransfer: true, transferType: 'destination_credit', tag: 'transfer', userId: 'demo' },
  );
  const emiStart = new Date(); emiStart.setDate(15); emiStart.setMonth(emiStart.getMonth() + 1);
  const schedule = [0, 1, 2, 3, 4, 5].map((m) => ({ month: m + 1, emiDate: iso(new Date(emiStart.getFullYear(), emiStart.getMonth() + m - 2, 15)), principalAmount: 3900 + m * 60, interestAmount: 360 - m * 60, igstOnInterest: (360 - m * 60) * 0.18, totalPayable: 4277.8 - m * 10.4, emiAmount: 4213, status: m < 2 ? 'paid' : 'pending' }));
  // Five earlier months of everyday spending and salary, so trends and forecasts have history.
  for (let k = 2; k <= 6; k++) {
    const b = 30 * k;
    transactions.push(
      t(b + 2, 'Food', 2100 + k * 180, 'w-everyday', 'Groceries'), t(b + 9, 'Food', 1400 + (k % 3) * 260, 'w-everyday', 'Dinner out'),
      t(b + 16, 'Food', 900 + k * 70, 'w-everyday', 'Lunch'), t(b + 5, 'Travel', 1800 + (k % 2) * 900, 'w-everyday', 'Fuel'),
      t(b + 11, 'Bills', 2050 + k * 40, 'w-everyday', 'Electricity bill'), t(b + 20, 'Salary', 88000, 'w-everyday', 'Salary', { type: 'income', category: 'Salary' }),
    );
  }
  // Same-amount payments about a month apart, so Recurring can find them in history.
  transactions.push(
    t(14, 'Entertainment', 119, 'w-everyday', 'Spotify'), t(44, 'Entertainment', 119, 'w-everyday', 'Spotify'), t(74, 'Entertainment', 119, 'w-everyday', 'Spotify'),
    t(38, 'Entertainment', 649, 'w-everyday', 'Netflix'),
    t(5, 'Bills', 599, 'w-everyday', 'Broadband'),
    // A power bill saved under another name: it still counts for the repeat.
    t(41, 'Bills', 2150, 'w-everyday', 'KSEB electricity'),
    // A 28-day recharge, and gas refills whose gap moves.
    t(4, 'Bills', 299, 'w-everyday', 'Mobile recharge'), t(32, 'Bills', 299, 'w-everyday', 'Mobile recharge'), t(60, 'Bills', 299, 'w-everyday', 'Mobile recharge'), t(88, 'Bills', 299, 'w-everyday', 'Mobile recharge'),
    t(6, 'Bills', 910, 'w-everyday', 'Gas refill'), t(55, 'Bills', 905, 'w-everyday', 'Gas refill'), t(97, 'Bills', 905, 'w-everyday', 'Gas refill'), t(158, 'Bills', 890, 'w-everyday', 'Gas refill'),
    // A recharge saved under changing names, tags and a price rise (₹375 to
    // ₹399), next to a ₹199 one for someone else: the saved repeat counts
    // its own, and the other is found as its own repeat.
    t(3, 'Bills', 395, 'w-everyday', 'Mine airtel recharge', { tag: 'Mine, airtel' }), t(31, 'Bills', 398, 'w-everyday', 'Airtel recharge mine', { tag: 'Recharge, mine' }),
    t(59, 'Bills', 399, 'w-everyday', 'Airtel unlimited', { tag: 'Airtel' }), t(87, 'Bills', 399, 'w-everyday', 'airtel me unlimited', { tag: 'airtel, me' }),
    t(115, 'Bills', 375, 'w-everyday', 'Airtel recharge me', { tag: 'AIRTEL' }), t(143, 'Bills', 375, 'w-everyday', 'Recharge airtel', { tag: 'Recharge' }),
    t(10, 'Bills', 199, 'w-everyday', 'Airtel mum', { tag: 'Airtel, mum' }), t(40, 'Bills', 199, 'w-everyday', 'Mum airtel recharge', { tag: 'mum' }), t(70, 'Bills', 199, 'w-everyday', 'airtel mum', { tag: 'Mum' }),
    // Tags spelt different ways, to tidy.
    t(2, 'Food', 60, 'w-everyday', 'Tea and snacks', { tag: 'Snacks' }), t(7, 'Food', 45, 'w-everyday', 'Evening snack', { tag: 'snack' }), t(11, 'Food', 80, 'w-everyday', 'Samosa', { tag: 'snacks' }),
    t(13, 'Food', 120, 'w-everyday', 'Breakfast', { tag: 'breakfast' }), t(19, 'Food', 90, 'w-everyday', 'Brkfst', { tag: 'beakfast' }),
    t(23, 'Food', 1460, 'w-everyday', 'Weekly groceries', { tag: 'Groceries' }), t(27, 'Food', 980, 'w-everyday', 'Lulu groceries', { tag: 'grocery, Lulu' }), t(35, 'Food', 1120, 'w-everyday', 'Lulu', { tag: 'lulu' }),
    // Rent coming in on the 5th, one entry with a typo in its name.
    t(21, 'Salary', 12000, 'w-everyday', 'Rent from tenant', { type: 'income', category: 'Freelance', tag: 'rent' }), t(51, 'Salary', 12000, 'w-everyday', 'Rent from tennant', { type: 'income', category: 'Freelance', tag: 'rent' }),
    t(81, 'Salary', 12000, 'w-everyday', 'Rent from tenant', { type: 'income', category: 'Freelance', tag: 'rent' }), t(112, 'Salary', 12000, 'w-everyday', 'Rent from tenant', { type: 'income', category: 'Freelance', tag: 'rent' }),
    // A meter-read bill every two months, the amount moving with use.
    t(37, 'Bills', 1374, 'w-everyday', 'KSEB Bill', { tag: 'KSEB' }), t(99, 'Bills', 961, 'w-everyday', 'KSEB Bill', { tag: 'KSEB' }), t(160, 'Bills', 894, 'w-everyday', 'KSEB Bill', { tag: 'KSEB' }),
    t(221, 'Bills', 829, 'w-everyday', 'KSEB Bill', { tag: 'KSEB' }), t(282, 'Bills', 1030, 'w-everyday', 'KSEB Bill', { tag: 'KSEB' }),
    t(9, 'Travel', 40, 'w-everyday', 'Parking', { tag: '40' }), t(130, 'Shopping', 640, 'w-everyday', 'Frescokart order', { tag: 'Frescokart' }), t(20, 'Bills', 300, 'w-everyday', 'Water bill', { tag: 'bills' }),
    // Two same-price orders a month apart: found, but likely chance.
    t(16, 'Food', 486, 'w-everyday', 'Swiggy Instamart'), t(46, 'Food', 486, 'w-everyday', 'Swiggy Instamart'),
  );
  const sum = (k) => schedule.reduce((a, e) => a + e[k], 0);
  const emiLoans = [
    { id: 'emi-1', walletId: 'w-platinum', transactionId: 'tx-laptop', transactionDescription: 'Laptop', loanNumber: 'EMI1096042210', principalAmount: 24000, interestRatePA: 18, igstRate: 18, tenureMonths: 6, monthlyEMI: 4213, outstandingPrincipal: 16236, paidEMIs: 2, remainingEMIs: 4, status: 'active', schedule,
      loanBookingDate: day(42), statementDate: schedule[0].emiDate, totalInterest: sum('interestAmount'), totalIGSTOnInterest: sum('igstOnInterest'), processingFee: 299, igstOnProcessingFee: 53.82, totalCost: 24000 + sum('interestAmount') + sum('igstOnInterest') + 352.82,
      upcomingCharges: [{ key: 'processing_fee', label: 'Processing fee', amount: 299, scheduledDate: day(40), posted: true, postedDate: day(40) }, { key: 'processing_fee_igst', label: 'IGST on processing fee', amount: 53.82, scheduledDate: day(40), posted: false }] },
    { id: 'emi-0', walletId: 'w-platinum', transactionId: 'tx-phone-gone', transactionDescription: 'Phone', loanNumber: 'EMI0711220468', principalAmount: 18000, interestRatePA: 16, tenureMonths: 3, outstandingPrincipal: 0, paidEMIs: 3, remainingEMIs: 0, status: 'completed', totalCost: 19640, upcomingCharges: [],
      schedule: [1, 2, 3].map((mo) => ({ month: mo, emiDate: day(200 - mo * 30), principalAmount: 6000, interestAmount: 240 - mo * 40, igstOnInterest: (240 - mo * 40) * 0.18, totalPayable: 6240 - mo * 40, status: 'paid' })) },
  ];
  const notifications = [
    { id: 'n1', type: 'warning', title: 'Card bill due soon', message: 'Your Platinum card bill is due in 5 days.', createdAt: day(0, 9), read: false },
    { id: 'n2', type: 'info', title: 'Upcoming Recurring Expense', message: 'Netflix is due in 3 days', createdAt: day(0, 8), read: false },
    { id: 'n3', type: 'warning', title: 'Budget almost used', message: 'Food is at 94% of its budget.', createdAt: day(1, 19), read: false },
    { id: 'n4', type: 'success', title: 'Goal Achieved! 🎉', message: "Congratulations! You've reached your goal: New phone", createdAt: day(10), read: true },
    { id: 'n5', type: 'error', title: 'Over budget', message: 'Shopping went over its budget.', createdAt: day(4), read: true },
  ];
  // Goals saved the way Firestore returns them: createdAt as a Timestamp (toDate),
  // as a cached {seconds} object, or as a plain string.
  const ago = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return d; };
  const ahead = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
  const goals = [
    { id: 'goal-goa', name: 'Goa trip', targetAmount: 60000, targetDate: ahead(105), category: 'Other', achieved: false, createdAt: { toDate: () => ago(21) } },
    { id: 'goal-fund', name: 'Emergency fund', targetAmount: 400000, targetDate: ahead(396), category: 'Other', achieved: false, createdAt: { seconds: Math.floor(ago(100).getTime() / 1000), nanoseconds: 0 } },
    { id: 'goal-phone', name: 'New phone', targetAmount: 45000, targetDate: ahead(-3), category: 'Other', achieved: false, createdAt: ago(60).toISOString() },
  ];
  // Recurring items saved the two ways the classic screen stores nextDue: a bare
  // yyyy-MM-dd from the date picker, or a full timestamp.
  const dayIn = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const recurringTransactions = [
    { id: 'rec-salary', type: 'income', description: 'Salary', category: 'Salary', amount: 88000, frequency: 'monthly', dayRule: 'last-working-day', reminder: false,
      nextDue: (() => { const now = new Date(); now.setHours(0, 0, 0, 0); let d = lastWorkingDay(now); if (d < now) d = lastWorkingDay(new Date(now.getFullYear(), now.getMonth() + 1, 1)); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })() },
    { id: 'rec-netflix', description: 'Netflix', category: 'Entertainment', amount: 649, frequency: 'monthly', nextDue: dayIn(3), reminder: true, walletId: 'w-platinum' },
    { id: 'rec-gym', description: 'Gym membership', category: 'Healthcare', amount: 1500, frequency: 'monthly', nextDue: dayIn(2), reminder: true },
    { id: 'rec-internet', description: 'Internet', category: 'Bills', amount: 999, frequency: 'monthly', nextDue: dayIn(-2), reminder: false },
    // Paid (an entry on its date) but never marked paid: shown as paid, next month.
    { id: 'rec-broadband', description: 'Broadband', category: 'Bills', amount: 599, frequency: 'monthly', nextDue: dayIn(-5), reminder: true },
    // Saved at its old price; its entries say ₹398 now.
    { id: 'rec-airtel', description: 'Airtel recharge me', category: 'Bills', amount: 375, frequency: 'monthly', nextDue: dayIn(25), reminder: false },
    { id: 'rec-power', description: 'Electricity bill', category: 'Bills', amount: 2140, frequency: 'monthly', nextDue: ahead(21) + 'T00:00:00.000Z', reminder: true },
    { id: 'rec-water', description: 'Water bill', category: 'Bills', amount: 780, frequency: 'bimonthly', nextDue: dayIn(24), reminder: true, type: 'expense' },
    { id: 'rec-insure', description: 'Health insurance', category: 'Healthcare', amount: 14400, frequency: 'yearly', nextDue: new Date(Date.now() + 100 * 86400000).toISOString(), reminder: false },
    // One with an end, one paused and one ended early.
    { id: 'rec-course', description: 'Spanish course', category: 'Education', amount: 2500, frequency: 'monthly', nextDue: dayIn(9), endsOn: dayIn(70), reminder: true },
    { id: 'rec-hotstar', description: 'Hotstar', category: 'Entertainment', amount: 299, frequency: 'monthly', nextDue: dayIn(-6), reminder: true, paused: true, pausedOn: dayIn(-10) },
    { id: 'rec-oldphone', description: 'Old phone plan', category: 'Bills', amount: 399, frequency: 'monthly', nextDue: dayIn(12), endsOn: dayIn(-20), stoppedOn: dayIn(-19), reminder: false },
  ];
  const sharedExpenses = [
    { id: 'split-olive', description: 'Dinner at Olive', totalAmount: 4800, category: 'Food', date: day(8), createdAt: day(8), participants: [{ name: 'You', amount: 1200, paid: true }, { name: 'Riya', amount: 1200, paid: true }, { name: 'Sam', amount: 1200, paid: false }, { name: 'Dev', amount: 1200, paid: false }] },
    { id: 'split-goa', description: 'Goa stay', totalAmount: 18000, category: 'Travel', date: day(24), createdAt: day(24), participants: [{ name: 'You', amount: 6000, paid: true }, { name: 'Riya', amount: 6000, paid: true }, { name: 'Sam', amount: 6000, paid: true }] },
  ];
  const receiptSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="320"><rect width="240" height="320" fill="#fffdf6"/><text x="120" y="40" font-family="monospace" font-size="18" text-anchor="middle">SUPERMART</text><text x="20" y="90" font-family="monospace" font-size="13">Groceries   1,284.00</text><text x="20" y="115" font-family="monospace" font-size="13">Dairy         362.50</text><text x="20" y="140" font-family="monospace" font-size="13">Bakery        200.00</text><text x="20" y="190" font-family="monospace" font-size="15">TOTAL     1,846.50</text></svg>`;
  const receipts = [
    { id: 'rcpt-1', file: 'data:image/svg+xml;base64,' + btoa(receiptSvg), transactionData: { type: 'expense', amount: 1846.5, category: 'Food', description: 'SuperMart', date: day(7), source: 'receipt' }, scannedAt: day(7), uploadedAt: day(7) },
  ];
  // Healthcare has no limit, so Smart budget can suggest a first one.
  const budgets = { Food: 12000, Travel: 8000, Bills: 10000, Shopping: 9000, Entertainment: 5000, Education: 4000, Other: 2000 };
  // Ten earlier months on the card, a refund, the EMI instalments and the fee
  // already on it, and older bills paid ten days after each statement, so
  // Billing history has statements to chart.
  for (let k = 2; k <= 11; k++) {
    const b = 30 * k;
    transactions.push(
      t(b + 3, 'Food', 1200 + (k % 4) * 350, 'w-platinum', 'Restaurants'),
      t(b + 8, 'Shopping', 1500 + ((k * 7) % 5) * 900, 'w-platinum', 'Online order'),
      t(b + 13, 'Travel', 800 + (k % 3) * 1100, 'w-platinum', 'Cabs'),
      t(b + 19, 'Bills', 1299, 'w-platinum', 'Phone plan'),
      t(b + 24, 'Entertainment', 499 + (k % 2) * 300, 'w-platinum', 'Movies'),
    );
  }
  transactions.push(t(97, 'Shopping', 1800, 'w-platinum', 'Refund: returned jacket', { type: 'income' }));
  schedule.filter((e) => e.status === 'paid' && new Date(e.emiDate) <= new Date()).forEach((e) => {
    const next = new Date(e.emiDate); next.setDate(next.getDate() + 1);
    transactions.push(
      { id: `tx-emi-p${e.month}`, type: 'expense', category: 'Bills', amount: e.principalAmount, walletId: 'w-platinum', description: `EMI principal - EMI1096042210 (Month ${e.month})`, date: e.emiDate, tag: 'emi-principal', emiLoanId: 'emi-1', affectsCreditUsed: false, userId: 'demo' },
      { id: `tx-emi-i${e.month}`, type: 'expense', category: 'Interest', amount: e.interestAmount, walletId: 'w-platinum', description: `EMI interest - EMI1096042210 (Month ${e.month})`, date: e.emiDate, tag: 'emi-interest', emiLoanId: 'emi-1', userId: 'demo' },
      { id: `tx-emi-g${e.month}`, type: 'expense', category: 'Bills', amount: Math.round(e.igstOnInterest * 100) / 100, walletId: 'w-platinum', description: `IGST on EMI interest - EMI1096042210 (Month ${e.month})`, date: iso(next), tag: 'emi-igst', emiLoanId: 'emi-1', userId: 'demo' },
    );
  });
  transactions.push({ id: 'tx-emi-fee', type: 'expense', category: 'Bills', amount: 299, walletId: 'w-platinum', description: 'Processing fee - EMI1096042210', date: day(40), tag: 'emi-processing-fee', emiLoanId: 'emi-1', emiChargeType: 'processing_fee', userId: 'demo' });
  const card = wallets.find((w) => w.id === 'w-platinum');
  const monthAgo = new Date(); monthAgo.setDate(monthAgo.getDate() - 32);
  billingHistory(card, transactions).filter((c) => !c.isCurrent && c.billedAmount > 0 && c.nextBillingDate < monthAgo).forEach((c, i) => {
    const paidOn = new Date(c.nextBillingDate); paidOn.setDate(paidOn.getDate() + 10); paidOn.setHours(10, 0, 0, 0);
    transactions.push({ id: `tx-billpay-${i}`, type: 'income', category: 'Bill Payment', tag: 'bill-payment', amount: c.billedAmount, walletId: 'w-platinum', description: 'Card bill paid', date: iso(paidOn), userId: 'demo' });
  });
  return { wallets, transactions, emiLoans, notifications, goals, budgets, recurringTransactions, sharedExpenses, receipts, categories: CATEGORIES };
}

export default function MockProvider({ children }) {
  const [data, setData] = useState(seed);
  const [selectedWallet, setSelectedWallet] = useState('w-everyday');
  // ?savefail makes saving the currency, profile name or a budget fail.
  const [prefs, setPrefs] = useState({ currency: 'INR', darkMode: false, name: 'Alex Morgan', settings: { notifications: true, aiInsights: true } });
  const [ui, setUi] = useState({ searchQuery: '', filterCategory: 'All', filterWallet: 'All', dateRange: { from: null, to: null }, sortBy: 'date', sortOrder: 'desc' });

  const value = useMemo(() => {
    const upd = (patch) => setData((d) => ({ ...d, ...patch(d) }));
    const base = {
      user: { uid: 'demo', displayName: prefs.name, email: 'alex@example.com', providerData: [{ providerId: 'google.com' }] },
      userData: { name: prefs.name, email: 'alex@example.com', currency: prefs.currency, createdAt: '2026-01-12T16:11:00.000Z' },
      loading: false, dataLoading: false, currency: prefs.currency, darkMode: prefs.darkMode, categories: CATEGORIES, selectedWallet,
      recurringTransactions: [], sharedExpenses: [], receipts: [], settings: prefs.settings,
      ...data, ...ui,
      setSelectedWallet,
      addTransaction: async (tx) => upd((d) => ({ transactions: [{ ...tx, id: 'tx' + Date.now() + Math.random(), walletId: String(tx.walletId || selectedWallet), date: tx.date || new Date().toISOString() }, ...d.transactions] })),
      updateTransaction: async (id, u) => upd((d) => ({ transactions: d.transactions.map((x) => (x.id === id ? { ...x, ...u } : x)) })),
      deleteTransaction: async (id) => upd((d) => {
        const gone = d.transactions.find((x) => x.id === id);
        let transactions = d.transactions.filter((x) => x.id !== id);
        let { wallets } = d;
        if (gone && gone.paymentId) {
          transactions = transactions.filter((x) => x.paymentId !== gone.paymentId);
          wallets = wallets.map((w) => ({ ...w, payments: (w.payments || []).filter((p) => String(p.id) !== String(gone.paymentId)) }));
        }
        return { transactions, wallets };
      }),
      syncEMILoanPostings: async () => false,
      postEMICharge: async (loanId, key, date) => upd((d) => {
        const loan = d.emiLoans.find((l) => l.id === loanId);
        const charge = loan && (loan.upcomingCharges || []).find((c) => c.key === key);
        if (!charge || charge.posted) return {};
        const when = new Date(date).toISOString();
        return {
          emiLoans: d.emiLoans.map((l) => (l.id === loanId ? { ...l, upcomingCharges: l.upcomingCharges.map((c) => (c.key === key ? { ...c, posted: true, postedDate: when, scheduledDate: when } : c)) } : l)),
          transactions: [{ id: 'tx' + Date.now(), walletId: loan.walletId, type: 'expense', category: 'Bills', amount: charge.amount, date: when, description: `${charge.label} - ${loan.loanNumber}`, tag: 'emi-processing-fee', emiLoanId: loanId, emiChargeType: key }, ...d.transactions],
        };
      }),
      deleteEMILoan: async (id) => upd((d) => {
        const loan = d.emiLoans.find((l) => l.id === id);
        const gen = ['emi-processing-fee', 'emi-principal', 'emi-interest', 'emi-igst', 'emi-payment'];
        return {
          emiLoans: d.emiLoans.filter((l) => l.id !== id),
          transactions: d.transactions.filter((t) => !(t.emiLoanId === id && gen.includes(t.tag))).map((t) => (loan && String(t.id) === String(loan.transactionId) ? { ...t, isEmiConverted: false, emiLoanId: null, emiLoanNumber: null, excludeFromBilling: false } : t)),
        };
      }),
      editEMILoanDetails: async (id, data) => upd((d) => ({ emiLoans: d.emiLoans.map((l) => (l.id === id ? { ...l, interestRatePA: data.interestRatePA, tenureMonths: data.tenureMonths, processingFee: data.processingFee, igstRate: data.igstRate, loanBookingDate: data.loanBookingDate, statementDate: data.statementDate } : l)) })),
      addWallet: async (w) => upd((d) => ({ wallets: [...d.wallets, { ...w, id: 'w' + Date.now() }] })),
      deleteWallet: async (id) => upd((d) => ({ wallets: d.wallets.filter((w) => w.id !== id) })),
      addEMILoan: async (loan) => upd((d) => {
        const id = 'emi' + Date.now();
        // Same schedule and fee charges as buildEMILoanPayload in the real context.
        const totals = calculateTotalCost(loan.principalAmount, loan.interestRatePA, loan.tenureMonths, loan.processingFee || 0, loan.igstRate ?? 18, loan.firstEMIDate || loan.statementDate, { loanBookingDate: loan.loanBookingDate, statementDate: loan.statementDate, firstPaymentDate: loan.firstPaymentDate });
        const on = String(loan.statementDate || '').slice(0, 10);
        const upcomingCharges = [
          totals.processingFee > 0 && { key: 'processing_fee', label: 'Processing fee', amount: totals.processingFee, scheduledDate: on, posted: false, postedDate: null },
          totals.igstOnProcessingFee > 0 && { key: 'processing_fee_igst', label: 'IGST on processing fee', amount: totals.igstOnProcessingFee, scheduledDate: on, posted: false, postedDate: null },
        ].filter(Boolean);
        return {
          emiLoans: [...d.emiLoans, { id, ...loan, transactionDescription: (d.transactions.find((t) => t.id === loan.transactionId) || {}).description, loanNumber: 'EMI' + Date.now(), monthlyEMI: totals.monthlyEMI, totalInterest: totals.totalInterest, totalIGSTOnInterest: totals.totalIGSTOnInterest, igstOnProcessingFee: totals.igstOnProcessingFee, totalCost: totals.totalCost, outstandingPrincipal: loan.principalAmount, paidEMIs: 0, remainingEMIs: loan.tenureMonths, status: 'active', schedule: totals.schedule, upcomingCharges }],
          transactions: d.transactions.map((t) => (t.id === loan.transactionId ? { ...t, isEmiConverted: true, emiLoanId: id, excludeFromBilling: true } : t)),
        };
      }),
      walletTransfer: async ({ sourceWalletId, destinationWalletId, amount, interest, description, date }) => upd((d) => {
        const name = (wid) => (d.wallets.find((w) => w.id === wid) || {}).name || 'Wallet';
        const add = [
          { id: 'tx' + Date.now() + 'a', type: 'expense', category: 'Transfer', amount: +amount, walletId: sourceWalletId, description: `${description} (To: ${name(destinationWalletId)})`, date, isTransfer: true, transferType: 'source_debit', tag: 'transfer' },
          ...(interest > 0 ? [{ id: 'tx' + Date.now() + 'b', type: 'expense', category: 'Interest', amount: +interest, walletId: sourceWalletId, description: `${description} - Interest/Fee`, date, isTransfer: true, transferType: 'interest', tag: 'transfer' }] : []),
          { id: 'tx' + Date.now() + 'c', type: 'transfer', category: 'Transfer', amount: +amount, walletId: destinationWalletId, description: `${description} (From: ${name(sourceWalletId)})`, date, isTransfer: true, transferType: 'destination_credit', tag: 'transfer' },
        ];
        return { transactions: [...add, ...d.transactions] };
      }),
      updateWallet: async (id, u) => upd((d) => ({ wallets: d.wallets.map((w) => (w.id === id ? { ...w, ...u } : w)) })),
      markNotificationRead: async (id) => upd((d) => ({ notifications: d.notifications.map((x) => (x.id === id ? { ...x, read: true } : x)) })),
      deleteNotification: async (id) => upd((d) => ({ notifications: d.notifications.filter((x) => x.id !== id) })),
      clearAllNotifications: async () => upd(() => ({ notifications: [] })),
      addNotification: async (n) => upd((d) => ({ notifications: [{ ...n, id: 'n' + Date.now(), read: false, createdAt: new Date().toISOString() }, ...d.notifications] })),
      addRecurringTransaction: async (r) => upd((d) => ({ recurringTransactions: [...d.recurringTransactions, { ...r, id: 'rec' + Date.now() }] })),
      updateRecurringTransaction: async (id, u) => upd((d) => ({ recurringTransactions: d.recurringTransactions.map((r) => (r.id === id ? { ...r, ...u } : r)) })),
      deleteRecurringTransaction: async (id) => upd((d) => ({ recurringTransactions: d.recurringTransactions.filter((r) => r.id !== id) })),
      addSharedExpense: async (e) => upd((d) => ({ sharedExpenses: [...d.sharedExpenses, { ...e, id: 'split' + Date.now(), createdAt: new Date().toISOString() }] })),
      updateSharedExpense: async (id, u) => upd((d) => ({ sharedExpenses: d.sharedExpenses.map((e) => (e.id === id ? { ...e, ...u } : e)) })),
      deleteSharedExpense: async (id) => upd((d) => ({ sharedExpenses: d.sharedExpenses.filter((e) => e.id !== id) })),
      addReceipt: async (r) => upd((d) => ({ receipts: [...d.receipts, { ...r, id: 'rcpt' + Date.now(), uploadedAt: new Date().toISOString() }] })),
      setBudget: async (category, amount) => {
        if (new URLSearchParams(window.location.search).has('savefail')) { await new Promise((r) => setTimeout(r, 250)); throw new Error('Sample failure'); }
        upd((d) => ({ budgets: { ...d.budgets, [category]: amount } }));
      },
      setCurrency: async (currency) => {
        setPrefs((p) => ({ ...p, currency }));
        await new Promise((r) => setTimeout(r, 250));
        if (new URLSearchParams(window.location.search).has('savefail')) throw new Error('Sample failure');
      },
      toggleDarkMode: () => setPrefs((p) => ({ ...p, darkMode: !p.darkMode })),
      updateSettings: (u) => setPrefs((p) => ({ ...p, settings: { ...p.settings, ...u } })),
      saveProfileName: async (uid, name) => {
        await new Promise((r) => setTimeout(r, 300));
        if (new URLSearchParams(window.location.search).has('savefail')) throw new Error('Sample failure');
        setPrefs((p) => ({ ...p, name }));
      },
      dispatch: (action) => { if (action && action.type === 'SET_USER_DATA' && action.payload && action.payload.name) setPrefs((p) => ({ ...p, name: action.payload.name })); },
      addCategory: async (c) => {
        if (data.categories.some((x) => x.name === c.name)) throw new Error('Category with this name already exists');
        upd((d) => ({ categories: [...d.categories, c] }));
      },
      updateCategory: async (oldName, u) => upd((d) => ({ categories: d.categories.map((x) => (x.name === oldName ? { ...x, ...u } : x)) })),
      deleteCategory: async (name) => {
        if (data.transactions.some((t) => t.category === name)) throw new Error('Cannot delete category that is used in transactions');
        upd((d) => ({ categories: d.categories.filter((x) => x.name !== name) }));
      },
      // Stands in for Gemini so sample data is never sent anywhere. ?mock&noai acts as if
      // Gemini is not set up (built-in rules take over); ?mock&aifail makes the call throw.
      // Stands in for reading receipts with Gemini. ?mock&noai: not set up; &aifail: the read
      // fails; &notreceipt: not a receipt; &usd: a receipt in another currency.
      receiptReaderReady: !new URLSearchParams(window.location.search).has('noai'),
      readReceiptWithGemini: async (dataUrl, { categories: cats = [] } = {}) => {
        await new Promise((r) => setTimeout(r, 1200));
        const q = new URLSearchParams(window.location.search);
        if (!/^data:image\//.test(dataUrl || '')) throw new Error('Not an image');
        if (q.has('aifail')) throw new Error('Sample failure');
        if (q.has('notreceipt')) return { isReceipt: false, merchant: '', total: null, date: '', currency: '', category: '', confidence: 0.2 };
        const d = new Date(); d.setDate(d.getDate() - 2);
        const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        return { isReceipt: true, merchant: 'Fresh Basket', total: 1846.5, date, currency: q.has('usd') ? 'USD' : 'INR', category: cats.some((c) => c.name === 'Food') ? 'Food' : '', confidence: 0.93 };
      },
      generateAIInsightsWithGemini: async () => {
        await new Promise((r) => setTimeout(r, 900));
        const q = new URLSearchParams(window.location.search);
        if (q.has('aifail')) throw new Error('Sample failure');
        if (q.has('noai')) return null;
        return [
          { type: 'error', category: 'Shopping', message: 'Shopping is over its limit this month, mostly from Headphones. Pause big buys until next month.', icon: '🛍️', color: '#8b5cf6' },
          { type: 'warning', category: 'Food', message: 'Food is close to its budget with most of the month still ahead.', icon: '🍔', color: '#f59e0b' },
          { type: 'success', category: 'Overall', message: 'You kept about half of what came in last month. Nice work.', icon: '📊', color: '#3b82f6' },
          { type: 'info', category: 'Travel', message: 'Travel is lower than October. Metro is now your main cost.', icon: '✈️', color: '#3b82f6' },
        ];
      },
      addGoal: async (g) => upd((d) => ({ goals: [{ ...g, id: 'goal' + Date.now(), achieved: false, createdAt: new Date().toISOString() }, ...d.goals] })),
      updateGoal: async (id, u) => upd((d) => ({ goals: d.goals.map((g) => (g.id === id ? { ...g, ...u } : g)) })),
      deleteGoal: async (id) => upd((d) => ({ goals: d.goals.filter((g) => g.id !== id) })),
      setSearchQuery: (searchQuery) => setUi((u) => ({ ...u, searchQuery })), setFilterCategory: (filterCategory) => setUi((u) => ({ ...u, filterCategory })),
      setFilterWallet: (filterWallet) => setUi((u) => ({ ...u, filterWallet })), setDateRange: (dateRange) => setUi((u) => ({ ...u, dateRange })),
      setSortBy: (sortBy) => setUi((u) => ({ ...u, sortBy })), setSortOrder: (sortOrder) => setUi((u) => ({ ...u, sortOrder })),
    };
    // Anything else a classic screen asks for becomes a harmless no-op.
    return new Proxy(base, { get: (o, k) => (k in o ? o[k] : typeof k === 'string' ? async () => {} : undefined) });
  }, [data, ui, selectedWallet, prefs]);

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}
