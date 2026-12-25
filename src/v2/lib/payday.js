// What each pay leaves once the credit card bills it has to cover are paid.
//
// The pay is the biggest income the person marked as repeating (Recurring),
// on the day its rule gives (the month's last working day, for example). A
// card bill is paid from the last pay before its due date, so each pay covers
// the bills due from that pay day up to the next one.
//
// A card's bills are worked out the way the bank makes them:
// - the statement already made: what is still unpaid on it (the card's own
//   unpaid figure);
// - the cycle still open: spent so far, EMI instalments that post on the
//   statement day, EMI fees still to add, card repeats still to come, and
//   (optionally) the rest of the card's usual purchases;
// - later cycles: EMI instalments, repeats and usual purchases.
import { addDays, startOfDay, getDaysInMonth } from 'date-fns';
import { getWalletSummary, getBillingCycleDates, cycleDateOf } from '../../utils/helpers';
import { billingHistory, statementParts, chargeKind, sameId, storedDay } from './finance';
import { freqOf, kindOf, perMonth, occurrencesIn, emiPostingDate, liveRepeats, endOf } from './plan';

const amt = (v) => Number(v) || 0;

// The income repeat taken as the pay: the biggest one by month that isn't
// paused or ended.
export function mainPay(recurring) {
  const list = liveRepeats(recurring).filter((r) => r && kindOf(r) === 'income' && amt(r.amount) > 0 && !freqOf(r.frequency).weeks && storedDay(r.nextDue));
  return list.sort((a, b) => amt(b.amount) * perMonth(freqOf(b.frequency)) - amt(a.amount) * perMonth(freqOf(a.frequency)))[0] || null;
}

// The dates an item lands on in [start, end), not counting those before its
// saved due date (those were marked paid or received already), or after its
// last day.
function datesOf(r, start, end, { settled = true } = {}) {
  const due = storedDay(r.nextDue);
  if (!due) return [];
  const anchor = startOfDay(due);
  const stop = endOf(r);
  return occurrencesIn(anchor, freqOf(r.frequency), start, addDays(end, -1), r).filter((d) => d < end && (!settled || d >= anchor) && (!stop || d <= stop));
}

// A statement date k months after `base`, on the card's billing day (or the
// month's last day when it is shorter).
const statementAt = (base, k, day) => {
  const first = new Date(base.getFullYear(), base.getMonth() + k, 1);
  return new Date(first.getFullYear(), first.getMonth(), Math.min(day, getDaysInMonth(first)));
};

// The card's usual purchases on one statement: the average of its last three
// closed statements that had any.
export function usualPurchases(wallet, transactions) {
  const closed = billingHistory(wallet, transactions || []).filter((c) => !c.isCurrent);
  const recent = closed.map((c) => statementParts(c).parts.buy - (c.initialDebt || 0)).filter((v) => v > 0).slice(0, 3);
  return { amount: recent.length ? recent.reduce((s, v) => s + v, 0) / recent.length : 0, statements: recent.length };
}

// The bills of one card that fall due up to `until`.
export function cardBills({ wallet, transactions = [], emiLoans = [], recurring = [], until, now = new Date(), likely = true }) {
  const day = Number(wallet && wallet.billingDate);
  if (!wallet || wallet.type !== 'credit' || !day || !until) return [];
  const today = startOfDay(now);
  const dueDays = Number(wallet.dueDateDuration ?? 20);
  const dates = getBillingCycleDates(day, wallet.lastBillingDate || null, dueDays);
  if (!dates) return [];
  let last = startOfDay(dates.lastBillingDate);
  while (statementAt(last, 1, day) <= today) last = statementAt(last, 1, day);
  const summary = getWalletSummary(wallet, transactions, emiLoans);
  const usual = usualPurchases(wallet, transactions);
  const mine = (transactions || []).filter((t) => t && sameId(t.walletId, wallet.id));
  const loans = (emiLoans || []).filter((l) => l && l.status === 'active' && sameId(l.walletId, wallet.id));
  const repeats = (recurring || []).filter((r) => r && kindOf(r) === 'expense' && r.walletId != null && r.walletId !== '' && sameId(r.walletId, wallet.id));
  const bills = [];

  const unpaid = Math.max(0, amt(summary.unpaidBillAmount));
  if (unpaid > 0) {
    bills.push({ key: `${wallet.id}-made`, card: wallet, kind: 'made', from: statementAt(last, -1, day), statementDate: last, dueDate: addDays(last, dueDays), parts: { billed: unpaid }, total: unpaid, items: [] });
  }

  for (let k = 0; k < 14; k++) {
    const from = statementAt(last, k, day);
    const to = statementAt(last, k + 1, day);
    const dueDate = addDays(to, dueDays);
    if (dueDate >= until) break;
    const open = k === 0;
    const sofar = open ? Math.max(0, amt(summary.unbilledAmount)) : 0;
    const boughtSoFar = open
      ? mine.filter((t) => t.type === 'expense' && !t.excludeFromBilling && (!t.isTransfer || t.transferType === 'interest') && chargeKind(t) === 'buy' && cycleDateOf(t) >= from).reduce((s, t) => s + amt(t.amount), 0)
      : 0;
    const items = [];
    let emi = 0;
    let fees = 0;
    loans.forEach((loan) => {
      (loan.schedule || []).forEach((e) => {
        if (!e || e.status === 'paid') return;
        const posted = emiPostingDate(loan, e);
        if (!posted) return;
        const p = startOfDay(posted);
        const billedOn = addDays(p, -1);
        const gstOn = addDays(p, 1);
        let v = 0;
        if (billedOn >= from && billedOn < to) v += amt(e.principalAmount) + amt(e.interestAmount);
        if (gstOn >= from && gstOn < to) v += amt(e.igstOnInterest);
        if (v > 0) { emi += v; items.push({ kind: 'emi', name: `${loan.transactionDescription || 'Card'} EMI · month ${e.month}`, amount: v, date: p }); }
      });
      (loan.upcomingCharges || []).forEach((c) => {
        if (!c || c.posted) return;
        let d = startOfDay(storedDay(c.scheduledDate) || today);
        if (d < today) d = today;
        if (d >= from && d < to) { fees += amt(c.amount); items.push({ kind: 'fees', name: `${c.label || 'EMI fee'} · ${loan.transactionDescription || 'EMI'}`, amount: amt(c.amount), date: d }); }
      });
    });
    let repeatTotal = 0;
    repeats.forEach((r) => {
      datesOf(r, from, to).filter((d) => d >= today).forEach((d) => { repeatTotal += amt(r.amount); items.push({ kind: 'repeats', name: r.description || r.category, amount: amt(r.amount), date: d }); });
    });
    const more = likely ? Math.max(0, usual.amount - boughtSoFar - repeatTotal) : 0;
    const total = sofar + emi + fees + repeatTotal + more;
    if (total <= 0.005) continue;
    items.sort((a, b) => a.date - b.date);
    bills.push({ key: `${wallet.id}-${to.getTime()}`, card: wallet, kind: open ? 'open' : 'later', from, statementDate: to, dueDate, parts: { sofar, emi, fees, repeats: repeatTotal, likely: more }, total, items, usual: usual.amount });
  }
  return bills;
}

