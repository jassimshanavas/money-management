import { format, startOfMonth, endOfMonth } from 'date-fns';
import { toDate, money } from './finance';

// Month summaries, the printable monthly report and the CSV export.
// Income and spending follow the classic rules (calculateTotals): moving money
// between your own wallets is neither, but interest on a transfer is spending.

export const isIncome = (t) => t && t.type === 'income' && !t.isTransfer;
export const isSpend = (t) => t && t.type === 'expense' && (!t.isTransfer || t.transferType === 'interest');
const isMove = (t) => t && (t.type === 'transfer' || (t.isTransfer && t.transferType !== 'interest'));

export function entriesInMonth(transactions, month) {
  const from = startOfMonth(month).getTime();
  const to = endOfMonth(month).getTime();
  return (transactions || [])
    .map((t) => ({ t, when: toDate(t && t.date) }))
    .filter(({ when }) => when && when.getTime() >= from && when.getTime() <= to)
    .sort((a, b) => a.when - b.when)
    .map(({ t, when }) => ({ ...t, when }));
}

export function summarize(entries) {
  const income = entries.filter(isIncome).reduce((s, t) => s + (Number(t.amount) || 0), 0);
  const spent = entries.filter(isSpend).reduce((s, t) => s + (Number(t.amount) || 0), 0);
  return { income, spent, net: income - spent, count: entries.length };
}

export function spendByCategory(entries) {
  const totals = new Map();
  entries.filter(isSpend).forEach((t) => {
    const name = t.category || 'Other';
    totals.set(name, (totals.get(name) || 0) + (Number(t.amount) || 0));
  });
  return [...totals].map(([name, amount]) => ({ name, amount })).sort((a, b) => b.amount - a.amount);
}

// Months that have entries, newest first, always including the current month.
export function monthsWithEntries(transactions) {
  const keys = new Set([format(new Date(), 'yyyy-MM')]);
  (transactions || []).forEach((t) => { const d = toDate(t && t.date); if (d) keys.add(format(d, 'yyyy-MM')); });
  return [...keys].sort().reverse().map((k) => new Date(Number(k.slice(0, 4)), Number(k.slice(5, 7)) - 1, 1));
}

