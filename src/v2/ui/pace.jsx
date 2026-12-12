import React, { useEffect, useRef, useState } from 'react';
import { format } from 'date-fns';
import { Ico } from './kit';
import { P } from './icons';

// Visual pieces for the spending pace screen: a dial for the month, a liquid
// capsule for today, a race of where everyone stood on this day, and a
// calendar of days. Words are kept to labels; the full sentences go to
// screen readers through aria labels.

export const PACE_ICON = {
  best: 'M7 4h10v4a5 5 0 0 1-10 0zM12 13v4M8 21h8M9.5 17h5M17 6h3v2a3 3 0 0 1-3 3M7 6H4v2a3 3 0 0 0 3 3',
  highest: 'M12 3c.5 3.5 5 5.5 5 10.5a5 5 0 0 1-10 0c0-2.6 1.4-4.2 2.6-5.3.3 1.9 1.3 2.8 2.4 2.8-.4-2.6-.6-5.2 0-8z',
  budget: P.target,
  typical: 'M4 12h16M4 7h16M4 17h10',
  up: 'M12 19V5M6 11l6-6 6 6',
  down: 'M12 5v14M6 13l6 6 6-6',
  check: P.check,
  cross: 'M7 7l10 10M17 7L7 17',
  lock: 'M7 11V8a5 5 0 0 1 10 0v3M6 11h12v9H6z',
};
export const PACE_COLOR = { you: '#0D9488', best: '#7C5CDB', highest: '#D97706', budget: '#526663', typical: '#526663' };

const reduced = () => typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// A number that counts up to its value (and from its last value on change).
export function useCountUp(value, ms = 950) {
  const [shown, setShown] = useState(reduced() ? value : 0);
  const from = useRef(reduced() ? value : 0);
  useEffect(() => {
    if (reduced()) { setShown(value); from.current = value; return undefined; }
    const start = performance.now();
    const a = from.current;
    let raf;
    const step = (t) => {
      const k = Math.min(1, (t - start) / ms);
      const eased = 1 - (1 - k) ** 3;
      setShown(a + (value - a) * eased);
      if (k < 1) raf = requestAnimationFrame(step);
      else from.current = value;
    };
    raf = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(raf); from.current = value; };
  }, [value, ms]);
  return shown;
}

// Becomes true just after mount, so CSS transitions run from their start.
function useReady(delay = 60) {
  const [ready, setReady] = useState(reduced());
  useEffect(() => { const t = setTimeout(() => setReady(true), delay); return () => clearTimeout(t); }, [delay]);
  return ready;
}

// An icon drawn inside an SVG at (x, y), 24-unit paths scaled to size.
const SvgIcon = ({ d, x, y, size = 12, color = '#FFFFFF', stroke = 2.6 }) => (
  <g transform={`translate(${x - size / 2},${y - size / 2}) scale(${size / 24})`}>
    <path d={d} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" />
  </g>
);

