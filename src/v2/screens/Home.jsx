import React, { useMemo, useState } from 'react';
import { format, isSameDay, parseISO } from 'date-fns';
import { useApp } from '../../hooks/useAppContext';
import { calculateTotals, getMonthlyTransactions, getCategoryTotals } from '../../utils/helpers';
import { getEMISummary } from '../../utils/emiCalculator';
import { Link } from '../router';
import { Ico, Odometer, Seg, WAVE, useLocalFlag } from '../ui/kit';
import { P } from '../ui/icons';
import { txLook, displayCategory, walletArt } from '../lib/look';
import { money, moneyShort, walletsWithSummary, currentCycleCarryforward, greeting, daysUntil, sameId, storedDay } from '../lib/finance';
import { statusOf, dueOf } from '../lib/plan';

const MASK = '••••';

function dueText(days) {
  if (days === null || days === undefined) return '';
  if (days < 0) return `overdue by ${Math.abs(days)} day${days === -1 ? '' : 's'}`;
  if (days === 0) return 'due today';
  if (days === 1) return 'due tomorrow';
  return `due in ${days} days`;
}

export default function Home() {
  const { transactions = [], wallets = [], emiLoans = [], currency, categories = [], budgets = {}, notifications = [], recurringTransactions = [], user, userData } = useApp();
  const [sel, setSel] = useState('all');
  const [day, setDay] = useState(6);
  const [openCard, setOpenCard] = useState(null);
  const [hide, setHide] = useLocalFlag('spentro-hide-amounts', false);
  const m = (v) => (hide ? `${money(0, currency).replace(/[\d.,\s]/g, '')} ${MASK}` : money(v, currency));
  const ms = (v) => (hide ? `${money(0, currency).replace(/[\d.,\s]/g, '')} ${MASK}` : moneyShort(v, currency));

  const ws = useMemo(() => walletsWithSummary(wallets, transactions, emiLoans), [wallets, transactions, emiLoans]);
  const selected = sel === 'all' ? null : ws.find((w) => sameId(w.id, sel));
  const filtered = useMemo(() => (selected ? transactions.filter((t) => sameId(t.walletId, selected.id)) : transactions), [transactions, selected]);
  const month = useMemo(() => calculateTotals(getMonthlyTransactions(filtered)), [filtered]);
  const all = useMemo(() => calculateTotals(filtered), [filtered]);
  const total = ws.reduce((s, w) => s + (w.calculatedBalance || 0), 0);

  const name = (user?.displayName || userData?.name || '').trim();
  const first = name.split(/\s+/)[0];
  const initials = (name ? name.split(/\s+/).map((p) => p[0]).slice(0, 2).join('') : (user?.email || 'U')[0]).toUpperCase();
  const unread = notifications.filter((n) => !n.read).length;
  const now = new Date();

  let hero;
  if (!selected) {
    hero = { label: 'Total balance', value: total, note: `Across ${ws.length} wallet${ws.length === 1 ? '' : 's'} · ${format(now, 'MMMM yyyy')}`, stats: [['Income', ms(month.income), '#0B7A5C'], ['Expenses', ms(month.expenses), '#B23C17'], ['Month net', (month.balance >= 0 ? '+' : '−') + ms(Math.abs(month.balance)).replace('-', ''), '#0A1F1C']] };
  } else if (selected.type === 'credit') {
    hero = { label: 'Credit limit used', value: selected.creditUsed || 0, note: `${selected.name} · limit ${moneyShort(selected.creditLimit || 0, currency)}`, stats: [['Available', ms(selected.availableCredit || 0), '#0B7A5C'], ['Unpaid bill', ms(selected.unpaidBillAmount || 0), '#B23C17'], ['EMI blocked', ms(selected.emiBlockedAmount || 0), '#0A1F1C']] };
  } else {
    hero = { label: `${selected.name} balance`, value: selected.calculatedBalance || 0, note: 'Cash and debit', stats: [['Income', ms(month.income), '#0B7A5C'], ['Expenses', ms(month.expenses), '#B23C17'], ['Entries', String(filtered.length), '#0A1F1C']] };
  }

  // What needs attention, soonest first.
  const needs = useMemo(() => {
    const list = [];
    ws.filter((w) => w.type === 'credit' && (w.unpaidBillAmount || 0) > 0).forEach((w) => {
      const days = daysUntil(w.dueDate);
      list.push({ kind: 'bill', key: 'bill' + w.id, days: days ?? 99, title: 'Card bill', chip: days === null ? 'Unpaid' : days < 0 ? 'Overdue' : days === 0 ? 'Today' : `${days} day${days === 1 ? '' : 's'}`, amount: w.unpaidBillAmount, sub: `${w.name}${w.dueDate ? ' · due ' + format(new Date(w.dueDate), 'EEE d MMM') : ''}` });
    });
    const spent = getCategoryTotals(getMonthlyTransactions(transactions));
    Object.entries(budgets || {}).forEach(([cat, limit]) => {
      const s = spent[cat] || 0;
      if (limit > 0 && s / limit >= 0.8) list.push({ kind: 'budget', key: 'budget' + cat, days: 50 - s / limit, cat, limit, spent: s, pct: s / limit });
    });
    const emi = getEMISummary(emiLoans || []);
    if (emi.nextDueDate && daysUntil(emi.nextDueDate) <= 31) {
      const loan = (emiLoans || []).find((l) => l.status === 'active' && (l.schedule || []).some((e) => e.status !== 'paid' && new Date(e.emiDate).getTime() === new Date(emi.nextDueDate).getTime()));
      const next = loan && loan.schedule.find((e) => e.status !== 'paid');
      list.push({ kind: 'emi', key: 'emi', days: daysUntil(emi.nextDueDate) + 0.5, amount: emi.nextDueAmount, when: format(new Date(emi.nextDueDate), 'd MMM'), sub: loan ? `${loan.transactionDescription} · month ${next ? next.month : ''} of ${loan.tenureMonths}` : `${emi.activeLoansCount} active loan${emi.activeLoansCount === 1 ? '' : 's'}` });
    }
    (recurringTransactions || []).forEach((r) => {
      if (!r || r.type === 'income') return; // income that repeats isn't a bill to pay
      if (statusOf(r) !== 'active') return; // paused or ended
      // Moved on past dates an entry already paid.
      let due = storedDay(r.nextDue);
      try { due = dueOf(r, transactions, recurringTransactions) || due; } catch (err) { console.error('Spentro: settling a repeat failed', err); }
      const d = due ? daysUntil(due) : null;
      if (d !== null && d >= 0 && d <= 7) list.push({ kind: 'recurring', key: 'rec' + r.id, days: d + 0.7, title: r.description, amount: r.amount, when: d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : format(due, 'd MMM') });
    });
    return list.sort((a, b) => a.days - b.days);
  }, [ws, transactions, budgets, emiLoans, recurringTransactions]);

  const firstBill = needs.find((n) => n.kind === 'bill');
  const subline = firstBill
    ? { to: '/add?type=bill', text: hide ? `Card bill ${dueText(firstBill.days)}` : `Card bill of ${moneyShort(firstBill.amount, currency)} ${dueText(firstBill.days)}`, alert: true }
    : { to: '/history', text: hide ? `Your ${format(now, 'MMMM')} so far` : `${moneyShort(calculateTotals(getMonthlyTransactions(transactions)).expenses, currency)} spent in ${format(now, 'MMMM')}`, alert: false };

  // Last 7 days, ending today.
  const week = useMemo(() => Array.from({ length: 7 }, (_, i) => {
    const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - (6 - i));
    const totals = calculateTotals(filtered.filter((t) => isSameDay(parseISO(t.date), d)));
    return { d, income: totals.income, expenses: totals.expenses };
  }), [filtered]);
  const weekMax = Math.max(1, ...week.map((w) => Math.max(w.income, w.expenses)));
  const picked = week[day];

  const recent = useMemo(() => [...filtered].sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, 5), [filtered]);
  const cash = ws.filter((w) => w.type !== 'credit');
  const cards = ws.filter((w) => w.type === 'credit');
  const walletOptions = [{ id: 'all', label: 'All' }, ...ws.map((w) => ({ id: String(w.id), label: w.name }))];
  const symbol = money(0, currency).replace(/[\d.,\s]/g, '');

  return (
    <>
      <header className="sp-rise" style={{ margin: '16px 16px 0', height: 68, padding: 8, display: 'flex', alignItems: 'center', gap: 12, borderRadius: 24, background: 'rgba(255,255,255,.86)', border: '1px solid #DCE8E5', boxShadow: 'inset 0 1px 0 #FFFFFF, 0 18px 30px -24px rgba(5,46,41,.5)' }}>
        <Link to="/profile" aria-label="Your profile" style={{ flex: 'none', width: 50, height: 50, borderRadius: 17, overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'linear-gradient(145deg,#2DD4BF,#0B4F46)', color: '#FFFFFF', fontWeight: 700, fontSize: 18 }}>
          {user?.photoURL ? <img src={user.photoURL} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} referrerPolicy="no-referrer" /> : initials}
        </Link>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}>
          <span style={{ fontSize: 12, color: '#526663' }}>{format(now, 'EEEE')}</span>
          <strong style={{ fontSize: 15, fontWeight: 600 }}>{format(now, 'd MMMM')}</strong>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', height: 50, padding: '0 3px', borderRadius: 17, background: '#EEF5F3' }}>
          <button type="button" onClick={() => setHide(!hide)} aria-pressed={hide} aria-label="Hide amounts" style={{ width: 44, height: 44, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Ico key={hide ? 'off' : 'on'} className="sp-pop" d={hide ? P.eyeOff : P.eye} size={21} />
          </button>
          <span style={{ width: 1, height: 20, background: '#C9DAD6' }} />
          <Link to="/notifications" aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'} style={{ position: 'relative', width: 44, height: 44, color: '#0A1F1C', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="currentColor"><path d="M12 3a6 6 0 0 0-6 6v3.500l-1.700 3a1 1 0 0 0 .9 1.500h13.600a1 1 0 0 0 .9-1.500l-1.700-3V9a6 6 0 0 0-6-6zm-2.400 15.500a2.500 2.500 0 0 0 4.800 0z" /></svg>
            {unread > 0 && <span className="sp-pop sp-d4" style={{ position: 'absolute', top: 5, right: 4, minWidth: 17, height: 17, padding: '0 4px', borderRadius: 9, background: '#C2410C', color: '#FFFFFF', fontSize: 10, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', border: '2px solid #EEF5F3' }}>{unread > 9 ? '9+' : unread}</span>}
          </Link>
          <span style={{ width: 1, height: 20, background: '#C9DAD6' }} />
          <Link to="/settings" aria-label="Settings" style={{ width: 44, height: 44, color: '#0A1F1C', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Ico d={P.sliders} size={21} /></Link>
        </div>
      </header>

      <div className="sp-rise sp-d1" style={{ padding: '24px 24px 0' }}>
        <h1 style={{ margin: 0, fontFamily: 'var(--sp-display)', fontSize: 32, lineHeight: 1.1, fontWeight: 600, letterSpacing: '-0.03em' }}>{greeting(now)}{first ? `, ${first}` : ''}</h1>
        <Link to={subline.to} style={{ marginTop: 4, minHeight: 44, display: 'inline-flex', alignItems: 'center', gap: 10, fontSize: 15, fontWeight: 500, color: '#526663' }}>
          {subline.alert && <span className="sp-ping" aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 999, background: '#D97706' }} />}
          <span>{subline.text}</span>
          <Ico d={P.chevron} size={16} stroke={2.4} />
        </Link>
      </div>

      <div className="sp-stagger" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 8, padding: '14px 16px 0' }}>
        {[['Add', '/add', P.plus], ['Transfer', '/add?type=transfer', P.transfer], ['Pay bill', '/add?type=bill', P.card], ['More', '/menu', P.more]].map(([label, to, d]) => (
          <Link key={label} to={to} style={{ height: 92, borderRadius: 26, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10, background: 'linear-gradient(180deg,#FFFFFF 0%,#F1F7F5 100%)', border: '1px solid #DCE8E5', boxShadow: 'inset 0 1px 0 #FFFFFF, 0 18px 26px -20px rgba(5,46,41,.55)', color: '#0A1F1C' }}>
            <span style={{ width: 34, height: 34, borderRadius: 999, background: '#0B3F38', color: '#8CF3DA', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Ico d={d} size={18} stroke={2.4} /></span>
            <span style={{ fontSize: 12, fontWeight: 500 }}>{label}</span>
          </Link>
        ))}
      </div>

      {ws.length > 0 && (walletOptions.length <= 4 ? (
        <div style={{ margin: '20px 16px 0' }}><Seg label="Choose wallet" value={String(sel)} onChange={setSel} options={walletOptions} /></div>
      ) : (
        <div role="group" aria-label="Choose wallet" className="sp-hscroll" style={{ gap: 8, padding: '20px 16px 0' }}>
          {walletOptions.map((o) => <button key={o.id} type="button" className="sp-chip" aria-pressed={String(sel) === o.id} onClick={() => setSel(o.id)} style={{ fontSize: 13 }}>{o.label}</button>)}
        </div>
      ))}

      <section className="sp-rise sp-d3" aria-label="Balance" style={{ margin: '12px 16px 0', height: 392, position: 'relative', overflow: 'hidden', borderRadius: 36, background: 'radial-gradient(120% 90% at 100% 0%,#5EEAD4 0%,#0F8C7C 28%,#0A4F46 55%,#041F1B 100%)', boxShadow: '0 30px 44px -28px rgba(5,46,41,.75)' }}>
        <img className="sp-wave" src={WAVE} alt="" style={{ height: 280, opacity: 1 }} />
        <div style={{ position: 'absolute', left: 24, right: 20, top: 22, display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', color: '#FFFFFF' }}>
          <div>
            <div style={{ fontFamily: 'var(--sp-display)', fontSize: 21, fontWeight: 600, letterSpacing: '-0.015em' }}>Spending insights</div>
            <div style={{ fontSize: 13, color: '#BDEBE0', marginTop: 3 }}>{format(now, 'MMMM yyyy')}</div>
          </div>
          <Link to="/trends" aria-label="Open trends" style={{ width: 44, height: 44, borderRadius: 999, background: 'rgba(255,255,255,.16)', border: '1px solid rgba(255,255,255,.28)', color: '#FFFFFF', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Ico d={P.arrowUpRight} size={18} stroke={2.2} /></Link>
        </div>
        <div style={{ position: 'absolute', left: 8, right: 8, bottom: 8, height: 214 }}>
          <svg aria-hidden="true" width="100%" height="214" viewBox="0 0 342 214" preserveAspectRatio="none" style={{ position: 'absolute', left: 0, top: 0 }}><path d="M0 64Q0 36 30 36H66C86 36 82 0 108 0H234C260 0 256 36 276 36H312Q342 36 342 64V184Q342 214 312 214H30Q0 214 0 184Z" fill="#FFFFFF" /></svg>
          <div style={{ position: 'relative', display: 'flex', flexDirection: 'column' }}>
            <div style={{ height: 36, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 500, color: '#526663' }}>{hero.label}</div>
            <div role="img" aria-label={`${hero.label} ${hide ? 'hidden' : money(hero.value, currency)}`} style={{ padding: '22px 22px 0', display: 'flex', alignItems: 'flex-end', fontFamily: 'var(--sp-display)', letterSpacing: '-0.035em', fontWeight: 600, fontFeatureSettings: "'tnum'" }}>
              <span style={{ fontSize: 32, lineHeight: 1, color: '#6F8581', margin: '0 8px 5px 0' }}>{hero.value < 0 ? '−' : ''}{symbol}</span>
              {hide ? <span className="sp-fade" style={{ fontSize: 44, lineHeight: 1.1, letterSpacing: '.06em' }}>••••••</span> : <Odometer value={hero.value} />}
            </div>
            <div style={{ padding: '6px 22px 0', fontSize: 12, color: '#526663' }}>{hero.note}</div>
            <div style={{ margin: '16px 12px 0', display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6 }}>
              {hero.stats.map(([k, v, c]) => (
                <div key={k} style={{ padding: 10, borderRadius: 18, background: '#F1F7F5', minWidth: 0 }}>
                  <div style={{ fontSize: 11, color: '#526663' }}>{k}</div>
                  <div style={{ fontSize: 14, fontWeight: 600, marginTop: 3, color: c, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{v}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section aria-label="Needs your attention" style={{ padding: '28px 0 0' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', padding: '0 24px 12px' }}>
          <h2 style={{ margin: 0, fontFamily: 'var(--sp-display)', fontSize: 22, fontWeight: 600, letterSpacing: '-0.02em' }}>Needs you</h2>
          <span style={{ fontSize: 12, color: '#526663' }}>{needs.length ? `${needs.length} coming up` : 'All clear'}</span>
        </div>
        {needs.length === 0 ? (
          <div style={{ margin: '0 16px', padding: 18, borderRadius: 28, background: '#FFFFFF', border: '1px solid #DCE8E5', display: 'flex', alignItems: 'center', gap: 14 }}>
            <span className="sp-ic" style={{ width: 42, height: 42, background: '#DDF3EC', color: '#075E46' }}><Ico d={P.check} size={20} stroke={2.6} /></span>
            <span style={{ fontSize: 14, color: '#37524E' }}>No bills, budgets or EMIs need attention right now.</span>
          </div>
        ) : (
          <div className="sp-hscroll sp-stagger" style={{ gap: 10, padding: '0 16px 8px' }}>
            {needs.map((n) => <NeedCard key={n.key} n={n} m={m} currency={currency} hide={hide} />)}
          </div>
        )}
      </section>

      <section style={{ padding: '26px 16px 0', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 8px' }}>
          <h2 style={{ margin: 0, fontFamily: 'var(--sp-display)', fontSize: 22, fontWeight: 600, letterSpacing: '-0.02em' }}>Your wallets</h2>
          <Link to="/wallets" style={{ fontSize: 13, fontWeight: 600, minHeight: 44, display: 'flex', alignItems: 'center' }}>Manage</Link>
        </div>
        {cash.map((w) => {
          const mt = calculateTotals(getMonthlyTransactions(transactions.filter((t) => sameId(t.walletId, w.id))));
          const on = sameId(sel, w.id);
          return (
            <button key={w.id} type="button" onClick={() => setSel(on ? 'all' : String(w.id))} aria-pressed={on} style={{ textAlign: 'left', padding: 14, borderRadius: 28, border: `1.5px solid ${on ? '#0F766E' : '#DCE8E5'}`, background: '#FFFFFF', color: '#0A1F1C', display: 'flex', alignItems: 'center', gap: 14, boxShadow: '0 18px 30px -26px rgba(5,46,41,.55)' }}>
              <span style={{ width: 62, height: 62, flex: 'none', borderRadius: 18, background: walletArt(w), boxShadow: 'inset 0 1px 0 rgba(255,255,255,.45)', display: 'flex', alignItems: 'flex-end', padding: 8 }}><span style={{ width: 18, height: 12, borderRadius: 3, background: 'rgba(255,255,255,.75)' }} /></span>
              <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 5 }}>
                <span style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}><span style={{ fontSize: 15, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{w.name}</span><span className="sp-money" style={{ fontSize: 19, flex: 'none' }}>{m(w.calculatedBalance)}</span></span>
                <span style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#526663' }}><span>Cash and debit</span><span>{w.transactionCount} {w.transactionCount === 1 ? 'entry' : 'entries'}</span></span>
                <span style={{ display: 'flex', gap: 12, fontSize: 12, fontWeight: 600 }}><span style={{ color: '#0B7A5C' }}>In {ms(mt.income)}</span><span style={{ color: '#B23C17' }}>Out {ms(mt.expenses)}</span></span>
              </span>
            </button>
          );
        })}
        {cards.map((w) => <CreditCard key={w.id} w={w} m={m} ms={ms} hide={hide} currency={currency} transactions={transactions} open={openCard === w.id} onToggle={() => setOpenCard(openCard === w.id ? null : w.id)} selected={sameId(sel, w.id)} onSelect={() => setSel(sameId(sel, w.id) ? 'all' : String(w.id))} />)}
        {ws.length === 0 && (
          <Link to="/wallets" style={{ padding: 18, borderRadius: 28, background: '#FFFFFF', border: '1.5px dashed #9FC9BF', color: '#0B5A4F', fontSize: 14, fontWeight: 600, textAlign: 'center' }}>Add your first wallet</Link>
        )}
      </section>

      <section style={{ margin: '28px 16px 0', padding: '22px 16px', borderRadius: 32, background: '#FFFFFF', border: '1px solid #DCE8E5' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', padding: '0 4px' }}>
          <h2 className="sp-h2">Last 7 days</h2>
          <div style={{ display: 'flex', gap: 12, fontSize: 12, color: '#526663' }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}><span style={{ width: 8, height: 8, borderRadius: 3, background: '#0D9488' }} />Income</span>
            <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}><span style={{ width: 8, height: 8, borderRadius: 3, background: '#D9622B' }} />Expenses</span>
          </div>
        </div>
        <div aria-live="polite" style={{ marginTop: 14, height: 40, padding: '0 14px', borderRadius: 14, background: '#F1F7F5', display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12 }}>
          <strong style={{ fontWeight: 600 }}>{format(picked.d, 'EEE d MMM')}</strong>
          <span style={{ color: '#0B7A5C', fontWeight: 600 }}>+{m(picked.income)}</span>
          <span style={{ color: '#B23C17', fontWeight: 600 }}>−{m(picked.expenses)}</span>
        </div>
        <div style={{ marginTop: 12, display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 2, height: 150 }}>
          {week.map((w, i) => (
            <button key={i} type="button" onClick={() => setDay(i)} aria-pressed={day === i} aria-label={`${format(w.d, 'd MMMM')}, income ${hide ? 'hidden' : money(w.income, currency)}, expenses ${hide ? 'hidden' : money(w.expenses, currency)}`} style={{ borderRadius: 12, background: day === i ? '#EAF4F1' : 'transparent', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', alignItems: 'center', gap: 6 }}>
              <span className="sp-grow" style={{ display: 'flex', alignItems: 'flex-end', gap: 2, height: 120 }}>
                <span style={{ width: 10, height: w.income ? Math.max(4, (w.income / weekMax) * 120) : 0, background: '#0D9488', borderRadius: '4px 4px 0 0' }} />
                <span style={{ width: 10, height: Math.max(w.expenses ? 4 : 2, (w.expenses / weekMax) * 120), background: w.expenses ? '#D9622B' : '#E3EDEA', borderRadius: '4px 4px 0 0' }} />
              </span>
              <span style={{ fontSize: 11, color: day === i ? '#0A1F1C' : '#526663', fontWeight: day === i ? 700 : 400, paddingBottom: 5 }}>{format(w.d, 'EEE')}</span>
            </button>
          ))}
        </div>
        <div style={{ marginTop: 20, paddingTop: 18, borderTop: '1px solid #E8F0EE', display: 'flex', flexDirection: 'column', gap: 10, padding: '18px 4px 0' }}>
          <h3 style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>All time</h3>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#526663' }}><span>Income</span><strong style={{ color: '#0A1F1C' }}>{m(all.income)}</strong></div>
          <div className="sp-fillx" style={{ height: 10, borderRadius: 5, background: '#0D9488', width: `${(all.income / Math.max(all.income, all.expenses, 1)) * 100}%` }} />
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#526663' }}><span>Expenses</span><strong style={{ color: '#0A1F1C' }}>{m(all.expenses)}</strong></div>
          <div className="sp-fillx" style={{ height: 10, borderRadius: 5, background: '#D9622B', width: `${(all.expenses / Math.max(all.income, all.expenses, 1)) * 100}%` }} />
        </div>
      </section>

      <section className="sp-base sp-rise sp-d5" style={{ marginTop: 28 }}>
        <div className="sp-grab" />
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 8px 4px' }}>
          <h2 className="sp-h2">Recent transactions</h2>
          <Link to="/history" style={{ minWidth: 44, minHeight: 44, display: 'flex', alignItems: 'center', justifyContent: 'flex-end', fontSize: 13, fontWeight: 600 }}>See all</Link>
        </div>
        {recent.length === 0 && <p style={{ margin: '12px 8px', fontSize: 14, color: '#526663' }}>No transactions yet. Add your first one with the + button.</p>}
        {recent.map((t) => {
          const look = txLook(t, categories);
          const wallet = wallets.find((w) => sameId(w.id, t.walletId));
          const plus = t.type === 'income' || t.type === 'transfer' || t.transferType === 'destination_credit';
          return (
            <div key={t.id} className="sp-row">
              <span className="sp-ic" style={{ background: look.tint, color: look.ink }}>{look.emoji || <Ico d={look.d} size={21} stroke={1.9} />}</span>
              <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
                <span style={{ fontSize: 15, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.description || displayCategory(t)}</span>
                <span style={{ fontSize: 12, color: '#526663', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{displayCategory(t)}{wallet ? ` · ${wallet.name}` : ''} · {isSameDay(parseISO(t.date), now) ? 'Today' : format(parseISO(t.date), 'd MMM')}</span>
              </span>
              <span className="sp-money" style={{ fontSize: 16, flex: 'none', color: plus ? '#0B7A5C' : '#0A1F1C' }}>{plus ? '+' : '−'}{m(t.amount)}</span>
            </div>
          );
        })}
      </section>
    </>
  );
}

function NeedCard({ n, m, currency, hide }) {
  const box = { flex: 'none', width: 262, padding: 16, borderRadius: 28, display: 'flex', flexDirection: 'column', gap: 10 };
  const big = { fontFamily: 'var(--sp-display)', fontSize: 28, fontWeight: 600, letterSpacing: '-0.03em' };
  if (n.kind === 'bill') {
    return (
      <article style={{ ...box, background: 'linear-gradient(160deg,#FFF7E6 0%,#FCE6B8 100%)', border: '1px solid #F0D597' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><span className="sp-ic" style={{ width: 36, height: 36, background: '#FFFFFF', color: '#8A4F00' }}><Ico d={P.card} size={18} /></span><strong style={{ flex: 1, fontSize: 13, fontWeight: 600, color: '#4A2D00' }}>{n.title}</strong><span className="sp-badge" style={{ background: '#FFFFFF', color: '#7A4700' }}>{n.chip}</span></div>
        <div style={{ ...big, color: '#2C1D00' }}>{m(n.amount)}</div>
        <div style={{ fontSize: 12, color: '#6B4A12' }}>{n.sub}</div>
        <Link to="/add?type=bill" style={{ height: 44, borderRadius: 999, background: '#2C1D00', color: '#FFFFFF', fontSize: 13, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>Pay now</Link>
      </article>
    );
  }
  if (n.kind === 'budget') {
    const over = n.pct >= 1;
    return (
      <article style={{ ...box, background: '#FFFFFF', border: '1px solid #DCE8E5' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><span className="sp-ic" style={{ width: 36, height: 36, background: '#FDF0D5', color: '#9A5B00' }}><Ico d={P.target} size={18} /></span><strong style={{ flex: 1, fontSize: 13, fontWeight: 600 }}>{n.cat} budget</strong><span className="sp-badge" style={{ background: over ? '#FDE4DD' : '#FDEDE7', color: '#9F3412' }}>{Math.round(n.pct * 100)}% used</span></div>
        <div style={big}>{m(Math.abs(n.limit - n.spent))} <span style={{ fontFamily: 'Inter, sans-serif', fontSize: 14, fontWeight: 500, letterSpacing: 0, color: '#526663' }}>{over ? 'over' : 'left'}</span></div>
        <div role="img" aria-label={`${Math.round(n.pct * 100)} percent of the ${n.cat} budget used`} style={{ height: 10, borderRadius: 5, background: '#EEF4F2', overflow: 'hidden' }}><span className="sp-fillx" style={{ display: 'block', width: `${Math.min(100, n.pct * 100)}%`, height: '100%', borderRadius: 5, background: 'linear-gradient(90deg,#D97706,#D9622B)' }} /></div>
        <Link to="/budget" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', minHeight: 44, fontSize: 12, color: '#526663' }}><span>{hide ? 'This month' : `${moneyShort(n.spent, currency)} of ${moneyShort(n.limit, currency)}`}</span><span style={{ fontWeight: 600, color: '#0F766E' }}>Open</span></Link>
      </article>
    );
  }
  if (n.kind === 'emi') {
    return (
      <article style={{ ...box, background: 'linear-gradient(160deg,#F6F2FE 0%,#E8DFFC 100%)', border: '1px solid #D8CBF7' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><span className="sp-ic" style={{ width: 36, height: 36, background: '#FFFFFF', color: '#5B21B6' }}><Ico d={P.emi} size={18} /></span><strong style={{ flex: 1, fontSize: 13, fontWeight: 600, color: '#2E1065' }}>EMI posts</strong><span className="sp-badge" style={{ background: '#FFFFFF', color: '#5B21B6' }}>{n.when}</span></div>
        <div style={{ ...big, color: '#2E1065' }}>{m(n.amount)}</div>
        <div style={{ fontSize: 12, color: '#4C2A8A' }}>{n.sub}</div>
        <Link to="/emi" style={{ height: 44, borderRadius: 999, background: '#FFFFFF', color: '#2E1065', fontSize: 13, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>View loan</Link>
      </article>
    );
  }
  return (
    <article style={{ ...box, background: '#FFFFFF', border: '1px solid #DCE8E5' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><span className="sp-ic" style={{ width: 36, height: 36, background: '#FCE7F1', color: '#BE185D' }}><Ico d={P.repeat} size={18} /></span><strong style={{ flex: 1, fontSize: 13, fontWeight: 600 }}>Recurring</strong><span className="sp-badge" style={{ background: '#F3F7F6', color: '#37524E' }}>{n.when}</span></div>
      <div style={big}>{m(n.amount)}</div>
      <div style={{ fontSize: 12, color: '#526663' }}>{n.title}</div>
      <Link to="/recurring" style={{ height: 44, borderRadius: 999, border: '1px solid #CFE0DC', color: '#0A1F1C', fontSize: 13, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>View recurring</Link>
    </article>
  );
}

function CreditCard({ w, m, ms, hide, currency, transactions, open, onToggle, selected, onSelect }) {
  const limit = w.creditLimit || 0;
  const pct = (v) => `${limit > 0 ? Math.min(100, Math.max(0, (v / limit) * 100)) : 0}%`;
  const days = daysUntil(w.dueDate);
  const carry = open ? currentCycleCarryforward(w, transactions) : 0;
  const details = [
    ['Credit limit', m(limit)],
    (w.emiBlockedAmount || 0) > 0 && ['EMI blocked', m(w.emiBlockedAmount)],
    w.hasUnpaidBill && w.unpaidBillAmount > 0 && ['Unpaid bill', m(w.unpaidBillAmount)],
    (w.currentStatementBalance || 0) > 0 && ['Next statement so far', m(w.currentStatementBalance)],
    w.dueDate && ['Due date', `${format(new Date(w.dueDate), 'd MMM')}${days !== null && days < 14 ? ` (${days >= 0 ? `${days}d` : 'overdue'})` : ''}`],
    Math.abs(carry) > 0.01 && ['Carryforward', `${carry >= 0 ? '+' : ''}${m(carry)}`],
    (w.lastBilledAmount || 0) > 0 && ['Last billed', m(w.lastBilledAmount)],
    (w.unbilledAmount || 0) > 0 && ['Unbilled (new)', m(w.unbilledAmount)],
    w.nextBillingDate && ['Next statement', format(new Date(w.nextBillingDate), 'd MMM')],
  ].filter(Boolean);
  const legend = [['Unpaid bill', w.unpaidBillAmount || 0, '#D9622B'], ['Unbilled', w.unbilledAmount || 0, '#D97706'], ['EMI blocked', w.emiBlockedAmount || 0, '#7C5CDB'], ['Available', w.availableCredit || 0, '#BFE9DF']];
  return (
    <article style={{ borderRadius: 32, background: '#FFFFFF', border: `1.5px solid ${selected ? '#0F766E' : '#DCE8E5'}`, padding: 8, boxShadow: '0 22px 34px -28px rgba(5,46,41,.55)' }}>
      <button type="button" onClick={onSelect} aria-pressed={selected} aria-label={`Show ${w.name} on the balance card`} style={{ width: '100%', height: 148, borderRadius: 26, position: 'relative', overflow: 'hidden', background: walletArt(w), padding: '18px 20px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', textAlign: 'left', color: '#0A1F1C' }}>
        <svg aria-hidden="true" width="100%" height="100%" viewBox="0 0 342 148" preserveAspectRatio="none" style={{ position: 'absolute', inset: 0 }} fill="none" stroke="#FFFFFF" strokeOpacity=".55"><circle cx="300" cy="170" r="130" /><circle cx="330" cy="190" r="180" /><path d="M-20 120C80 40 180 40 360 96" /></svg>
        <span style={{ position: 'relative', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 15, fontWeight: 600, color: '#10201E', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{w.name}</span>
          <span style={{ display: 'flex', gap: 6, flex: 'none' }}>
            <span className="sp-badge" style={{ background: '#0B3F38', color: '#FFFFFF' }}>Credit</span>
            {w.hasUnpaidBill && w.unpaidBillAmount > 0 && days !== null && <span className="sp-badge" style={{ background: days < 0 ? '#FDE4DD' : '#FDF0D5', color: days < 0 ? '#9F3412' : '#7A4700' }}>{dueText(days).replace(/^./, (c) => c.toUpperCase())}</span>}
          </span>
        </span>
        <span style={{ position: 'relative', display: 'flex', flexDirection: 'column' }}>
          <span style={{ fontSize: 12, color: '#1F3532' }}>Credit limit used</span>
          <span className="sp-money" style={{ fontSize: 32, letterSpacing: '-0.03em' }}>{m(w.creditUsed || 0)}</span>
          <span style={{ fontSize: 11, color: '#1F3532' }}>{w.transactionCount} {w.transactionCount === 1 ? 'entry' : 'entries'}</span>
        </span>
      </button>
      <div style={{ padding: '14px 12px 4px', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="sp-fillx" role="img" aria-label={`Limit use: ${legend.map(([k, v]) => `${k} ${limit ? Math.round((v / limit) * 100) : 0} percent`).join(', ')}`} style={{ display: 'flex', gap: 2, height: 12 }}>
          {legend.map(([k, v, c], i) => v > 0 && <span key={k} style={{ width: i === 3 ? undefined : pct(v), flex: i === 3 ? 1 : 'none', background: c, borderRadius: 3 }} />)}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '8px 14px', fontSize: 12, color: '#526663' }}>
          {legend.map(([k, v, c]) => <span key={k} style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}><span style={{ width: 8, height: 8, borderRadius: 3, background: c, flex: 'none' }} />{k}<strong style={{ marginLeft: 'auto', color: '#0A1F1C' }}>{ms(v)}</strong></span>)}
        </div>
        <button type="button" onClick={onToggle} aria-expanded={open} style={{ height: 44, borderRadius: 999, background: '#EEF5F3', color: '#0A1F1C', fontSize: 13, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
          {open ? 'Hide details' : 'Show details'}<Ico d={P.down} size={14} stroke={2.6} style={{ transform: `rotate(${open ? 180 : 0}deg)`, transition: 'transform .35s var(--sp-out)' }} />
        </button>
        {open && (
          <div className="sp-stagger" style={{ display: 'flex', flexDirection: 'column' }}>
            {details.map(([k, v]) => <div key={k} style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 4px', borderBottom: '1px solid #E8F0EE', fontSize: 13 }}><span style={{ color: '#526663' }}>{k}</span><strong style={{ fontWeight: 600 }}>{v}</strong></div>)}
            {(w.emiBlockedAmount || 0) > 0 && <p style={{ margin: '10px 4px 6px', fontSize: 12, lineHeight: 1.5, color: '#526663' }}>EMI principal is reserved against your credit limit until each EMI month posts.</p>}
          </div>
        )}
      </div>
    </article>
  );
}