// Each pay from the one that still has bills to cover, with the card bills
// it pays, other income in that time, and other repeats due then.
export function paydays({ wallets = [], transactions = [], emiLoans = [], recurring: saved = [], now = new Date(), count = 4, likely = true }) {
  const today = startOfDay(now);
  // Paused and ended repeats are left out.
  const recurring = liveRepeats(saved);
  const pay = mainPay(recurring);
  if (!pay) return { pay: null, windows: [], cards: 0 };
  const f = freqOf(pay.frequency);
  const all = datesOf(pay, statementAt(today, -(f.months * 2 + 1), 1), statementAt(today, f.months * (count + 3), 1), { settled: false });
  const current = all.reduce((at, d, i) => (d <= today ? i : at), -1);
  const firstIndex = Math.max(0, current);
  const until = all[Math.min(all.length - 1, firstIndex + count + 1)];
  const cards = (wallets || []).filter((w) => w && w.type === 'credit');
  const bills = cards.flatMap((w) => cardBills({ wallet: w, transactions, emiLoans, recurring, until, now, likely }));
  const otherIncome = (recurring || []).filter((r) => r && r !== pay && kindOf(r) === 'income' && amt(r.amount) > 0);
  const cardIds = new Set(cards.map((w) => String(w.id)));
  const otherBills = (recurring || []).filter((r) => r && kindOf(r) === 'expense' && amt(r.amount) > 0 && !(r.walletId != null && cardIds.has(String(r.walletId))));

  const windows = [];
  for (let i = firstIndex; i < all.length - 1 && windows.length < count; i++) {
    const start = all[i];
    const end = all[i + 1];
    const first = windows.length === 0;
    const due = bills.filter((b) => (b.dueDate >= start && b.dueDate < end) || (first && b.dueDate < start)).sort((a, b) => a.dueDate - b.dueDate);
    const isCurrent = start <= today && today < end;
    if (isCurrent && start < today && !due.length) continue;
    const income = otherIncome.flatMap((r) => datesOf(r, start, end).map((d) => ({ name: r.description || r.category, amount: amt(r.amount), date: d })));
    const others = otherBills.flatMap((r) => datesOf(r, start, end).map((d) => ({ id: r.id, name: r.description || r.category, category: r.category, amount: amt(r.amount), date: d }))).sort((a, b) => a.date - b.date);
    const payAmount = amt(pay.amount);
    const incomeTotal = payAmount + income.reduce((s, x) => s + x.amount, 0);
    const cardTotal = due.reduce((s, b) => s + b.total, 0);
    const otherTotal = others.reduce((s, x) => s + x.amount, 0);
    const estimate = due.reduce((s, b) => s + (b.parts.likely || 0), 0);
    windows.push({
      key: String(start.getTime()), start, end, isCurrent, received: start <= today,
      pay: payAmount, income, incomeTotal, bills: due, cardTotal, estimate, others, otherTotal,
      left: incomeTotal - cardTotal, leftAfterAll: incomeTotal - cardTotal - otherTotal,
    });
  }
  return { pay, windows, cards: cards.length };
}