// The month as a dial: the arc fills to what's been spent, a faint arc runs on
// to where the month is likely to end, a notch marks today's even pace, and
// badges sit at the best month, budget and highest month totals.
// marks: [{ key, value, color, icon }]
export function PaceGauge({ spent, max, pace = null, projected = null, marks = [], over = false, label, children }) {
  const ready = useReady(80);
  const W = 320; const cx = 160; const cy = 150; const r = 112;
  const pt = (f, rad = r) => {
    const a = ((210 - 240 * Math.max(0, Math.min(1, f))) * Math.PI) / 180;
    return [cx + rad * Math.cos(a), cy - rad * Math.sin(a)];
  };
  const [sx, sy] = pt(0); const [ex, ey] = pt(1);
  const arc = `M${sx.toFixed(1)},${sy.toFixed(1)}A${r},${r} 0 1 1 ${ex.toFixed(1)},${ey.toFixed(1)}`;
  const frac = (v) => (max > 0 ? Math.max(0, Math.min(1, v / max)) : 0);
  const f = frac(spent);
  const pf = projected !== null ? frac(projected) : null;
  // Badges that would touch move further out.
  const placed = [...marks].sort((a, b) => a.value - b.value).map((m) => ({ ...m, f: frac(m.value), ring: 0 }));
  placed.forEach((m, i) => { if (i > 0 && m.f - placed[i - 1].f < 0.075 && placed[i - 1].ring === 0) m.ring = 1; });
  const grad = over ? ['#FDBA74', '#FFE4D2'] : ['#5EEAD4', '#FFFFFF'];

  return (
    <div role="img" aria-label={label} style={{ position: 'relative', width: '100%', maxWidth: 340, margin: '0 auto' }}>
      <svg viewBox={`0 0 ${W} 238`} width="100%" style={{ display: 'block', overflow: 'visible' }} aria-hidden="true">
        <defs>
          <linearGradient id="sp-gauge-fill" x1="0" y1="1" x2="1" y2="0">
            <stop offset="0" stopColor={grad[0]} />
            <stop offset="1" stopColor={grad[1]} />
          </linearGradient>
        </defs>
        <path d={arc} fill="none" stroke="rgba(255,255,255,.14)" strokeWidth="18" strokeLinecap="round" />
        {pf !== null && pf > f && (
          <path d={arc} pathLength="1" fill="none" stroke="rgba(255,255,255,.22)" strokeWidth="18" strokeLinecap="round" strokeDasharray="1 1" strokeDashoffset={ready ? 1 - pf : 1} style={{ transition: 'stroke-dashoffset 1.4s var(--sp-out) .35s' }} />
        )}
        <path d={arc} pathLength="1" fill="none" stroke="url(#sp-gauge-fill)" strokeWidth="18" strokeLinecap="round" strokeDasharray="1 1" strokeDashoffset={ready ? 1 - Math.max(f, 0.001) : 1} style={{ transition: 'stroke-dashoffset 1.2s var(--sp-out)' }} />
        {pace !== null && (() => {
          const [ax, ay] = pt(frac(pace), r - 14); const [bx, by] = pt(frac(pace), r + 14);
          return <line className="sp-fade" x1={ax} y1={ay} x2={bx} y2={by} stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" style={{ animationDelay: '.9s' }} />;
        })()}
        {pf !== null && pf > f && (() => {
          const [px, py] = pt(pf);
          return <circle className="sp-fade" cx={px} cy={py} r="5" fill="none" stroke="#FFFFFF" strokeWidth="2" strokeOpacity=".8" style={{ animationDelay: '1.3s' }} />;
        })()}
        {placed.map((m, i) => {
          const out = r + 30 + m.ring * 26;
          const [lx, ly] = pt(m.f, r + 11); const [bx, by] = pt(m.f, out);
          return (
            <g key={m.key} className="sp-pop" style={{ animationDelay: `${0.6 + i * 0.12}s`, transformBox: 'fill-box', transformOrigin: 'center' }}>
              <line x1={lx} y1={ly} x2={bx} y2={by} stroke={m.color} strokeWidth="2" strokeOpacity=".9" />
              <circle cx={bx} cy={by} r="13" fill={m.color} stroke="#0B3F38" strokeWidth="3" />
              <SvgIcon d={m.icon} x={bx} y={by} size={13} color={m.iconColor || '#FFFFFF'} />
            </g>
          );
        })}
      </svg>
      <div style={{ position: 'absolute', left: 0, right: 0, top: '28%', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, pointerEvents: 'none' }}>
        {children}
      </div>
    </div>
  );
}

// Today's spending as liquid in a capsule, with a line across it for each
// daily limit. rows: [{ key, limit, passed }] tightest first.
export function LimitCapsule({ spend, rows, tone, label }) {
  const ready = useReady(120);
  const W = 76; const H = 196; const pad = 6;
  const open = rows.filter((x) => !x.passed && x.limit > 0);
  const scale = Math.max(1, spend, ...open.map((x) => x.limit)) * 1.22;
  const y = (v) => H - pad - ((H - pad * 2) * Math.min(v, scale)) / scale;
  const level = spend > 0 ? y(spend) : H - pad - 6;
  const colors = { good: ['#5EEAD4', '#0D9488'], warn: ['#FCD34D', '#D97706'], alert: ['#FDBA74', '#DC2626'] }[tone] || ['#5EEAD4', '#0D9488'];
  const wave = (amp) => {
    let d = `M0,${amp}`;
    for (let i = 0; i < 4; i++) d += `q${W / 4},${-amp * 2} ${W / 2},0 t${W / 2},0`;
    return `${d}V${H}H0Z`;
  };
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} style={{ flex: 'none', display: 'block', overflow: 'visible' }}>
      <defs>
        <clipPath id="sp-capsule"><rect x="2" y="2" width={W - 4} height={H - 4} rx={(W - 4) / 2} /></clipPath>
        <linearGradient id={`sp-liquid-${tone}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={colors[0]} />
          <stop offset="1" stopColor={colors[1]} />
        </linearGradient>
      </defs>
      {tone === 'alert' && <rect className="sp-glow" x="-2" y="-2" width={W + 4} height={H + 4} rx={(W + 4) / 2} fill="none" stroke="#DC2626" strokeWidth="3" />}
      <rect x="2" y="2" width={W - 4} height={H - 4} rx={(W - 4) / 2} fill="#F1F7F5" stroke="#DCE8E5" strokeWidth="1.5" />
      <g clipPath="url(#sp-capsule)">
        <g style={{ transform: `translateY(${ready ? level : H}px)`, transition: 'transform 1.3s var(--sp-out) .2s' }}>
          <path className="sp-wave-run slow" d={wave(5)} fill={colors[0]} fillOpacity=".45" />
          <path className="sp-wave-run" d={wave(4)} fill={`url(#sp-liquid-${tone})`} />
        </g>
        {open.map((x) => (
          <line key={x.key} x1="0" x2={W} y1={y(x.limit)} y2={y(x.limit)} stroke={PACE_COLOR[x.key]} strokeWidth="2" strokeDasharray="4 4" />
        ))}
      </g>
      {open.map((x) => (
        <g key={x.key} className="sp-pop" style={{ animationDelay: '.5s', transformBox: 'fill-box', transformOrigin: 'center' }}>
          <circle cx={W - 2} cy={y(x.limit)} r="10" fill={PACE_COLOR[x.key]} stroke="#FFFFFF" strokeWidth="2.5" />
          <SvgIcon d={PACE_ICON[x.key]} x={W - 2} y={y(x.limit)} size={11} />
        </g>
      ))}
    </svg>
  );
}

