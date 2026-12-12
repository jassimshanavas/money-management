import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Ico } from './kit';

// Pictures for the savings forecast: income against spending as two bars
// (the gap between them is what's saved), the month as a timeline of what
// repeats, and a category's plan as one stacked bar.

const reduced = () => typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
function useReady(delay = 60) {
  const [ready, setReady] = useState(reduced());
  useEffect(() => { const t = setTimeout(() => setReady(true), delay); return () => clearTimeout(t); }, [delay]);
  return ready;
}
function useWidth(ref, fallback = 340) {
  const [w, setW] = useState(fallback);
  useLayoutEffect(() => {
    if (!ref.current) return undefined;
    const ro = new ResizeObserver(([e]) => setW(Math.max(200, Math.round(e.contentRect.width))));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, [ref]);
  return w;
}

export const ARROW_IN = 'M12 5v14M6 13l6 6 6-6';
export const ARROW_OUT = 'M12 19V5M6 11l6-6 6 6';
const stripes = (a, b) => `repeating-linear-gradient(135deg, ${a} 0 5px, ${b} 5px 9px)`;
export const FLOW = {
  received: { color: '#5EEAD4', bg: '#5EEAD4', name: 'in so far' },
  coming: { color: '#5EEAD4', bg: stripes('rgba(94,234,212,.75)', 'rgba(94,234,212,.3)'), name: 'to come' },
  spent: { color: '#FFFFFF', bg: '#FFFFFF', name: 'spent' },
  fixed: { color: '#FDBA74', bg: stripes('#FDBA74', 'rgba(253,186,116,.45)'), name: 'fixed' },
  budgets: { color: 'rgba(255,255,255,.4)', bg: 'rgba(255,255,255,.3)', name: 'budgets' },
  saved: { color: '#5EEAD4', bg: 'rgba(94,234,212,.14)', name: 'saved', dashed: true },
  short: { color: '#FCA5A5', bg: 'rgba(252,165,165,.18)', name: 'short', dashed: true },
};

export function Swatch({ k, size = 10 }) {
  const f = FLOW[k];
  return <span aria-hidden="true" style={{ flex: 'none', width: size, height: size, borderRadius: 3, background: f.bg, border: f.dashed ? `1.5px dashed ${f.color}` : 'none', boxSizing: 'border-box' }} />;
}

// Two bars on one scale: what comes in, and what goes out plus what's left.
export function FlowBars({ plan, label }) {
  const ready = useReady(90);
  const { income, spending, savings } = plan;
  const scale = Math.max(1, income.total, spending.total);
  const seg = (k, v, i) => (v > 0 ? (
    <span key={k} style={{ flex: 'none', width: `${ready ? (v / scale) * 100 : 0}%`, height: '100%', borderRadius: 5, background: FLOW[k].bg, border: FLOW[k].dashed ? `1.5px dashed ${FLOW[k].color}` : 'none', boxSizing: 'border-box', transition: `width 1.1s var(--sp-out) ${0.1 + i * 0.12}s` }} />
  ) : null);
  const row = (icon, name, total, parts) => (
    <div style={{ display: 'grid', gridTemplateColumns: '26px minmax(0, 1fr)', alignItems: 'center', gap: 10 }}>
      <span className="sp-ic" style={{ width: 26, height: 26, background: 'rgba(255,255,255,.1)', color: '#CCFBF1' }}><Ico d={icon} size={13} stroke={2.8} /></span>
      <div style={{ display: 'flex', gap: 2, height: 16, borderRadius: 6, background: 'rgba(255,255,255,.07)', overflow: 'hidden' }} title={name}>{parts}</div>
    </div>
  );
  return (
    <div role="img" aria-label={label} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {row(ARROW_IN, 'In', income.total, [seg('received', income.received, 0), seg('coming', income.coming, 1), seg('short', Math.max(0, -savings), 2)])}
      {row(ARROW_OUT, 'Out', spending.total, [seg('spent', spending.spent, 0), seg('fixed', spending.fixed, 1), seg('budgets', spending.budgetLeft, 2), seg('saved', Math.max(0, savings), 3)])}
    </div>
  );
}

// The month as a line: income that repeats sits above it, bills below, each
// dot sized by amount. Tap one to pick it.
export function MonthTimeline({ days, today, events, picked, onPick, label }) {
  const ref = useRef(null);
  const width = useWidth(ref);
  const pad = 14;
  const x = (d) => pad + ((d - 1) / Math.max(1, days - 1)) * (width - pad * 2);
  const max = Math.max(1, ...events.map((e) => e.amount));
  const r = (v) => 5 + 7 * Math.sqrt(v / max);
  // Dots that would touch a neighbour move further from the line.
  const placed = { '-1': [], 1: [] };
  const spots = events.filter((e) => e.date).map((e) => {
    const side = e.kind === 'income' ? -1 : 1;
    const rad = r(e.amount);
    const cx = x(e.date.getDate());
    let off = 18 + rad;
    for (let moved = true, guard = 0; moved && guard < 30; guard++) {
      moved = false;
      placed[side].forEach((p) => {
        if (Math.abs(p.cx - cx) < p.rad + rad + 3 && Math.abs(p.off - off) < p.rad + rad + 3) { off = p.off + p.rad + rad + 4; moved = true; }
      });
    }
    placed[side].push({ cx, rad, off });
    return { e, cx, rad, side, off };
  });
  const reach = (side) => Math.max(0, ...spots.filter((s) => s.side === side).map((s) => s.off + s.rad + 4));
  const mid = Math.max(12, reach(-1));
  const height = mid + Math.max(12, reach(1));
  const dots = spots.map((s) => ({ ...s, cy: mid + s.side * s.off }));
  const colors = (e) => {
    if (e.status === 'recorded' || e.status === 'paid') return { fill: '#E6EFED', stroke: '#B9CCC7', ink: '#7D928E' };
    if (e.status === 'late') return { fill: '#DC2626', stroke: '#FFFFFF', ink: '#FFFFFF' };
    return e.kind === 'income' ? { fill: '#0D9488', stroke: '#FFFFFF', ink: '#FFFFFF' } : { fill: '#D97706', stroke: '#FFFFFF', ink: '#FFFFFF' };
  };
  return (
    <div ref={ref}>
      <svg width={width} height={height} role="img" aria-label={label} style={{ display: 'block', overflow: 'visible' }}>
        <line x1={pad} x2={width - pad} y1={mid} y2={mid} stroke="#DCE8E5" strokeWidth="4" strokeLinecap="round" />
        {today && <line className="sp-draw" pathLength="1" x1={pad} x2={x(today)} y1={mid} y2={mid} stroke="#0B3F38" strokeWidth="4" strokeLinecap="round" />}
        {dots.map(({ e, cx, cy, rad, side }, i) => {
          const c = colors(e);
          const on = picked === e.key;
          return (
            <g key={e.key} className="sp-pop" style={{ animationDelay: `${0.25 + i * 0.05}s`, transformBox: 'fill-box', transformOrigin: 'center', cursor: 'pointer' }} onClick={() => onPick(on ? null : e.key)}>
              <line x1={cx} x2={cx} y1={mid + side * 3} y2={cy - side * rad} stroke={c.fill === '#E6EFED' ? '#C9D8D4' : c.fill} strokeWidth="1.5" strokeDasharray={e.status === 'upcoming' ? '2 2' : undefined} />
              <circle cx={cx} cy={cy} r={rad + (on ? 3 : 0)} fill={c.fill} stroke={on ? '#0A1F1C' : c.stroke} strokeWidth={on ? 2.5 : 2} />
              <circle cx={cx} cy={cy} r={rad + 9} fill="transparent" />
            </g>
          );
        })}
        {today && (
          <g>
            <circle cx={x(today)} cy={mid} r="6" fill="#0B3F38" stroke="#FFFFFF" strokeWidth="2.5" />
          </g>
        )}
      </svg>
      <div aria-hidden="true" style={{ display: 'flex', justifyContent: 'space-between', padding: `0 ${pad - 6}px`, fontSize: 10, color: '#7D928E', marginTop: 2 }}>
        <span>1</span><span>{Math.round(days / 2)}</span><span>{days}</span>
      </div>
    </div>
  );
}

// One category's month: spent, fixed still to come and budget room, against
// the largest category on screen.
export function PlanBar({ cat, scale, delay = 0 }) {
  const ready = useReady(120);
  const w = (v) => `${ready ? (v / Math.max(1, scale)) * 100 : 0}%`;
  const part = (v, bg, i) => (v > 0 ? <span style={{ flex: 'none', width: w(v), height: '100%', borderRadius: 4, background: bg, transition: `width 1s var(--sp-out) ${delay + i * 0.1}s` }} /> : null);
  return (
    <div style={{ display: 'flex', gap: 2, height: 10, borderRadius: 5, background: '#F1F7F5', overflow: 'hidden' }}>
      {part(cat.spent, cat.over ? '#C2410C' : '#0B3F38', 0)}
      {part(cat.fixed, stripes('#D97706', 'rgba(217,119,6,.4)'), 1)}
      {part(cat.room, 'rgba(13,148,136,.28)', 2)}
    </div>
  );
}
