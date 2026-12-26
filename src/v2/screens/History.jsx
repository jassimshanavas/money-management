import React, { useEffect, useMemo, useRef, useState } from 'react';
import { format, isToday, isYesterday, addMonths, isSameDay } from 'date-fns';
import { useApp } from '../../hooks/useAppContext';
import { filterByDateRange, sortTransactions, calculateSummary, getDatePreset } from '../../utils/helpers';
import { Link } from '../router';
import { BackLink, Ico, Sheet, Note, Toast, WAVE, useLocalFlag } from '../ui/kit';
import { P } from '../ui/icons';
import { txLook, displayCategory } from '../lib/look';
import { money, moneyShort, sameId, localDay } from '../lib/finance';
import EditEntry from './EditEntry';
import ConvertEmi from './ConvertEmi';
import RangeCalendar from '../ui/RangeCalendar';
import { tagsOf } from '../lib/tags';
import { useTags } from '../lib/useTags';

// Transaction history. Filters, sorting and same-day reordering use the shared
// filter state and helpers of the classic TransactionHistory screen, so both
// layouts list the same entries in the same order.

const PRESETS = [['today', 'Today'], ['week', 'Week'], ['month', 'This month'], ['lastMonth', 'Last month'], ['all', 'All']];
const PAGE = 60;
const OPEN = 136;
const dayKey = (d) => format(new Date(d), 'yyyy-MM-dd');
const inputDay = (d) => (d ? format(new Date(d), 'yyyy-MM-dd') : '');

function dayLabel(d) {
  if (isToday(d)) return `Today · ${format(d, 'd MMM')}`;
  if (isYesterday(d)) return `Yesterday · ${format(d, 'd MMM')}`;
  return format(d, d.getFullYear() === new Date().getFullYear() ? 'EEE d MMM' : 'EEE d MMM yyyy');
}

function rangeLabel(preset, range) {
  const now = new Date();
  if (preset === 'today') return 'Today';
  if (preset === 'week') return 'This week';
  if (preset === 'month') return format(now, 'MMMM yyyy');
  if (preset === 'lastMonth') return format(addMonths(now, -1), 'MMMM yyyy');
  const { from, to } = range || {};
  if (!from && !to) return 'All time';
  if (from && to) return isSameDay(from, to) ? format(from, 'd MMM yyyy') : `${format(from, 'd MMM')} – ${format(to, 'd MMM yyyy')}`;
  if (from) return `From ${format(from, 'd MMM yyyy')}`;
  return `Until ${format(to, 'd MMM yyyy')}`;
}

const canConvert = (t, wallet) => wallet?.type === 'credit' && t.type === 'expense' && !t.isTransfer && !t.emiLoanId && !String(t.tag || '').startsWith('emi-');