// Where everyone stood on the same day of the month, lowest first.
// racers: [{ key, name, value, color, icon, you }]
export function Standings({ racers, format: fmt }) {
  const max = Math.max(1, ...racers.map((x) => x.value));
  return (
    <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
      {racers.map((x, i) => (
        <li key={x.key} className="sp-rise" style={{ animationDelay: `${0.08 * i}s`, display: 'grid', gridTemplateColumns: '22px 34px minmax(0, 1fr) auto', alignItems: 'center', gap: 10 }}>
          <span className="sp-money" style={{ fontSize: 15, color: x.you ? '#0A1F1C' : '#9DB2AD', textAlign: 'center' }}>{i + 1}</span>
          <span className="sp-ic" style={{ width: 34, height: 34, background: x.you ? x.color : `${x.color}1F`, color: x.you ? '#FFFFFF' : x.color, boxShadow: x.you ? `0 8px 16px -8px ${x.color}` : 'none' }}>
            {x.you ? <span style={{ fontSize: 11, fontWeight: 800 }}>You</span> : <Ico d={x.icon} size={16} stroke={2.4} />}
          </span>
          <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 5 }}>
            <span style={{ fontSize: 12, fontWeight: x.you ? 700 : 500, color: x.you ? '#0A1F1C' : '#526663', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{x.name}</span>
            <div style={{ height: 8, borderRadius: 4, background: '#EEF4F2', overflow: 'hidden' }}>
              <span className="sp-fillx" style={{ display: 'block', height: '100%', width: `${Math.max(2, (x.value / max) * 100)}%`, borderRadius: 4, background: x.you ? `linear-gradient(90deg, #5EEAD4, ${x.color})` : x.color, opacity: x.you ? 1 : 0.55, animationDelay: `${0.15 + 0.08 * i}s` }} />
            </div>
          </div>
          <strong className="sp-money" style={{ fontSize: 15, fontWeight: x.you ? 700 : 600, color: x.you ? '#0A1F1C' : '#37524E' }}>{fmt(x.value)}</strong>
        </li>
      ))}
    </ol>
  );
}

const CELL = {
  good: { bg: '#DDF3EC', fg: '#075E46' },
  warn: { bg: '#FDF0D5', fg: '#7A4700' },
  alert: { bg: '#FDE4DD', fg: '#9F3412' },
  none: { bg: '#F1F7F5', fg: '#7D928E' },
};

// The month as a calendar, each day coloured by how its spending compared
// with that day's limits. Tap a day to see it.
export function DayCalendar({ year, month, days, marks, today = null, selected, onSelect, describe }) {
  const lead = (new Date(year, month, 1).getDay() + 6) % 7; // Monday first
  const cells = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  return (
    <div>
      <div aria-hidden="true" style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 6, marginBottom: 6 }}>
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <span key={i} style={{ textAlign: 'center', fontSize: 11, fontWeight: 600, color: '#9DB2AD' }}>{d}</span>)}
      </div>
      <div role="grid" aria-label="Days of the month" style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 6 }}>
        {cells.map((d, i) => {
          if (d === null) return <span key={`b${i}`} />;
          const mk = marks[d];
          const look = mk ? CELL[mk.tone] : null;
          const isToday = d === today;
          const on = d === selected;
          return (
            <button
              key={d}
              type="button"
              disabled={!mk}
              onClick={() => onSelect(d)}
              aria-pressed={on}
              aria-label={describe(d)}
              className="sp-pop"
              style={{
                animationDelay: `${Math.min(i, 40) * 14}ms`,
                position: 'relative', aspectRatio: '1', borderRadius: 12, fontSize: 12, fontWeight: 700,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                background: look ? look.bg : 'transparent',
                color: look ? look.fg : '#B9CCC7',
                border: look ? 'none' : '1.5px dashed #DCE8E5',
                boxShadow: on ? '0 0 0 2px #0B3F38' : isToday ? '0 0 0 2px #0D9488' : 'none',
                cursor: mk ? 'pointer' : 'default',
              }}
            >
              {d}
              {mk && mk.tone === 'alert' && <span aria-hidden="true" style={{ position: 'absolute', top: 4, right: 4, width: 5, height: 5, borderRadius: 3, background: '#DC2626' }} />}
              {isToday && <span aria-hidden="true" className="sp-today-pulse" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export const dayTitle = (year, month, d) => format(new Date(year, month, d), 'EEE d MMM');