const escapeHtml = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// A self-contained page to read, print or save as PDF. Every value from the
// person's data is escaped, so a description can't inject markup.
export function reportHtml({ month, entries, budgets = {}, categories = [], wallets = [], currency, insights = [], name = '' }) {
  const m = (v) => escapeHtml(money(v, currency));
  const sum = summarize(entries);
  const byCat = spendByCategory(entries);
  const spentOf = (cat) => (byCat.find((c) => c.name === cat) || {}).amount || 0;
  const expenseNames = new Set(categories.filter((c) => c && (c.type || 'expense') === 'expense').map((c) => c.name));
  const limits = Object.entries(budgets || {})
    .filter(([cat, limit]) => Number(limit) > 0 && (expenseNames.size === 0 || expenseNames.has(cat) || spentOf(cat) > 0))
    .map(([cat, limit]) => ({ cat, limit: Number(limit), spent: spentOf(cat) }))
    .sort((a, b) => b.spent / b.limit - a.spent / a.limit);
  const walletName = (id) => (wallets.find((w) => String(w.id) === String(id)) || {}).name || '';
  const title = `${format(month, 'MMMM yyyy')} report`;

  const rows = (list, cells) => list.map((x) => `<tr>${cells(x).join('')}</tr>`).join('');
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>
<style>
  @page { margin: 16mm 14mm; }
  * { box-sizing: border-box; }
  body { margin: 0; padding: 28px; font: 13px/1.5 Inter, 'Segoe UI', system-ui, sans-serif; color: #0A1F1C; background: #FFFFFF; font-variant-numeric: tabular-nums; }
  header { display: flex; justify-content: space-between; align-items: flex-end; gap: 16px; padding-bottom: 14px; border-bottom: 3px solid #0F766E; }
  h1 { margin: 0; font-size: 26px; letter-spacing: -0.02em; }
  h2 { margin: 26px 0 8px; font-size: 15px; }
  .muted { color: #526663; }
  .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-top: 18px; }
  .tile { padding: 12px; border-radius: 12px; background: #F3F8F7; }
  .tile b { display: block; font-size: 17px; margin-top: 2px; }
  table { width: 100%; border-collapse: collapse; }
  th, td { padding: 7px 8px; text-align: left; border-bottom: 1px solid #E3ECEA; vertical-align: top; }
  th { font-size: 11px; text-transform: uppercase; letter-spacing: .04em; color: #526663; background: #F7FAF9; }
  td.num, th.num { text-align: right; white-space: nowrap; }
  .pos { color: #0B7A5C; } .neg { color: #B23C17; }
  .note { margin: 6px 0 0; padding: 10px 12px; border-left: 4px solid #D97706; background: #FDF6E7; border-radius: 6px; }
  footer { margin-top: 28px; font-size: 11px; color: #6B807C; text-align: center; }
  tr { page-break-inside: avoid; }
  @media (max-width: 620px) {
    body { padding: 16px; font-size: 12px; }
    header { flex-wrap: wrap; align-items: flex-start; }
    h1 { font-size: 22px; }
    .grid { grid-template-columns: repeat(2, 1fr); }
    th, td { padding: 6px 5px; }
    .wallet { display: none; }
  }
  @media print { body { padding: 0; } }
</style></head><body>
<header>
  <div><div class="muted">Spentro${name ? ` · ${escapeHtml(name)}` : ''}</div><h1>${escapeHtml(title)}</h1></div>
  <div class="muted">Prepared ${escapeHtml(format(new Date(), 'd MMM yyyy'))}</div>
</header>
<div class="grid">
  <div class="tile">Income<b class="pos">${m(sum.income)}</b></div>
  <div class="tile">Spent<b class="neg">${m(sum.spent)}</b></div>
  <div class="tile">Net<b class="${sum.net >= 0 ? 'pos' : 'neg'}">${sum.net < 0 ? '−' : ''}${m(Math.abs(sum.net))}</b></div>
  <div class="tile">Entries<b>${sum.count}</b></div>
</div>
${insights.length ? `<h2>Insights</h2>${insights.map((i) => `<p class="note"><b>${escapeHtml(i.category)}:</b> ${escapeHtml(i.message)}</p>`).join('')}` : ''}
<h2>Spending by category</h2>
${byCat.length ? `<table><thead><tr><th>Category</th><th class="num">Spent</th><th class="num">Share</th></tr></thead><tbody>
${rows(byCat, (c) => [`<td>${escapeHtml(c.name)}</td>`, `<td class="num">${m(c.amount)}</td>`, `<td class="num">${sum.spent ? ((c.amount / sum.spent) * 100).toFixed(1) : '0.0'}%</td>`])}
</tbody></table>` : '<p class="muted">No spending this month.</p>'}
${limits.length ? `<h2>Budget vs actual</h2><table><thead><tr><th>Category</th><th class="num">Limit</th><th class="num">Spent</th><th class="num">Left</th></tr></thead><tbody>
${rows(limits, (b) => { const left = b.limit - b.spent; return [`<td>${escapeHtml(b.cat)}</td>`, `<td class="num">${m(b.limit)}</td>`, `<td class="num">${m(b.spent)}</td>`, `<td class="num ${left >= 0 ? 'pos' : 'neg'}">${left < 0 ? '−' : ''}${m(Math.abs(left))}</td>`]; })}
</tbody></table>` : ''}
<h2>All entries (${entries.length})</h2>
${entries.length ? `<table><thead><tr><th>Date</th><th>Description</th><th>Category</th><th class="wallet">Wallet</th><th class="num">Amount</th></tr></thead><tbody>
${rows(entries, (t) => {
    const plus = isIncome(t) || t.type === 'transfer';
    return [
      `<td style="white-space:nowrap">${escapeHtml(format(t.when, 'd MMM'))}</td>`,
      `<td>${escapeHtml(t.description || '—')}</td>`,
      `<td>${escapeHtml(t.category || '')}${isMove(t) ? ' <span class="muted">(transfer)</span>' : ''}</td>`,
      `<td class="wallet">${escapeHtml(walletName(t.walletId))}</td>`,
      `<td class="num ${isMove(t) ? 'muted' : plus ? 'pos' : 'neg'}">${plus ? '+' : '−'}${m(t.amount)}</td>`,
    ];
  })}
</tbody></table>
<p class="muted">Transfers between your own wallets aren't counted as income or spending.</p>` : '<p class="muted">No entries this month.</p>'}
<footer>Made with Spentro</footer>
</body></html>`;
}

// CSV with the classic columns (Date, Type, Category, Description, Amount) plus
// Currency and Wallet. Amounts are plain numbers so spreadsheets can add them up.
export function csvText(transactions, { currency, wallets = [] } = {}) {
  const walletName = (id) => (wallets.find((w) => String(w.id) === String(id)) || {}).name || '';
  // Text that starts like a formula is prefixed so spreadsheets show it as text.
  const cell = (v) => {
    let s = String(v ?? '');
    if (s !== '-' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return `"${s.replace(/"/g, '""')}"`;
  };
  const list = (transactions || [])
    .map((t) => ({ t, when: toDate(t && t.date) }))
    .sort((a, b) => (b.when ? b.when.getTime() : 0) - (a.when ? a.when.getTime() : 0));
  const lines = [['Date', 'Type', 'Category', 'Description', 'Amount', 'Currency', 'Wallet'].map(cell).join(',')];
  list.forEach(({ t, when }) => {
    lines.push([
      cell(when ? format(when, 'yyyy-MM-dd') : ''),
      cell(t.type || ''),
      cell(t.category || ''),
      cell(t.description || '-'),
      (Number(t.amount) || 0).toFixed(2),
      cell(currency || ''),
      cell(walletName(t.walletId)),
    ].join(','));
  });
  // The byte-order mark lets Excel read symbols such as ₹ correctly.
  return '﻿' + lines.join('\r\n');
}

export function downloadText(filename, text, type = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Some browsers start the download after click returns, so keep the file briefly.
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