export default function History() {
  const {
    transactions = [], currency, categories = [], wallets = [],
    searchQuery = '', filterCategory = 'All', filterWallet = 'All', dateRange = { from: null, to: null }, sortBy = 'date', sortOrder = 'desc',
    setSearchQuery, setFilterCategory, setFilterWallet, setDateRange, setSortBy, setSortOrder,
    deleteTransaction, updateTransaction,
  } = useApp();

  const [preset, setPreset] = useState(dateRange.from || dateRange.to ? 'custom' : 'all');
  const [showFilters, setShowFilters] = useState(filterCategory !== 'All' || filterWallet !== 'All');
  const [showCal, setShowCal] = useState(false);
  const [reorder, setReorder] = useState(false);
  const [open, setOpen] = useState(null);
  const [rev, setRev] = useState(null);
  const [drag, setDrag] = useState(null);
  const [dnd, setDnd] = useState({ from: null, over: null });
  const [ask, setAsk] = useState(null);
  const [leaving, setLeaving] = useState(null);
  const [toast, setToast] = useState(null);
  const [editing, setEditing] = useState(null);
  const [emiFor, setEmiFor] = useState(null);
  const [limit, setLimit] = useState(PAGE);
  const [error, setError] = useState('');
  const [tip, setTip] = useLocalFlag('spentro-swipe-tip', true);
  const gesture = useRef(null);
  const swiped = useRef(false);
  const toastTimer = useRef(null);
  const m = (v) => money(v, currency);

  useEffect(() => () => clearTimeout(toastTimer.current), []);
  const say = (title, detail) => {
    clearTimeout(toastTimer.current);
    setToast({ title, detail, at: Date.now() });
    toastTimer.current = setTimeout(() => setToast(null), 5000);
  };

  const q = searchQuery.trim().toLowerCase().replace(/^#/, '');
  // Each entry's tags as the tag list names them (merged spellings as one).
  const { book } = useTags();
  const tagMap = useMemo(() => {
    const out = new Map();
    transactions.forEach((t) => { if (t && t.tag) out.set(t.id, tagsOf(t, book)); });
    return out;
  }, [transactions, book]);
  const matching = useMemo(() => transactions.filter((t) => {
    const text = !q || (t.description || '').toLowerCase().includes(q) || (t.category || '').toLowerCase().includes(q) || (t.tag || '').toLowerCase().includes(q) || (tagMap.get(t.id) || []).some((g) => g.toLowerCase().includes(q));
    const cat = filterCategory === 'All' || t.category === filterCategory;
    const wal = filterWallet === 'All' || String(t.walletId) === String(filterWallet);
    return text && cat && wal;
  }), [transactions, q, filterCategory, filterWallet, tagMap]);
  const list = useMemo(() => sortTransactions(filterByDateRange(matching, dateRange), sortBy, sortOrder), [matching, dateRange, sortBy, sortOrder]);
  const summary = useMemo(() => calculateSummary(list), [list]);
  useEffect(() => { setLimit(PAGE); }, [q, filterCategory, filterWallet, dateRange, sortBy, sortOrder]);

  const dayTotals = useMemo(() => {
    const totals = {};
    list.forEach((t) => {
      const k = dayKey(t.date);
      const s = totals[k] || (totals[k] = { net: 0, money: false });
      if (t.type === 'income' && !t.isTransfer) { s.net += t.amount; s.money = true; } else if (t.type === 'expense' && (!t.isTransfer || t.transferType === 'interest')) { s.net -= t.amount; s.money = true; }
    });
    return totals;
  }, [list]);

  const filtersOn = (filterCategory !== 'All' ? 1 : 0) + (filterWallet !== 'All' ? 1 : 0);
  const anyFilter = !!q || filtersOn > 0 || !!(dateRange.from || dateRange.to);
  const label = rangeLabel(preset, dateRange);

  const pickPreset = (p) => { setPreset(p); setDateRange(getDatePreset(p)); };
  const setDay = (field, value) => { setPreset('custom'); setDateRange({ ...dateRange, [field]: localDay(value) }); };
  const clearAll = () => { setSearchQuery(''); setFilterCategory('All'); setFilterWallet('All'); setDateRange({ from: null, to: null }); setPreset('all'); };
  const toggleSort = (field) => {
    setReorder(false); setOpen(null); setRev(null);
    if (sortBy === field) setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
    else { setSortBy(field); setSortOrder('desc'); }
  };

  // Same-day reordering, as in the classic screen: the visual order becomes customOrder.
  const writeOrder = async (ordered) => {
    setError('');
    try { await Promise.all(ordered.map((t, i) => updateTransaction(t.id, { customOrder: i }))); }
    catch (err) { console.error('Spentro: reorder failed', err); setError("Couldn't save the new order. Check your connection and try again."); }
  };
  const sameDay = (t) => list.filter((x) => dayKey(x.date) === dayKey(t.date));
  const move = (t, dir) => {
    const day = sameDay(t);
    const i = day.findIndex((x) => x.id === t.id);
    const j = dir === 'up' ? i - 1 : i + 1;
    if (i < 0 || j < 0 || j >= day.length) return;
    const next = [...day];
    const [it] = next.splice(i, 1);
    next.splice(j, 0, it);
    writeOrder(next);
  };
  const drop = (target) => {
    const dragged = list.find((x) => x.id === dnd.from);
    setDnd({ from: null, over: null });
    if (!dragged || dragged.id === target.id || dayKey(dragged.date) !== dayKey(target.date)) return;
    const day = sameDay(target);
    const i = day.findIndex((x) => x.id === dragged.id);
    const j = day.findIndex((x) => x.id === target.id);
    if (i < 0 || j < 0) return;
    const next = [...day];
    const [it] = next.splice(i, 1);
    next.splice(j, 0, it);
    writeOrder(next);
  };

  // Swipe a row left to reveal Edit and Delete.
  const down = (e, t) => { if (reorder) return; gesture.current = { id: t.id, x0: e.clientX, y0: e.clientY, base: rev === t.id ? -OPEN : 0, mode: null, x: 0 }; };
  const moveG = (e, t) => {
    const g = gesture.current;
    if (!g || g.id !== t.id) return;
    const dx = e.clientX - g.x0;
    const dy = e.clientY - g.y0;
    if (!g.mode) {
      if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) { g.mode = 'h'; try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* not capturable */ } }
      else if (Math.abs(dy) > 8) g.mode = 'v';
    }
    if (g.mode !== 'h') return;
    g.x = Math.max(-168, Math.min(0, g.base + dx));
    setDrag({ id: t.id, x: g.x });
  };
  const up = (t) => {
    const g = gesture.current;
    gesture.current = null;
    if (!g || g.id !== t.id || g.mode !== 'h') return;
    swiped.current = true;
    setTimeout(() => { swiped.current = false; }, 80);
    setDrag(null);
    setOpen(null);
    const reveal = g.x < -68;
    setRev(reveal ? t.id : null);
    if (reveal && tip) setTip(false);
  };

  const remove = (t) => {
    setAsk(null); setRev(null); setOpen(null); setError('');
    setLeaving(t.id);
    setTimeout(async () => {
      try {
        await deleteTransaction(t.id);
        say('Entry deleted', `${t.description || displayCategory(t)} · ${m(t.amount)}`);
      } catch (err) {
        console.error('Spentro: delete failed', err);
        setError("Couldn't delete that entry. Check your connection and try again.");
      } finally {
        setLeaving(null);
      }
    }, 320);
  };

  const shown = list.slice(0, limit);
  const selectStyle = { height: 46, padding: '0 12px', borderRadius: 14, border: '1px solid #CFE0DC', background: '#F7FAF9', color: '#0A1F1C', fontSize: 14, fontWeight: 500, minWidth: 0, width: '100%' };
  const sortChip = (on) => ({ height: 44, padding: '0 14px', borderRadius: 999, background: on ? '#E2F5F0' : '#F3F7F6', color: '#0A1F1C', fontSize: 12, fontWeight: 600 });

  return (
    <>
      <div className="sp-topbar"><BackLink to="/" label="Back" /></div>
      <header className="sp-rise" style={{ padding: '10px 24px 0', fontFamily: 'var(--sp-display)', letterSpacing: '-0.025em' }}>
        <h1 style={{ margin: 0, fontSize: 34, fontWeight: 600 }}>History</h1>
        <p style={{ margin: 0, fontSize: 20, color: '#6B807C' }}>{list.length} {list.length === 1 ? 'entry' : 'entries'} · {label}</p>
      </header>

      <section className="sp-hero sp-rise sp-d1" aria-label="Overview" style={{ marginTop: 20 }}>
        <img className="sp-wave" src={WAVE} alt="" />
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', padding: '0 12px' }}>
          <h2 style={{ margin: 0, fontFamily: 'var(--sp-display)', fontSize: 20, fontWeight: 600 }}>Overview</h2>
          <span style={{ fontSize: 12, color: '#C6EEE4' }}>{label}</span>
        </div>
        <div style={{ padding: '10px 12px 18px' }}>
          <span style={{ display: 'block', fontSize: 12, color: '#C6EEE4' }}>Net · includes transfers</span>
          <span style={{ fontFamily: 'var(--sp-display)', fontSize: 44, fontWeight: 600, letterSpacing: '-0.035em' }}>{summary.net >= 0 ? '+' : '−'}{moneyShort(Math.abs(summary.net), currency)}</span>
        </div>
        <div className="sp-tiles" style={{ gridTemplateColumns: '1.2fr 1.2fr .8fr', marginTop: 0 }}>
          <div className="sp-tile"><div className="sp-k">Income</div><strong style={{ fontSize: 15, color: '#0B7A5C' }}>{moneyShort(summary.income, currency)}</strong></div>
          <div className="sp-tile"><div className="sp-k">Expense</div><strong style={{ fontSize: 15, color: '#B23C17' }}>{moneyShort(summary.expense, currency)}</strong></div>
          <div className="sp-tile"><div className="sp-k">Count</div><strong style={{ fontSize: 15 }}>{summary.count}</strong></div>
        </div>
      </section>

      <div style={{ display: 'flex', gap: 8, padding: '18px 16px 0' }}>
        <label style={{ flex: 1, minWidth: 0, height: 52, borderRadius: 999, background: '#FFFFFF', border: `1px solid ${searchQuery ? '#0F766E' : '#DCE8E5'}`, display: 'flex', alignItems: 'center', gap: 10, padding: '0 6px 0 18px', transition: 'border-color .3s ease' }}>
          <Ico d={P.search} size={18} stroke={2.2} color="#526663" />
          <input type="search" aria-label="Search description, category or tag" placeholder="Search entries or #tags" value={searchQuery} onChange={(e) => { setSearchQuery(e.target.value); setRev(null); setOpen(null); }} style={{ border: 0, outline: 0, background: 'transparent', flex: 1, minWidth: 0, fontSize: 14 }} />
          {searchQuery && <button type="button" className="sp-pop" onClick={() => setSearchQuery('')} aria-label="Clear search" style={{ flex: 'none', width: 40, height: 40, borderRadius: 999, background: '#EEF5F3', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Ico d={P.close} size={14} stroke={2.6} /></button>}
        </label>
        <button type="button" onClick={() => setShowFilters(!showFilters)} aria-expanded={showFilters} aria-label={filtersOn ? `Filters, ${filtersOn} on` : 'Filters'} style={{ position: 'relative', flex: 'none', width: 52, height: 52, borderRadius: 999, background: showFilters ? '#0B3F38' : '#FFFFFF', border: showFilters ? 0 : '1px solid #DCE8E5', color: showFilters ? '#FFFFFF' : '#0A1F1C', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Ico d="M4 7h16M7 12h10M10 17h4" size={20} stroke={2.2} />
          {filtersOn > 0 && <span className="sp-pop" style={{ position: 'absolute', top: 4, right: 4, width: 16, height: 16, borderRadius: 999, background: '#C2410C', color: '#FFFFFF', fontSize: 10, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{filtersOn}</span>}
        </button>
        <button type="button" onClick={() => setShowCal(!showCal)} aria-expanded={showCal} aria-label="Calendar" style={{ flex: 'none', width: 52, height: 52, borderRadius: 999, background: showCal ? '#0B3F38' : '#FFFFFF', border: showCal ? 0 : '1px solid #DCE8E5', color: showCal ? '#FFFFFF' : '#0A1F1C', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Ico d={P.calendar} size={20} stroke={2.2} />
        </button>
      </div>

      {showFilters && (
        <div className="sp-rise" style={{ margin: '10px 16px 0', padding: 14, borderRadius: 28, background: '#FFFFFF', border: '1px solid #DCE8E5', display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
          <label className="sp-field" style={{ fontSize: 11, color: '#526663' }}>Category
            <select value={filterCategory} onChange={(e) => setFilterCategory(e.target.value)} style={selectStyle}>
              <option value="All">All categories</option>
              {categories.map((c) => <option key={`${c.type}-${c.name}`} value={c.name}>{c.name}</option>)}
            </select>
          </label>
          <label className="sp-field" style={{ fontSize: 11, color: '#526663' }}>Wallet
            <select value={String(filterWallet)} onChange={(e) => setFilterWallet(e.target.value)} style={selectStyle}>
              <option value="All">All wallets</option>
              {wallets.map((w) => <option key={w.id} value={String(w.id)}>{w.name}</option>)}
            </select>
          </label>
          <label className="sp-field" style={{ fontSize: 11, color: '#526663' }}>From
            <input type="date" value={inputDay(dateRange.from)} onChange={(e) => setDay('from', e.target.value)} style={selectStyle} />
          </label>
          <label className="sp-field" style={{ fontSize: 11, color: '#526663' }}>To
            <input type="date" value={inputDay(dateRange.to)} onChange={(e) => setDay('to', e.target.value)} style={selectStyle} />
          </label>
          {anyFilter && <button type="button" onClick={clearAll} className="sp-btn sp-btn-soft sp-btn-sm" style={{ gridColumn: 'span 2' }}>Clear search and filters</button>}
        </div>
      )}

      <div role="group" aria-label="Date range" style={{ display: 'flex', gap: 6, padding: '12px 16px 0' }}>
        {PRESETS.map(([id, text]) => {
          const on = preset === id;
          return <button key={id} type="button" onClick={() => pickPreset(id)} aria-pressed={on} style={{ flex: '1 1 auto', height: 44, padding: '0 6px', borderRadius: 999, border: `1px solid ${on ? '#0B3F38' : '#DCE8E5'}`, background: on ? '#0B3F38' : '#FFFFFF', color: on ? '#FFFFFF' : '#0A1F1C', fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap' }}>{text}</button>;
        })}
      </div>

      {showCal && (
        <RangeCalendar
          entries={matching}
          range={dateRange}
          onChange={(r) => { setDateRange(r); setPreset(r.from || r.to ? 'custom' : 'all'); }}
        />
      )}

      <section className="sp-base sp-rise sp-d3" style={{ marginTop: 18 }}>
        <div className="sp-grab" />
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '10px 0 4px', flexWrap: 'wrap' }}>
          <h2 className="sp-h2" style={{ margin: '0 auto 0 8px', fontSize: 18 }}>Entries</h2>
          <button type="button" onClick={() => toggleSort('date')} aria-pressed={sortBy === 'date'} style={sortChip(sortBy === 'date')}>Date{sortBy === 'date' ? (sortOrder === 'desc' ? ' ↓' : ' ↑') : ''}</button>
          <button type="button" onClick={() => toggleSort('amount')} aria-pressed={sortBy === 'amount'} style={sortChip(sortBy === 'amount')}>Amount{sortBy === 'amount' ? (sortOrder === 'desc' ? ' ↓' : ' ↑') : ''}</button>
          {sortBy === 'date' && <button type="button" onClick={() => { setReorder(!reorder); setOpen(null); setRev(null); }} aria-pressed={reorder} style={{ ...sortChip(false), background: reorder ? '#0B3F38' : '#F3F7F6', color: reorder ? '#FFFFFF' : '#0A1F1C' }}>{reorder ? 'Done' : 'Reorder'}</button>}
        </div>
        {reorder && <Note style={{ margin: '6px 0' }}>Drag an entry, or use its arrows, to reorder entries within the same day.</Note>}
        {!reorder && tip && list.length > 0 && <p style={{ margin: '6px 8px 4px', fontSize: 12, color: '#526663' }}>Tip: tap an entry for more, or swipe it left to edit or delete.</p>}
        {error && <Note tone="error" style={{ margin: '6px 0' }}>{error}</Note>}

        {shown.map((t, k) => {
          const prev = shown[k - 1];
          const head = sortBy === 'date' && (!prev || dayKey(prev.date) !== dayKey(t.date));
          const total = dayTotals[dayKey(t.date)];
          const wallet = wallets.find((w) => sameId(w.id, t.walletId));
          const look = txLook(t, categories);
          const plus = t.type === 'income' || t.type === 'transfer';
          const isOpen = open === t.id && !reorder;
          const x = drag && drag.id === t.id ? drag.x : rev === t.id ? -OPEN : 0;
          const day = sameDay(t);
          const pos = reorder ? day.findIndex((d) => d.id === t.id) : -1;
          const emiOk = canConvert(t, wallet);
          const date = new Date(t.date);
          const meta = [displayCategory(t), wallet ? wallet.name : 'No wallet', sortBy === 'amount' ? format(date, 'd MMM yyyy') : null].filter(Boolean).join(' · ');
          return (
            <div
              key={t.id}
              className={leaving === t.id ? 'sp-collapse' : ''}
              draggable={reorder}
              onDragStart={(e) => { if (!reorder) return; e.dataTransfer.effectAllowed = 'move'; setDnd({ from: t.id, over: null }); }}
              onDragOver={(e) => { if (!reorder || !dnd.from) return; e.preventDefault(); const from = list.find((x2) => x2.id === dnd.from); if (from && dayKey(from.date) === dayKey(t.date) && dnd.over !== t.id) setDnd({ ...dnd, over: t.id }); }}
              onDragEnd={() => setDnd({ from: null, over: null })}
              onDrop={(e) => { if (!reorder) return; e.preventDefault(); drop(t); }}
              style={{ borderBottom: '1px solid #EDF3F1', opacity: dnd.from === t.id ? 0.5 : 1, cursor: reorder ? 'grab' : undefined }}
            >
              {head && (
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '14px 8px 2px', fontSize: 12, fontWeight: 600, color: '#526663' }}>
                  <span>{dayLabel(date)}</span>
                  <span>{total && total.money ? `${total.net >= 0 ? '+' : '−'}${m(Math.abs(total.net))}` : 'Transfers'}</span>
                </div>
              )}
              <div style={{ position: 'relative', overflow: 'hidden', borderRadius: 20, margin: '2px 0', outline: dnd.over === t.id ? '2px dashed #0F766E' : 'none', outlineOffset: -2 }}>
                {!reorder && (
                  <div style={{ position: 'absolute', right: 0, top: 0, bottom: 0, display: 'flex', alignItems: 'center', gap: 8, paddingRight: 6 }}>
                    <button type="button" tabIndex={rev === t.id ? 0 : -1} onClick={() => { setRev(null); setEditing(t); }} aria-label={`Edit ${t.description || displayCategory(t)}`} style={{ width: 60, height: 56, borderRadius: 18, background: '#EEF5F3', color: '#0A1F1C', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 3, fontSize: 11, fontWeight: 600 }}><Ico d={P.pencil} size={18} />Edit</button>
                    <button type="button" tabIndex={rev === t.id ? 0 : -1} onClick={() => setAsk(t)} aria-label={`Delete ${t.description || displayCategory(t)}`} style={{ width: 60, height: 56, borderRadius: 18, background: '#C2410C', color: '#FFFFFF', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 3, fontSize: 11, fontWeight: 600 }}><Ico d={P.trash} size={18} />Delete</button>
                  </div>
                )}
                <div
                  onPointerDown={(e) => down(e, t)}
                  onPointerMove={(e) => moveG(e, t)}
                  onPointerUp={() => up(t)}
                  onPointerCancel={() => up(t)}
                  style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 4, background: isOpen ? '#F6FAF9' : '#FFFFFF', transform: `translateX(${x}px)`, transition: drag && drag.id === t.id ? 'none' : 'transform .45s cubic-bezier(.34,1.3,.5,1), background-color .3s ease', touchAction: 'pan-y' }}
                >
                  {reorder && (
                    <div style={{ display: 'flex', flexDirection: 'column' }}>
                      <button type="button" onClick={() => move(t, 'up')} disabled={pos <= 0} aria-label={`Move ${t.description || displayCategory(t)} up`} style={{ width: 44, height: 30, color: pos <= 0 ? '#B7C7C3' : '#0F766E', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Ico d="M6 15l6-6 6 6" size={18} stroke={2.6} /></button>
                      <button type="button" onClick={() => move(t, 'down')} disabled={pos === day.length - 1} aria-label={`Move ${t.description || displayCategory(t)} down`} style={{ width: 44, height: 30, color: pos === day.length - 1 ? '#B7C7C3' : '#0F766E', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Ico d={P.down} size={18} stroke={2.6} /></button>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => { if (swiped.current || reorder) return; setOpen(isOpen ? null : t.id); setRev(null); }}
                    aria-expanded={reorder ? undefined : isOpen}
                    style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 14, padding: '12px 8px', color: '#0A1F1C', textAlign: 'left' }}
                  >
                    <span className="sp-ic" style={{ background: look.tint, color: look.ink }}>{look.emoji || <Ico d={look.d} size={21} stroke={1.9} />}</span>
                    <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <span style={{ fontSize: 15, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.description || t.category}</span>
                      <span style={{ display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center', fontSize: 12, color: '#526663' }}>
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '100%' }}>{meta}</span>
                        {(tagMap.get(t.id) || []).slice(0, 3).map((g) => <span key={g} style={{ padding: '2px 8px', borderRadius: 999, background: '#EEF5F3', fontSize: 11, fontWeight: 600 }}>#{g}</span>)}
                        {(tagMap.get(t.id) || []).length > 3 && <span style={{ fontSize: 11, fontWeight: 600 }}>+{tagMap.get(t.id).length - 3}</span>}
                        {t.isEmiConverted && <span style={{ padding: '2px 8px', borderRadius: 999, background: '#EEE7FC', color: '#5B21B6', fontSize: 11, fontWeight: 700 }}>EMI</span>}
                      </span>
                    </span>
                    <span className="sp-money" style={{ flex: 'none', fontSize: 16, color: plus ? '#0B7A5C' : '#0A1F1C' }}>{plus ? '+' : '−'}{m(t.amount)}</span>
                  </button>
                </div>
              </div>
              {isOpen && (
                <div className="sp-stagger" style={{ display: 'flex', gap: 8, padding: '2px 4px 14px', flexWrap: 'wrap' }}>
                  <span style={{ flex: '1 0 100%', padding: '0 4px', fontSize: 12, color: '#526663' }}>{format(date, 'EEEE, d MMMM yyyy')}{t.description && t.description !== t.category ? ` · ${t.category}` : ''}</span>
                  <button type="button" className="sp-btn sp-btn-ghost sp-btn-sm" onClick={() => setEditing(t)} style={{ flex: 1 }}>Edit entry</button>
                  <button type="button" className="sp-btn sp-btn-danger sp-btn-sm" onClick={() => setAsk(t)} style={{ flex: 1 }}>Delete</button>
                  {emiOk && <button type="button" className="sp-btn sp-btn-dark sp-btn-sm" onClick={() => setEmiFor(t)} disabled={t.isEmiConverted} style={{ flex: '1 0 100%' }}>{t.isEmiConverted ? 'Already converted to EMI' : 'Convert to EMI'}</button>}
                </div>
              )}
            </div>
          );
        })}

        {list.length > shown.length && (
          <button type="button" className="sp-btn sp-btn-soft" onClick={() => setLimit(limit + 100)} style={{ marginTop: 14 }}>Show {Math.min(100, list.length - shown.length)} more of {list.length - shown.length}</button>
        )}

        {list.length === 0 && (
          <div className="sp-empty sp-rise">
            <span className="sp-ic" style={{ width: 64, height: 64, background: '#EEF5F3', color: '#0F766E' }}><Ico d={transactions.length ? P.search : P.plus} size={26} /></span>
            <strong style={{ fontSize: 16, fontWeight: 600 }}>{transactions.length === 0 ? 'No entries yet' : q ? `No entries match “${searchQuery.trim()}”` : 'No entries in this view'}</strong>
            <span style={{ fontSize: 13, color: '#526663' }}>{transactions.length === 0 ? 'Add your first expense or income to see it here.' : 'Try a shorter word, a category, a #tag or a wider date range.'}</span>
            {transactions.length === 0
              ? <Link to="/add" className="sp-btn sp-btn-dark" style={{ marginTop: 6 }}>Add an entry</Link>
              : <button type="button" className="sp-btn sp-btn-dark" onClick={clearAll} style={{ marginTop: 6 }}>Clear search and filters</button>}
          </div>
        )}
      </section>

      {ask && (
        <Sheet title="Delete this entry?" sub={`${ask.description || displayCategory(ask)} · ${m(ask.amount)} · ${format(new Date(ask.date), 'd MMM yyyy')}`} onClose={() => setAsk(null)}>
          <span style={{ fontSize: 13, lineHeight: 1.5, color: '#526663' }}>This can't be undone.</span>
          {ask.paymentId && <Note tone="warn">This is part of a card bill payment. Deleting it also deletes the matching entry and removes the payment from the card.</Note>}
          {!ask.paymentId && ask.isTransfer && <Note tone="warn">This is one side of a transfer. Only this side is deleted; the other side stays.</Note>}
          {ask.isEmiConverted && <Note tone="warn">This purchase was converted to EMI. Deleting it does not delete the EMI loan.</Note>}
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="sp-btn sp-btn-ghost" onClick={() => setAsk(null)} style={{ flex: 1 }}>Keep it</button>
            <button type="button" className="sp-btn" onClick={() => remove(ask)} style={{ flex: 1, background: '#C2410C', color: '#FFFFFF' }}>Delete</button>
          </div>
        </Sheet>
      )}

      {editing && <EditEntry entry={editing} onClose={() => setEditing(null)} />}
      {emiFor && <ConvertEmi entry={emiFor} onClose={() => setEmiFor(null)} />}
      {toast && <Toast key={toast.at} title={toast.title} detail={toast.detail} />}
    </>
  );
}
