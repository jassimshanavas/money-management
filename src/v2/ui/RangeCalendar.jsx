import React, { useMemo, useState } from 'react';
import { format, isToday, startOfMonth, endOfMonth, startOfWeek, endOfWeek, addDays, addMonths, isSameDay, isSameMonth, isBefore } from 'date-fns';
import { Ico } from './kit';
import { P } from './icons';
import { compact } from '../lib/finance';

const dayKey = (d) => format(new Date(d), 'yyyy-MM-dd');

// Month calendar with each day's income and spending. Picking a day starts a
// range; picking a second day finishes it, as in the classic calendar.
export default function RangeCalendar({ entries, range, onChange, style }) {
  const [month, setMonth] = useState(() => range.from || new Date());
  const daily = useMemo(() => {
    const map = new Map();
    entries.forEach((t) => {
      const k = dayKey(t.date);
      const s = map.get(k) || { income: 0, expense: 0 };
      if (t.type === 'income' && !t.isTransfer) s.income += t.amount;
      else if (t.type === 'expense' && (!t.isTransfer || t.transferType === 'interest')) s.expense += t.amount;
      map.set(k, s);
    });
    return map;
  }, [entries]);
  const days = useMemo(() => {
    const out = [];
    for (let d = startOfWeek(startOfMonth(month)); d <= endOfWeek(endOfMonth(month)); d = addDays(d, 1)) out.push(d);
    return out;
  }, [month]);
  const { from, to } = range;
  const pick = (d) => {
    if (!from || (from && to)) onChange({ from: d, to: null });
    else onChange(isBefore(d, from) ? { from: d, to: from } : { from, to: d });
  };
  const text = !from ? 'Tap a start day, then an end day' : to ? `${format(from, 'd MMM')} – ${format(to, 'd MMM yyyy')}` : `From ${format(from, 'd MMM yyyy')} · choose an end day`;
  const navBtn = { width: 44, height: 44, borderRadius: 999, border: '1px solid #DCE8E5', background: '#FFFFFF', color: '#0A1F1C', display: 'flex', alignItems: 'center', justifyContent: 'center' };

  return (
    <section className="sp-rise" aria-label="Calendar" style={{ margin: '12px 16px 0', padding: '14px 10px', borderRadius: 30, background: '#FFFFFF', border: '1px solid #DCE8E5', userSelect: 'none', WebkitUserSelect: 'none', ...style }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '0 6px' }}>
        <h2 aria-live="polite" style={{ margin: 0, flex: 1, fontFamily: 'var(--sp-display)', fontSize: 17, fontWeight: 600 }}>{format(month, 'MMMM yyyy')}</h2>
        <button type="button" onClick={() => setMonth(new Date())} style={{ height: 44, padding: '0 14px', borderRadius: 999, background: '#E7F5F1', color: '#0B5A4F', fontSize: 12, fontWeight: 600 }}>Today</button>
        <button type="button" onClick={() => setMonth(addMonths(month, -1))} aria-label="Previous month" style={navBtn}><Ico d={P.back} size={16} stroke={2.4} /></button>
        <button type="button" onClick={() => setMonth(addMonths(month, 1))} aria-label="Next month" style={navBtn}><Ico d={P.chevron} size={16} stroke={2.4} /></button>
      </div>
      <div aria-hidden="true" style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', marginTop: 10, textAlign: 'center', fontSize: 11, color: '#526663' }}>
        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => <span key={d}>{d}</span>)}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 3, marginTop: 6 }}>
        {days.map((d) => {
          const inMonth = isSameMonth(d, month);
          const edge = (from && isSameDay(d, from)) || (to && isSameDay(d, to));
          const inside = from && to && d > from && d < to;
          const s = daily.get(dayKey(d));
          return (
            <button
              key={d.toISOString()}
              type="button"
              onClick={() => pick(d)}
              aria-pressed={!!edge}
              aria-label={`${format(d, 'd MMMM yyyy')}${s ? `, in ${compact(s.income)}, out ${compact(s.expense)}` : ''}`}
              style={{ height: 54, padding: 0, borderRadius: 14, border: `1.5px solid ${isToday(d) && !edge ? '#14B8A6' : 'transparent'}`, background: edge ? '#0B3F38' : inside ? '#D9F2EB' : 'transparent', color: edge ? '#FFFFFF' : inMonth ? '#0A1F1C' : '#9BAEAA', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 1, minWidth: 0 }}
            >
              <span style={{ fontSize: 13, fontWeight: 600 }}>{format(d, 'd')}</span>
              <span style={{ fontSize: 9, fontWeight: 600, lineHeight: 1.1, color: edge ? '#8CF3DA' : '#0B7A5C' }}>{s && s.income ? `+${compact(s.income)}` : ''}</span>
              <span style={{ fontSize: 9, fontWeight: 600, lineHeight: 1.1, color: edge ? '#FFC9B5' : '#B23C17' }}>{s && s.expense ? `−${compact(s.expense)}` : ''}</span>
            </button>
          );
        })}
      </div>
      <div style={{ marginTop: 10, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '0 6px', fontSize: 12 }}>
        <span>{text}</span>
        {(from || to) && <button type="button" onClick={() => onChange({ from: null, to: null })} style={{ height: 44, padding: '0 6px', color: '#0F766E', fontWeight: 600 }}>Clear</button>}
      </div>
    </section>
  );
}
