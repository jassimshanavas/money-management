import React, { useEffect, useId, useRef, useState } from 'react';
import { compact } from '../lib/finance';

// Hand-drawn SVG charts for the Spentro screens. Thin 2px lines, rounded bar
// tops, quiet grid, and a readout that follows the pointer, the keyboard, or
// a tap. Colours for several series come in a fixed order (checked for colour
// blindness and contrast) and stay with the series they were given to.

export const SERIES = ['#0D9488', '#D97706', '#7C5CDB', '#D6457A', '#2563EB'];

// Eight hues for tags, which have no colour of their own (same checks passed;
// three are light on white, so tags are always named next to their colour).
export const TAGS = ['#2A78D6', '#EB6834', '#1BAF7A', '#EDA100', '#E87BA4', '#008300', '#6250D6', '#E34948'];
export const NEUTRAL = '#94A3B8';

// A ring split into slices with a thin white gap between them. Hovering or
// focusing a slice shows its figures in the middle; tapping it opens it.
// slices: [{ id, name, amount, color }]
export function Donut({ slices, size = 236, center, label, onPick, format }) {
  const [hot, setHot] = useState(null);
  const total = slices.reduce((s, x) => s + x.amount, 0);
  const r = 100; const sw = 36; const C = 2 * Math.PI * r; const gap = slices.length > 1 ? 2.6 : 0;
  let acc = 0;
  const arcs = slices.map((x) => {
    const len = total > 0 ? (x.amount / total) * C : 0;
    const arc = { ...x, start: acc, len: Math.max(len > gap + 0.6 ? len - gap : Math.min(len, 0.6), 0) };
    acc += len;
    return arc;
  });
  const h = hot !== null && arcs[hot] ? arcs[hot] : null;
  return (
    <div style={{ position: 'relative', width: size, height: size, margin: '0 auto' }}>
      <svg className="sp-spin-in" width={size} height={size} viewBox="0 0 236 236" role="group" aria-label={label} style={{ display: 'block', overflow: 'visible' }}>
        <circle cx="118" cy="118" r={r} fill="none" stroke="#EEF4F2" strokeWidth={sw} />
        <g transform="rotate(-90 118 118)">
          {arcs.map((a, i) => a.len > 0 && (
            <circle
              key={a.id ?? a.name}
              cx="118" cy="118" r={r} fill="none"
              stroke={a.color} strokeWidth={hot === i ? sw + 6 : sw}
              strokeDasharray={`${a.len} ${C - a.len}`} strokeDashoffset={-a.start}
              tabIndex={0} role="button"
              aria-label={`${a.name}, ${format ? format(a.amount) : a.amount}, ${((a.amount / total) * 100).toFixed(1)} percent. Show entries`}
              onPointerEnter={() => setHot(i)} onPointerLeave={() => setHot(null)}
              onFocus={() => setHot(i)} onBlur={() => setHot(null)}
              onClick={() => onPick && onPick(a.id ?? a.name)}
              onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ' ') && onPick) { e.preventDefault(); onPick(a.id ?? a.name); } }}
              style={{ cursor: onPick ? 'pointer' : 'default', outline: 'none', opacity: hot === null || hot === i ? 1 : 0.45, transition: 'stroke-width .25s var(--sp-out), opacity .25s ease' }}
            />
          ))}
        </g>
      </svg>
      <div aria-live="polite" style={{ position: 'absolute', inset: 46, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2, textAlign: 'center', pointerEvents: 'none' }}>
        {h ? (
          <>
            <span style={{ maxWidth: '100%', fontSize: 12, fontWeight: 600, color: '#37524E', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{h.name}</span>
            <span className="sp-money" style={{ fontSize: 26 }}>{format ? format(h.amount) : h.amount}</span>
            <span style={{ fontSize: 12, color: '#526663' }}>{((h.amount / total) * 100).toFixed(1)}% of total</span>
          </>
        ) : center}
      </div>
    </div>
  );
}

function useWidth(ref, fallback = 340) {
  const [w, setW] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const set = () => setW(Math.max(220, Math.round(el.clientWidth)));
    set();
    if (typeof ResizeObserver === 'undefined') { window.addEventListener('resize', set); return () => window.removeEventListener('resize', set); }
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return w;
}

export function niceMax(v) {
  if (!(v > 0)) return 1;
  const exp = 10 ** Math.floor(Math.log10(v));
  const f = v / exp;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * exp;
}

// Smooth line that never overshoots the data (monotone cubic).
export function monotone(pts) {
  const n = pts.length;
  if (!n) return '';
  if (n === 1) return `M${pts[0][0]},${pts[0][1]}`;
  const dx = []; const m = [];
  for (let i = 0; i < n - 1; i++) { dx[i] = pts[i + 1][0] - pts[i][0]; m[i] = (pts[i + 1][1] - pts[i][1]) / (dx[i] || 1); }
  const t = [m[0]];
  for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2;
  t[n - 1] = m[n - 2];
  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) { t[i] = 0; t[i + 1] = 0; continue; }
    const a = t[i] / m[i]; const b = t[i + 1] / m[i]; const s = a * a + b * b;
    if (s > 9) { const k = 3 / Math.sqrt(s); t[i] = k * a * m[i]; t[i + 1] = k * b * m[i]; }
  }
  let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    d += `C${(pts[i][0] + h).toFixed(1)},${(pts[i][1] + h * t[i]).toFixed(1)} ${(pts[i + 1][0] - h).toFixed(1)},${(pts[i + 1][1] - h * t[i + 1]).toFixed(1)} ${pts[i + 1][0].toFixed(1)},${pts[i + 1][1].toFixed(1)}`;
  }
  return d;
}

const ticksFor = (n, want = 5) => {
  if (n <= want) return [...Array(n).keys()];
  const step = Math.ceil((n - 1) / (want - 1));
  const out = [];
  for (let i = 0; i < n; i += step) out.push(i);
  // Always label the last point; if it would crowd the previous label, it takes that label's place.
  const lastTick = out[out.length - 1];
  if (lastTick !== n - 1) {
    if (n - 1 - lastTick < step * 0.6) out[out.length - 1] = n - 1;
    else out.push(n - 1);
  }
  return out;
};

function useScrub(n, onPick) {
  const [hover, setHover] = useState(null);
  const keys = (e, current) => {
    if (!n) return;
    const at = hover ?? current ?? n - 1;
    if (e.key === 'ArrowRight') { e.preventDefault(); setHover(Math.min(n - 1, at + 1)); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); setHover(Math.max(0, at - 1)); }
    else if ((e.key === 'Enter' || e.key === ' ') && onPick) { e.preventDefault(); onPick(at); }
    else if (e.key === 'Escape') setHover(null);
  };
  // A position left over from a longer series is ignored.
  return { hover: hover !== null && hover < n ? hover : null, setHover, keys };
}

const Grid = ({ width, padL, padR, top, plotH, max }) => (
  <g aria-hidden="true">
    {[1, 0.5, 0].map((f) => {
      const y = top + plotH * (1 - f);
      return (
        <g key={f}>
          <line x1={padL} x2={width - padR} y1={y} y2={y} stroke={f === 0 ? '#D3E2DF' : '#E8F0EE'} strokeWidth="1" />
          <text x={width - 2} y={y + 3.5} textAnchor="end" fontSize="10" fill="#6B807C">{f === 0 ? '0' : compact(max * f)}</text>
        </g>
      );
    })}
  </g>
);

// One series over time, as an area or as bars. Tap a point to pick it.
export function TrendChart({ points, kind = 'area', selected: rawSelected = null, onSelect, format, color = '#0D9488', height = 210, label, animKey, unit }) {
  const ref = useRef(null);
  const width = useWidth(ref);
  const n = points.length;
  const selected = rawSelected !== null && rawSelected !== undefined && rawSelected < n ? rawSelected : null;
  const { hover, setHover, keys } = useScrub(n, onSelect);
  const padL = 6; const padR = 36; const top = 10; const bottom = 24;
  const plotW = width - padL - padR; const plotH = height - top - bottom;
  const max = niceMax(Math.max(0, ...points.map((p) => p.amount)));
  const band = plotW / Math.max(1, n);
  const x = (i) => (kind === 'bar' ? padL + band * (i + 0.5) : padL + (n === 1 ? plotW / 2 : (i * plotW) / (n - 1)));
  const y = (v) => top + plotH * (1 - v / max);
  const pts = points.map((p, i) => [x(i), y(p.amount)]);
  const line = monotone(pts);
  const base = top + plotH;
  const area = n ? `${line}L${pts[n - 1][0].toFixed(1)},${base}L${pts[0][0].toFixed(1)},${base}Z` : '';
  const focus = hover ?? selected;
  const shown = focus !== null && focus !== undefined ? points[focus] : null;
  const bw = Math.max(3, Math.min(26, band * 0.62));
  const pick = (e) => {
    const r = ref.current.getBoundingClientRect();
    const px = e.clientX - r.left;
    const i = kind === 'bar' ? Math.floor((px - padL) / band) : Math.round(((px - padL) / plotW) * (n - 1));
    return Math.max(0, Math.min(n - 1, i));
  };

  return (
    <div>
      <div aria-live="polite" style={{ minHeight: 40, padding: '0 14px', borderRadius: 14, background: '#F1F7F5', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, fontSize: 12 }}>
        {shown ? (
          <>
            <span style={{ color: '#37524E' }}>{shown.label}{focus === selected && hover === null ? ' · showing below' : ''}</span>
            <strong style={{ fontSize: 13 }}>{format(shown.amount)}</strong>
          </>
        ) : <span style={{ color: '#526663' }}>Tap or hover the chart to see a {unit || (kind === 'bar' ? 'month' : 'point')}</span>}
      </div>
      <div ref={ref} style={{ position: 'relative', marginTop: 10, touchAction: 'pan-y' }}>
        <svg
          width={width}
          height={height}
          role="group"
          aria-label={`${label}. Use the left and right arrow keys to move, Enter to filter the list.`}
          tabIndex={0}
          onKeyDown={(e) => keys(e, selected)}
          onPointerMove={(e) => n && setHover(pick(e))}
          onPointerLeave={() => setHover(null)}
          onClick={(e) => n && onSelect && onSelect(pick(e))}
          style={{ display: 'block', cursor: 'pointer', outline: 'none', overflow: 'visible' }}
        >
          <Grid width={width} padL={padL} padR={padR} top={top} plotH={plotH} max={max} />
          {kind === 'area' ? (
            <g key={animKey}>
              <path className="sp-fade" d={area} fill={color} fillOpacity=".14" />
              <path className="sp-draw" pathLength="1" d={line} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
            </g>
          ) : (
            <g key={animKey}>
              {points.map((p, i) => {
                const h = Math.max(p.amount > 0 ? 3 : 0, base - y(p.amount));
                const dim = selected !== null && selected !== undefined && selected !== i;
                return h > 0 && <path key={i} className="sp-svg-grow" d={`M${x(i) - bw / 2},${base}V${base - h + 4}q0-4 4-4h${bw - 8}q4 0 4 4V${base}Z`} fill={color} fillOpacity={dim ? 0.35 : 1} style={{ animationDelay: `${Math.min(i, 12) * 25}ms` }} />;
              })}
            </g>
          )}
          {focus !== null && focus !== undefined && n > 0 && (
            <g aria-hidden="true">
              <line x1={x(focus)} x2={x(focus)} y1={top} y2={base} stroke="#0A1F1C" strokeOpacity=".18" strokeWidth="1" />
              {kind === 'area' && <circle cx={x(focus)} cy={y(points[focus].amount)} r="5.5" fill={color} stroke="#FFFFFF" strokeWidth="2.5" />}
            </g>
          )}
          {selected !== null && selected !== undefined && selected !== focus && kind === 'area' && (
            <circle aria-hidden="true" cx={x(selected)} cy={y(points[selected].amount)} r="4.5" fill="#FFFFFF" stroke={color} strokeWidth="2" />
          )}
          <g aria-hidden="true" fontSize="10" fill="#6B807C" textAnchor="middle">
            {ticksFor(n, kind === 'bar' ? 6 : 5).map((i) => <text key={i} x={Math.min(width - padR - 8, Math.max(padL + 14, x(i)))} y={height - 6}>{points[i].tick}</text>)}
          </g>
        </svg>
      </div>
    </div>
  );
}

// Several series over the same buckets, one line each.
export function CompareChart({ points, cats, format, height = 230, label }) {
  const ref = useRef(null);
  const width = useWidth(ref);
  const n = points.length;
  const { hover, setHover, keys } = useScrub(n);
  const padL = 6; const padR = 36; const top = 10; const bottom = 24;
  const plotW = width - padL - padR; const plotH = height - top - bottom;
  const max = niceMax(Math.max(0, ...points.flatMap((p) => cats.map((c) => p.values[c.name] || 0))));
  const x = (i) => padL + (n === 1 ? plotW / 2 : (i * plotW) / (n - 1));
  const y = (v) => top + plotH * (1 - v / max);
  const base = top + plotH;
  const pick = (e) => { const r = ref.current.getBoundingClientRect(); return Math.max(0, Math.min(n - 1, Math.round(((e.clientX - r.left - padL) / plotW) * (n - 1)))); };
  const shown = hover !== null ? points[hover] : null;

  return (
    <div>
      <div aria-live="polite" style={{ minHeight: 44, padding: '8px 14px', borderRadius: 14, background: '#F1F7F5', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 12px', fontSize: 12 }}>
        {shown ? (
          <>
            <strong style={{ flex: '1 0 100%', fontWeight: 600, color: '#37524E' }}>{shown.label}</strong>
            {cats.map((c) => <span key={c.name} style={{ display: 'flex', alignItems: 'center', gap: 5 }}><span style={{ width: 8, height: 8, borderRadius: 3, background: c.color }} />{c.name}<strong>{format(shown.values[c.name] || 0)}</strong></span>)}
          </>
        ) : <span style={{ color: '#526663' }}>Hover or tap the chart to compare a {n > 40 ? 'month' : 'point'}</span>}
      </div>
      <div ref={ref} style={{ marginTop: 10, touchAction: 'pan-y' }}>
        <svg width={width} height={height} role="group" aria-label={label} tabIndex={0} onKeyDown={(e) => keys(e, null)} onPointerMove={(e) => n && setHover(pick(e))} onPointerLeave={() => setHover(null)} style={{ display: 'block', outline: 'none', overflow: 'visible' }}>
          <Grid width={width} padL={padL} padR={padR} top={top} plotH={plotH} max={max} />
          {cats.map((c) => (
            <path key={c.name} className="sp-draw" pathLength="1" d={monotone(points.map((p, i) => [x(i), y(p.values[c.name] || 0)]))} fill="none" stroke={c.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
          ))}
          {hover !== null && (
            <g aria-hidden="true">
              <line x1={x(hover)} x2={x(hover)} y1={top} y2={base} stroke="#0A1F1C" strokeOpacity=".18" />
              {cats.map((c) => <circle key={c.name} cx={x(hover)} cy={y(points[hover].values[c.name] || 0)} r="4.5" fill={c.color} stroke="#FFFFFF" strokeWidth="2" />)}
            </g>
          )}
          <g aria-hidden="true" fontSize="10" fill="#6B807C" textAnchor="middle">
            {ticksFor(n).map((i) => <text key={i} x={Math.min(width - padR - 8, Math.max(padL + 14, x(i)))} y={height - 6}>{points[i].tick}</text>)}
          </g>
        </svg>
      </div>
    </div>
  );
}

// Six months of actual spending, this month's run-rate, and next month's
// forecast with its uncertainty band.
export function ForecastChart({ data, format, color = '#0D9488', height = 190, label }) {
  const ref = useRef(null);
  const width = useWidth(ref);
  const n = data.length;
  const { hover, setHover, keys } = useScrub(n);
  const padL = 14; const padR = 36; const top = 12; const bottom = 24;
  const plotW = width - padL - padR; const plotH = height - top - bottom;
  const max = niceMax(Math.max(1, ...data.flatMap((d) => [d.actual || 0, d.runRate || 0, d.upperBound || 0, d.forecastLine || 0])));
  const x = (i) => padL + (n === 1 ? plotW / 2 : (i * plotW) / (n - 1));
  const y = (v) => top + plotH * (1 - v / max);
  const base = top + plotH;
  const actualPts = data.map((d, i) => (d.actual != null ? [x(i), y(d.actual)] : null));
  // Solid line through months with spending; gaps stay gaps.
  const runs = [];
  actualPts.forEach((p) => { if (p) { if (!runs.length || runs[runs.length - 1].done) runs.push({ pts: [] }); runs[runs.length - 1].pts.push(p); } else if (runs.length) runs[runs.length - 1].done = true; });
  const fPts = data.map((d, i) => (d.forecastLine != null ? [x(i), y(d.forecastLine)] : null)).filter(Boolean);
  const last = data[n - 1];
  const cur = data.findIndex((d) => d.isCurrentMonth);
  const bandW = Math.min(22, plotW / Math.max(1, n) * 0.5);
  const pick = (e) => { const r = ref.current.getBoundingClientRect(); return Math.max(0, Math.min(n - 1, Math.round(((e.clientX - r.left - padL) / plotW) * (n - 1)))); };
  const shown = hover !== null ? data[hover] : null;

  return (
    <div>
      <div aria-live="polite" style={{ minHeight: 40, padding: '6px 14px', borderRadius: 14, background: '#F1F7F5', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '2px 12px', fontSize: 12 }}>
        {shown ? (
          <>
            <strong style={{ fontWeight: 600, color: '#37524E', marginRight: 'auto' }}>{shown.label}{shown.isForecast ? ' forecast' : shown.isCurrentMonth ? ' so far' : ''}</strong>
            {shown.isForecast
              ? <span>{format(shown.predicted)} <span style={{ color: '#526663' }}>({format(shown.lowerBound)} – {format(shown.upperBound)})</span></span>
              : <span>{format(shown.actual || 0)}{shown.runRate ? <span style={{ color: '#526663' }}> · on pace for {format(shown.runRate)}</span> : null}</span>}
          </>
        ) : <span style={{ color: '#526663' }}>Hover or tap a month for its figures</span>}
      </div>
      <div ref={ref} style={{ marginTop: 10, touchAction: 'pan-y' }}>
        <svg width={width} height={height} role="group" aria-label={label} tabIndex={0} onKeyDown={(e) => keys(e, null)} onPointerMove={(e) => n && setHover(pick(e))} onPointerLeave={() => setHover(null)} style={{ display: 'block', outline: 'none', overflow: 'visible' }}>
          <Grid width={width} padL={padL} padR={padR} top={top} plotH={plotH} max={max} />
          {last && last.isForecast && (
            <g aria-hidden="true">
              {cur >= 0 && data[cur].forecastLine != null && (
                <path className="sp-fade" d={`M${x(cur)},${y(data[cur].forecastLine)}L${x(n - 1)},${y(last.upperBound)}L${x(n - 1)},${y(last.lowerBound)}Z`} fill={color} fillOpacity=".12" />
              )}
              <rect className="sp-fade" x={x(n - 1) - bandW / 2} y={y(last.upperBound)} width={bandW} height={Math.max(2, y(last.lowerBound) - y(last.upperBound))} rx="5" fill={color} fillOpacity=".22" />
            </g>
          )}
          {runs.map((r, k) => r.pts.length > 1 && <path key={`a${k}`} className="sp-fade" d={`${monotone(r.pts)}L${r.pts[r.pts.length - 1][0]},${base}L${r.pts[0][0]},${base}Z`} fill={color} fillOpacity=".1" />)}
          <path d={monotone(fPts)} fill="none" stroke={color} strokeWidth="2" strokeDasharray="2 5" strokeLinecap="round" />
          {runs.map((r, k) => <path key={`l${k}`} className="sp-draw" pathLength="1" d={monotone(r.pts)} fill="none" stroke={color} strokeWidth="2.25" strokeLinejoin="round" strokeLinecap="round" />)}
          {actualPts.map((p, i) => p && <circle key={`d${i}`} cx={p[0]} cy={p[1]} r={hover === i ? 5 : 3} fill={color} stroke="#FFFFFF" strokeWidth="2" />)}
          {cur >= 0 && data[cur].runRate != null && (
            <g aria-hidden="true">
              <line x1={x(cur)} x2={x(cur)} y1={y(data[cur].actual || 0)} y2={y(data[cur].runRate)} stroke={color} strokeWidth="2" strokeDasharray="5 4" />
              <circle cx={x(cur)} cy={y(data[cur].runRate)} r="4" fill="#FFFFFF" stroke={color} strokeWidth="2" />
            </g>
          )}
          {last && last.isForecast && <circle cx={x(n - 1)} cy={y(last.predicted)} r={hover === n - 1 ? 7 : 6} fill={color} stroke="#FFFFFF" strokeWidth="3" />}
          {hover !== null && <line aria-hidden="true" x1={x(hover)} x2={x(hover)} y1={top} y2={base} stroke="#0A1F1C" strokeOpacity=".15" />}
          <g aria-hidden="true" fontSize="10" fill="#6B807C" textAnchor="middle">
            {data.map((d, i) => <text key={i} x={x(i)} y={height - 6} fontWeight={d.isForecast ? 700 : 400} fill={d.isForecast ? '#0A1F1C' : '#6B807C'}>{d.label}</text>)}
          </g>
        </svg>
      </div>
    </div>
  );
}

// Two series (income and spending) over the last few months, with the
// forecast month shaded and reached by a dotted line to a hollow point, so it
// reads as an estimate rather than a record.
export function OutlookChart({ points, series, format, height = 210, label }) {
  const ref = useRef(null);
  const width = useWidth(ref);
  const n = points.length;
  const fi = points.findIndex((p) => p.forecast);
  const { hover, setHover, keys } = useScrub(n);
  const padL = 20; const padR = 36; const top = 14; const bottom = 36;
  const plotW = width - padL - padR; const plotH = height - top - bottom;
  const max = niceMax(Math.max(1, ...points.flatMap((p) => series.map((s) => p.values[s.key] || 0))));
  const x = (i) => padL + (n === 1 ? plotW / 2 : (i * plotW) / (n - 1));
  const y = (v) => top + plotH * (1 - v / max);
  const base = top + plotH;
  const past = points.map((p, i) => i).filter((i) => !points[i].forecast);
  const lastPast = past[past.length - 1];
  const colW = n > 1 ? plotW / (n - 1) : plotW;
  const pick = (e) => { const r = ref.current.getBoundingClientRect(); return Math.max(0, Math.min(n - 1, Math.round(((e.clientX - r.left - padL) / plotW) * (n - 1)))); };
  const at = hover ?? (fi >= 0 ? fi : n - 1);
  const shown = points[at];

  return (
    <div>
      <div aria-live="polite" style={{ minHeight: 44, padding: '8px 14px', borderRadius: 14, background: '#F1F7F5', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 14px', fontSize: 12 }}>
        {shown && (
          <>
            <strong style={{ fontWeight: 600, color: '#37524E', marginRight: 'auto' }}>{shown.long}{shown.forecast ? ' forecast' : ''}</strong>
            {series.map((s) => (
              <span key={s.key} style={{ display: 'flex', alignItems: 'center', gap: 5, whiteSpace: 'nowrap' }}>
                <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 999, background: s.color }} />{s.name}<strong>{format(shown.values[s.key] || 0)}</strong>
              </span>
            ))}
          </>
        )}
      </div>
      <div ref={ref} style={{ marginTop: 10, touchAction: 'pan-y' }}>
        <svg width={width} height={height} role="group" aria-label={label} tabIndex={0} onKeyDown={(e) => keys(e, at)} onPointerMove={(e) => n && setHover(pick(e))} onPointerLeave={() => setHover(null)} style={{ display: 'block', outline: 'none', overflow: 'visible' }}>
          {fi >= 0 && <rect className="sp-fade" x={x(fi) - Math.min(30, colW * 0.42)} y={top - 8} width={Math.min(60, colW * 0.84)} height={plotH + 8} rx="14" fill="#EEF5F3" />}
          <Grid width={width} padL={padL} padR={padR} top={top} plotH={plotH} max={max} />
          {series.map((s) => {
            const pts = past.map((i) => [x(i), y(points[i].values[s.key] || 0)]);
            return (
              <g key={s.key}>
                <path className="sp-draw" pathLength="1" d={monotone(pts)} fill="none" stroke={s.color} strokeWidth="2.25" strokeLinejoin="round" strokeLinecap="round" />
                {fi >= 0 && lastPast != null && (
                  <path d={`M${x(lastPast)},${y(points[lastPast].values[s.key] || 0)}L${x(fi)},${y(points[fi].values[s.key] || 0)}`} fill="none" stroke={s.color} strokeWidth="2.25" strokeDasharray="2 5" strokeLinecap="round" />
                )}
                {past.map((i) => <circle key={i} cx={x(i)} cy={y(points[i].values[s.key] || 0)} r={hover === i ? 5 : 3.5} fill={s.color} stroke="#FFFFFF" strokeWidth="2" />)}
                {fi >= 0 && <circle cx={x(fi)} cy={y(points[fi].values[s.key] || 0)} r={hover === fi ? 6.5 : 5.5} fill="#FFFFFF" stroke={s.color} strokeWidth="2.5" />}
              </g>
            );
          })}
          {hover !== null && <line aria-hidden="true" x1={x(hover)} x2={x(hover)} y1={top} y2={base} stroke="#0A1F1C" strokeOpacity=".15" />}
          <g aria-hidden="true" fontSize="11" textAnchor="middle">
            {points.map((p, i) => (
              <g key={i}>
                {p.forecast && <rect x={x(i) - 22} y={height - 27} width="44" height="24" rx="12" fill="#0B3F38" />}
                <text x={x(i)} y={height - 11} fontWeight={p.forecast || hover === i ? 700 : 500} fill={p.forecast ? '#FFFFFF' : hover === i ? '#0A1F1C' : '#526663'}>{p.label}</text>
              </g>
            ))}
          </g>
        </svg>
      </div>
    </div>
  );
}

// A rounder top for the pace chart than niceMax, so a 12k budget gets a 15k
// scale instead of 20k.
const paceTop = (v) => {
  if (!(v > 0)) return 1;
  const exp = 10 ** Math.floor(Math.log10(v));
  const f = v / exp;
  return ([1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((s) => f <= s) || 10) * exp;
};

// A month's running total, one line per series, over a dashed diagonal (the
// budget spread evenly through the month). The area above the diagonal is
// tinted: a line in it is spending faster than planned. Hover, tap or use the
// arrow keys to read any day.
// series: [{ key, name, color, values (index = day, 0 = start), width, area, hidden, endLabel }]
// guide: { name, total, hidden } · projection: { from, fromValue, value } · today: day or null
export function PaceChart({ days, series, guide, today = null, projection = null, format, dayLabel, label, zoneText, height = 250 }) {
  const ref = useRef(null);
  const width = useWidth(ref);
  const [hover, setHover] = useState(null);
  const padL = 8; const padR = 40; const top = 14; const bottom = 30;
  const plotW = width - padL - padR; const plotH = height - top - bottom;
  const base = top + plotH;
  const shown = series.filter((s) => !s.hidden && s.values.length);
  const showGuide = guide && !guide.hidden && guide.total > 0;
  const peak = Math.max(1, showGuide ? guide.total : 0, projection ? projection.value : 0, ...shown.flatMap((s) => s.values));
  const max = paceTop(peak * 1.04);
  const x = (d) => padL + (d / days) * plotW;
  const y = (v) => top + plotH * (1 - v / max);
  const guideAt = (d) => (guide ? (guide.total * d) / days : 0);
  const projAt = (d) => (projection && d >= projection.from ? projection.fromValue + ((projection.value - projection.fromValue) * (d - projection.from)) / Math.max(1, days - projection.from) : null);
  const defaultDay = today ?? days;
  const day = hover ?? defaultDay;
  const pick = (e) => {
    const r = ref.current.getBoundingClientRect();
    return Math.max(1, Math.min(days, Math.round(((e.clientX - r.left - padL) / plotW) * days)));
  };
  const keys = (e) => {
    const at = hover ?? defaultDay;
    if (e.key === 'ArrowRight') { e.preventDefault(); setHover(Math.min(days, at + 1)); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); setHover(Math.max(1, at - 1)); }
    else if (e.key === 'Home') { e.preventDefault(); setHover(1); }
    else if (e.key === 'End') { e.preventDefault(); setHover(days); }
    else if (e.key === 'Escape') setHover(null);
  };

  // Names at the end of each line, nudged apart so they never overlap.
  const labels = [];
  if (showGuide && guide.endLabel) labels.push({ key: 'guide', text: guide.endLabel, d: days, v: guide.total });
  shown.forEach((s) => { if (s.endLabel) labels.push({ key: s.key, text: s.endLabel, d: s.values.length - 1, v: s.values[s.values.length - 1] }); });
  // The projection's end marker takes a slot too, so no name sits on it.
  if (projection) labels.push({ key: 'proj', text: '', d: days, v: projection.value });
  labels.forEach((l) => { l.y = y(l.v) - 7; l.right = x(l.d) > padL + plotW * 0.62; });
  labels.sort((a, b) => a.y - b.y);
  for (let i = 0; i < labels.length; i++) {
    labels[i].y = Math.max(top + 9, labels[i].y);
    if (i > 0 && labels[i].y - labels[i - 1].y < 13) labels[i].y = labels[i - 1].y + 13;
  }
  for (let i = labels.length - 1; i >= 0; i--) {
    labels[i].y = Math.min(base - 4, labels[i].y);
    if (i < labels.length - 1 && labels[i + 1].y - labels[i].y < 13) labels[i].y = labels[i + 1].y - 13;
  }

  const ticks = [1, 8, 15, 22, days].filter((t, i, a) => a.indexOf(t) === i && (today === null || today >= days || Math.abs(x(t) - x(today)) > 32));
  const readout = [];
  shown.forEach((s) => { if (day < s.values.length) readout.push({ key: s.key, name: s.name, color: s.color, value: s.values[day], dash: s.dash }); });
  if (projection && day > projection.from) readout.push({ key: 'proj', name: 'Projected', color: series[0] && series[0].color, value: projAt(day), dash: '1 4', approx: true });
  if (showGuide) readout.push({ key: 'guide', name: guide.name, color: '#526663', value: guideAt(day), dash: '4 3' });
  // A floating card follows the pointer; with no pointer, a small pin shows
  // the value at today (or at the month's end). Screen readers get the same
  // figures through a polite live region.
  const tipW = 158;
  const tipLeft = hover !== null ? (x(hover) + 16 + tipW > width ? Math.max(0, x(hover) - 16 - tipW) : x(hover) + 16) : 0;
  const you = shown.find((s) => s.key === (series[0] && series[0].key));
  const pinDay = you ? Math.min(today ?? days, you.values.length - 1) : null;
  const pinText = you && pinDay !== null ? format(you.values[pinDay]) : '';
  const pinW = pinText.length * 6.6 + 16;

  return (
    <div>
      <div aria-live="polite" className="sp-sr">{dayLabel(day)}: {readout.map((r) => `${r.name} ${r.approx ? 'about ' : ''}${format(r.value)}`).join(', ')}</div>
      <div ref={ref} style={{ position: 'relative', touchAction: 'pan-y' }}>
        <svg
          width={width}
          height={height}
          role="group"
          aria-label={`${label}. Use the left and right arrow keys to read each day.`}
          tabIndex={0}
          onKeyDown={keys}
          onPointerDown={(e) => setHover(pick(e))}
          onPointerMove={(e) => setHover(pick(e))}
          onPointerLeave={() => setHover(null)}
          style={{ display: 'block', cursor: 'crosshair', outline: 'none', overflow: 'visible' }}
        >
          {showGuide && (
            <g aria-hidden="true">
              <path d={`M${x(0)},${y(0)}L${x(days)},${y(guide.total)}L${x(days)},${top}L${x(0)},${top}Z`} fill="#F97316" fillOpacity=".07" />
              {zoneText && <text x={padL + 8} y={top + 14} fontSize="10" fontWeight="600" fill="#9A3412" fillOpacity=".75">{zoneText}</text>}
            </g>
          )}
          <Grid width={width} padL={padL} padR={padR} top={top} plotH={plotH} max={max} />
          {showGuide && <path aria-hidden="true" d={`M${x(0)},${y(0)}L${x(days)},${y(guide.total)}`} stroke="#526663" strokeWidth="1.5" strokeDasharray="5 5" fill="none" />}
          {today !== null && today < days && <line aria-hidden="true" x1={x(today)} x2={x(today)} y1={top} y2={base} stroke="#0A1F1C" strokeOpacity=".14" strokeDasharray="2 3" />}
          {[...shown].reverse().map((s) => {
            const pts = s.values.map((v, d) => [x(d), y(v)]);
            const line = monotone(pts);
            return (
              <g key={s.key} aria-hidden="true">
                {s.area && pts.length > 1 && <path className="sp-fade" d={`${line}L${pts[pts.length - 1][0].toFixed(1)},${base}L${pts[0][0].toFixed(1)},${base}Z`} fill={s.color} fillOpacity=".12" />}
                <path className="sp-draw" pathLength="1" d={line} fill="none" stroke={s.color} strokeWidth={s.width || 2} strokeLinejoin="round" strokeLinecap="round" strokeOpacity={s.opacity || 1} />
              </g>
            );
          })}
          {projection && (
            <g aria-hidden="true">
              <path d={`M${x(projection.from)},${y(projection.fromValue)}L${x(days)},${y(projection.value)}`} fill="none" stroke={series[0].color} strokeWidth="2.25" strokeDasharray="1 6" strokeLinecap="round" />
              <circle cx={x(days)} cy={y(projection.value)} r="4.5" fill="#FFFFFF" stroke={series[0].color} strokeWidth="2.25" />
            </g>
          )}
          {today !== null && today < days && shown[0] && shown[0].key === series[0].key && today < shown[0].values.length && (
            <circle aria-hidden="true" cx={x(today)} cy={y(shown[0].values[today])} r="5" fill={shown[0].color} stroke="#FFFFFF" strokeWidth="2.5" />
          )}
          <g aria-hidden="true" fontSize="10" fontWeight="600" fill="#37524E" style={{ paintOrder: 'stroke' }} stroke="#FFFFFF" strokeWidth="3" strokeLinejoin="round">
            {labels.filter((l) => l.text).map((l) => <text key={l.key} x={l.right ? Math.min(x(l.d), padL + plotW) - 9 : x(l.d) + 8} y={l.y} textAnchor={l.right ? 'end' : 'start'}>{l.text}</text>)}
          </g>
          {hover === null && you && pinDay !== null && pinDay > 0 && (() => {
            const px = Math.min(Math.max(x(pinDay) - pinW / 2, padL), padL + plotW - pinW);
            const py = Math.max(top, y(you.values[pinDay]) - 34);
            return (
              <g aria-hidden="true" className="sp-pop" style={{ animationDelay: '1.1s', transformBox: 'fill-box', transformOrigin: 'center bottom' }}>
                <rect x={px} y={py} width={pinW} height="22" rx="11" fill="#0B3F38" />
                <text x={px + pinW / 2} y={py + 15} textAnchor="middle" fontSize="11" fontWeight="700" fill="#FFFFFF">{pinText}</text>
              </g>
            );
          })()}
          {hover !== null && (
            <g aria-hidden="true">
              <line x1={x(hover)} x2={x(hover)} y1={top} y2={base} stroke="#0A1F1C" strokeOpacity=".2" />
              {showGuide && <circle cx={x(hover)} cy={y(guideAt(hover))} r="3.5" fill="#FFFFFF" stroke="#526663" strokeWidth="2" />}
              {shown.map((s) => hover < s.values.length && <circle key={s.key} cx={x(hover)} cy={y(s.values[hover])} r="4.5" fill={s.color} stroke="#FFFFFF" strokeWidth="2" />)}
              {projAt(hover) !== null && hover > projection.from && <circle cx={x(hover)} cy={y(projAt(hover))} r="4" fill="#FFFFFF" stroke={series[0].color} strokeWidth="2" />}
            </g>
          )}
          <g aria-hidden="true" fontSize="10" fill="#6B807C" textAnchor="middle">
            {ticks.map((t) => <text key={t} x={x(t)} y={height - 10}>{t}</text>)}
            {today !== null && today < days && (
              <g>
                <rect x={x(today) - 22} y={height - 24} width="44" height="20" rx="10" fill="#0B3F38" />
                <text x={x(today)} y={height - 10} fill="#FFFFFF" fontWeight="700">Today</text>
              </g>
            )}
          </g>
        </svg>
        {hover !== null && (
          <div className="sp-fade" aria-hidden="true" style={{ position: 'absolute', top: top, left: tipLeft, width: tipW, padding: '9px 11px', borderRadius: 14, background: 'rgba(8,30,27,.94)', color: '#FFFFFF', fontSize: 12, lineHeight: '18px', pointerEvents: 'none', boxShadow: '0 14px 28px -14px rgba(5,46,41,.8)' }}>
            <div style={{ fontWeight: 700, marginBottom: 3 }}>{dayLabel(hover)}</div>
            {readout.map((r) => (
              <div key={r.key} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <svg width="12" height="8" style={{ flex: 'none' }}><line x1="1" y1="4" x2="11" y2="4" stroke={r.key === 'guide' ? '#C6D6D2' : r.color} strokeWidth="2.5" strokeLinecap="round" strokeDasharray={r.dash || undefined} /></svg>
                <span style={{ opacity: 0.75 }}>{r.name}</span>
                <strong style={{ marginLeft: 'auto' }}>{r.approx ? '≈ ' : ''}{format(r.value)}</strong>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// One stacked bar per statement, oldest on the left. Each bar is split into
// what the bill was made of, in a fixed colour and order from the baseline
// up; credits taken off it hang below the line in grey. The cycle still open
// is striped ("so far"). A dashed line marks the average closed statement.
// Hover, the arrow keys or a tap pick a month; Enter or a tap selects it.
// points: [{ key, tick, year, label, parts: { [id]: amount }, credits, total, open }]
// series: [{ id, name, color }]
export function StatementChart({ points, series, selected = null, onSelect, format, average = null, height = 224, label, animKey }) {
  const ref = useRef(null);
  const uid = `sc${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const width = useWidth(ref);
  const n = points.length;
  const { hover, setHover, keys } = useScrub(n, onSelect);
  const padL = 4; const padR = 42; const top = 12; const bottom = 30;
  const plotW = width - padL - padR; const plotH = height - top - bottom;
  const stackOf = (p) => series.reduce((s, k) => s + (p.parts[k.id] || 0), 0);
  const maxUp = niceMax(Math.max(0, ...points.map(stackOf), average || 0));
  const rawDown = Math.max(0, ...points.map((p) => p.credits || 0));
  const maxDown = rawDown > 0 ? niceMax(rawDown) : 0;
  const span = maxUp + maxDown;
  const zero = top + plotH * (maxUp / span);
  const y = (v) => zero - (v / span) * plotH;
  const band = plotW / Math.max(1, n);
  const x = (i) => padL + band * (i + 0.5);
  const bw = Math.max(6, Math.min(28, band * 0.58));
  const focus = hover ?? (selected !== null && selected < n ? selected : null);
  const shown = focus !== null ? points[focus] : null;
  const pick = (e) => { const r = ref.current.getBoundingClientRect(); return Math.max(0, Math.min(n - 1, Math.floor((e.clientX - r.left - padL) / band))); };
  const ticks = n <= 12 ? [...Array(n).keys()] : ticksFor(n, 6);
  const avgY = average > 0 ? y(average) : null;
  const gridAt = [maxUp, maxUp / 2, 0, ...(maxDown ? [-maxDown] : [])];
  const fillFor = (j, open) => (open ? `url(#${uid}h${j})` : series[j].color);
  const roundTop = (x0, yt, yb, w) => { const r = Math.min(4, (yb - yt), w / 2); return `M${x0},${yb}V${yt + r}q0-${r} ${r}-${r}h${w - 2 * r}q${r} 0 ${r} ${r}V${yb}Z`; };
  const roundBottom = (x0, yt, yb, w) => { const r = Math.min(4, (yb - yt), w / 2); return `M${x0},${yt}V${yb - r}q0 ${r} ${r} ${r}h${w - 2 * r}q${r} 0 ${r}-${r}V${yt}Z`; };

  return (
    <div>
      <div aria-live="polite" style={{ minHeight: 62, padding: '9px 14px', borderRadius: 14, background: '#F1F7F5', display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
        {shown ? (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10 }}>
              <span style={{ color: '#37524E', fontWeight: 600 }}>{shown.label}</span>
              <strong className="sp-money" style={{ fontSize: 14, whiteSpace: 'nowrap' }}>{shown.open ? 'So far ' : ''}{format(shown.total)}</strong>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '2px 12px', color: '#37524E' }}>
              {series.filter((s) => shown.parts[s.id] > 0).map((s) => (
                <span key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 5, whiteSpace: 'nowrap' }}><span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 2, background: s.color }} />{s.name}<strong style={{ color: '#0A1F1C' }}>{format(shown.parts[s.id])}</strong></span>
              ))}
              {shown.credits > 0 && <span style={{ display: 'flex', alignItems: 'center', gap: 5, whiteSpace: 'nowrap' }}><span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 2, background: NEUTRAL }} />Credits<strong style={{ color: '#0A1F1C' }}>−{format(shown.credits)}</strong></span>}
              {stackOf(shown) === 0 && !shown.credits && <span>No charges on this statement</span>}
            </div>
          </>
        ) : <span style={{ color: '#526663', margin: 'auto 0' }}>Hover or tap a bar to see that statement</span>}
      </div>
      <div ref={ref} style={{ marginTop: 10, touchAction: 'pan-y' }}>
        <svg
          width={width}
          height={height}
          role="group"
          aria-label={`${label}. Use the left and right arrow keys to move between statements, Enter to open one.`}
          tabIndex={0}
          onKeyDown={(e) => keys(e, selected)}
          onPointerMove={(e) => n && setHover(pick(e))}
          onPointerLeave={() => setHover(null)}
          onClick={(e) => n && onSelect && onSelect(pick(e))}
          style={{ display: 'block', cursor: 'pointer', outline: 'none', overflow: 'visible' }}
        >
          <defs>
            {series.map((s, j) => (
              <pattern key={s.id} id={`${uid}h${j}`} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <rect width="5" height="5" fill={s.color} fillOpacity=".3" />
                <rect width="2.4" height="5" fill={s.color} />
              </pattern>
            ))}
          </defs>
          <g aria-hidden="true">
            {gridAt.map((v) => {
              const gy = y(v);
              const nearAvg = avgY !== null && Math.abs(gy - avgY) < 12;
              return (
                <g key={v}>
                  <line x1={padL} x2={width - padR} y1={gy} y2={gy} stroke={v === 0 ? '#C9DAD6' : '#E8F0EE'} strokeWidth="1" />
                  {!nearAvg && <text x={width - 2} y={gy + 3.5} textAnchor="end" fontSize="10" fill="#6B807C">{v === 0 ? '0' : `${v < 0 ? '−' : ''}${compact(Math.abs(v))}`}</text>}
                </g>
              );
            })}
          </g>
          {focus !== null && <rect aria-hidden="true" x={x(focus) - band / 2 + 2} y={top - 6} width={Math.max(0, band - 4)} height={plotH + 12} rx="10" fill="#0A1F1C" fillOpacity=".05" />}
          <g key={animKey}>
            {points.map((p, i) => {
              const x0 = x(i) - bw / 2;
              const dim = focus !== null && focus !== i;
              const segs = series.map((s, j) => ({ j, v: p.parts[s.id] || 0 })).filter((d) => d.v > 0);
              let acc = 0;
              const rects = segs.map((d, k) => {
                const yb0 = y(acc); acc += d.v; const yt0 = y(acc);
                const last = k === segs.length - 1;
                const yb = yb0 - (k === 0 ? 0 : 1);
                let yt = yt0 + (last ? 0 : 1);
                if (last && yb - yt < 3) yt = yb - 3;
                if (yb - yt < 0.6) return null;
                return last
                  ? <path key={d.j} d={roundTop(x0, yt, yb, bw)} fill={fillFor(d.j, p.open)} />
                  : <rect key={d.j} x={x0} y={yt} width={bw} height={yb - yt} fill={fillFor(d.j, p.open)} />;
              });
              const down = p.credits > 0 ? Math.max(3, y(-p.credits) - zero - 1) : 0;
              return (
                <g key={p.key} opacity={dim ? 0.42 : 1} style={{ transition: 'opacity .25s' }}>
                  {segs.length > 0 && <g className="sp-svg-grow" style={{ animationDelay: `${Math.min(i, 12) * 30}ms` }}>{rects}</g>}
                  {down > 0 && <path d={roundBottom(x0, zero + 1, zero + 1 + down, bw)} fill={NEUTRAL} fillOpacity={p.open ? 0.55 : 1} style={{ transformBox: 'fill-box', transformOrigin: 'top', animation: `sp-grow .8s var(--sp-out) ${Math.min(i, 12) * 30}ms both` }} />}
                </g>
              );
            })}
          </g>
          {avgY !== null && (
            <g aria-hidden="true">
              <line x1={padL} x2={width - padR + 2} y1={avgY} y2={avgY} stroke="#0A1F1C" strokeOpacity=".5" strokeWidth="1.25" strokeDasharray="3 3" />
              <text x={width - 2} y={avgY - 2} textAnchor="end" fontSize="9.5" fontWeight="700" fill="#37524E">avg</text>
              <text x={width - 2} y={avgY + 9} textAnchor="end" fontSize="9.5" fill="#37524E">{compact(average)}</text>
            </g>
          )}
          <g aria-hidden="true" textAnchor="middle">
            {ticks.map((i) => (
              <g key={i}>
                <text x={x(i)} y={height - 15} fontSize="10" fontWeight={focus === i ? 700 : 400} fill={focus === i ? '#0A1F1C' : '#6B807C'}>{points[i].tick}</text>
                {(i === 0 || points[i].tick === 'Jan') && <text x={x(i)} y={height - 3} fontSize="9" fill="#8DA19D">{points[i].year}</text>}
              </g>
            ))}
          </g>
        </svg>
      </div>
    </div>
  );
}

// One column per coming pay, as tall as the pay (and any other income then):
// the card bills it pays from the baseline up (an estimate striped), and what
// is left on top. When the bills are more than the pay, the column goes past
// a line at the pay and the gap is marked short. Tap or the arrow keys pick one.
// points: [{ key, tick, sub, label, income, known, estimate }]
export function PaydayChart({ points, selected = null, onSelect, format, height = 200, label, colors = { bills: SERIES[1], left: SERIES[0] } }) {
  const ref = useRef(null);
  const uid = `pc${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const width = useWidth(ref);
  const n = points.length;
  const { hover, setHover, keys } = useScrub(n, onSelect);
  const padL = 4; const padR = 42; const top = 14; const bottom = 34;
  const plotW = width - padL - padR; const plotH = height - top - bottom;
  const max = niceMax(Math.max(1, ...points.map((p) => Math.max(p.income, p.known + p.estimate))));
  const y = (v) => top + plotH * (1 - v / max);
  const base = top + plotH;
  const band = plotW / Math.max(1, n);
  const x = (i) => padL + band * (i + 0.5);
  const bw = Math.max(10, Math.min(44, band * 0.5));
  const focus = hover ?? (selected !== null && selected < n ? selected : null);
  const shown = focus !== null ? points[focus] : null;
  const pick = (e) => { const r = ref.current.getBoundingClientRect(); return Math.max(0, Math.min(n - 1, Math.floor((e.clientX - r.left - padL) / band))); };
  const roundTop = (x0, yt, yb, w) => { const r = Math.min(5, (yb - yt), w / 2); return `M${x0},${yb}V${yt + r}q0-${r} ${r}-${r}h${w - 2 * r}q${r} 0 ${r} ${r}V${yb}Z`; };

  return (
    <div>
      <div aria-live="polite" style={{ minHeight: 44, padding: '8px 14px', borderRadius: 14, background: '#F1F7F5', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '2px 12px', fontSize: 12 }}>
        {shown ? (
          <>
            <strong style={{ flex: '1 0 100%', fontWeight: 600, color: '#37524E' }}>{shown.label}</strong>
            <span>Pay <strong>{format(shown.income)}</strong></span>
            <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}><span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 2, background: colors.bills }} />Card bills <strong>{format(shown.known + shown.estimate)}</strong></span>
            <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}><span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 2, background: shown.income - shown.known - shown.estimate < 0 ? '#C2410C' : colors.left }} />{shown.income - shown.known - shown.estimate < 0 ? 'Short' : 'Left'} <strong>{format(Math.abs(shown.income - shown.known - shown.estimate))}</strong></span>
          </>
        ) : <span style={{ color: '#526663' }}>Hover or tap a pay to see it</span>}
      </div>
      <div ref={ref} style={{ marginTop: 10, touchAction: 'pan-y' }}>
        <svg width={width} height={height} role="group" aria-label={`${label}. Use the left and right arrow keys to move between pays, Enter to pick one.`} tabIndex={0}
          onKeyDown={(e) => keys(e, selected)} onPointerMove={(e) => n && setHover(pick(e))} onPointerLeave={() => setHover(null)} onClick={(e) => n && onSelect && onSelect(pick(e))}
          style={{ display: 'block', cursor: 'pointer', outline: 'none', overflow: 'visible' }}>
          <defs>
            <pattern id={`${uid}e`} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="5" height="5" fill={colors.bills} fillOpacity=".3" />
              <rect width="2.4" height="5" fill={colors.bills} />
            </pattern>
          </defs>
          <Grid width={width} padL={padL} padR={padR} top={top} plotH={plotH} max={max} />
          {focus !== null && <rect aria-hidden="true" x={x(focus) - band / 2 + 3} y={top - 8} width={Math.max(0, band - 6)} height={plotH + 14} rx="12" fill="#0A1F1C" fillOpacity=".05" />}
          {points.map((p, i) => {
            const x0 = x(i) - bw / 2;
            const bills = p.known + p.estimate;
            const left = Math.max(0, p.income - bills);
            const segs = [['known', p.known, colors.bills], ['estimate', p.estimate, `url(#${uid}e)`], ['left', left, colors.left]].filter((s) => s[1] > 0);
            let acc = 0;
            const dim = focus !== null && focus !== i;
            return (
              <g key={p.key} opacity={dim ? 0.45 : 1} style={{ transition: 'opacity .25s' }}>
                <g className="sp-svg-grow" style={{ animationDelay: `${i * 60}ms` }}>
                  {segs.map(([id, v, fill], k) => {
                    const yb0 = y(acc); acc += v; const yt0 = y(acc);
                    const last = k === segs.length - 1;
                    const yb = yb0 - (k === 0 ? 0 : 1);
                    let yt = yt0 + (last ? 0 : 1);
                    if (last && yb - yt < 3) yt = yb - 3;
                    if (yb - yt < 0.6) return null;
                    return last ? <path key={id} d={roundTop(x0, yt, yb, bw)} fill={fill} /> : <rect key={id} x={x0} y={yt} width={bw} height={yb - yt} fill={fill} />;
                  })}
                </g>
                {bills > p.income && p.income > 0 && (
                  <g aria-hidden="true">
                    <line x1={x0 - 4} x2={x0 + bw + 4} y1={y(p.income)} y2={y(p.income)} stroke="#C2410C" strokeWidth="2" strokeLinecap="round" />
                    <text x={x(i)} y={y(bills) - 5} textAnchor="middle" fontSize="10" fontWeight="700" fill="#9F3412">short</text>
                  </g>
                )}
              </g>
            );
          })}
          <g aria-hidden="true" textAnchor="middle">
            {points.map((p, i) => (
              <g key={p.key}>
                <text x={x(i)} y={height - 19} fontSize="11" fontWeight={focus === i ? 700 : 500} fill={focus === i ? '#0A1F1C' : '#526663'}>{p.tick}</text>
                <text x={x(i)} y={height - 6} fontSize="9.5" fill="#8DA19D">{p.sub}</text>
              </g>
            ))}
          </g>
        </svg>
      </div>
    </div>
  );
}

// Each time a repeat was paid or received, on its date, so the gaps between
// them show as space; the gap in days sits between bars, and the next dates
// it is expected on are hollow. A dashed line marks the average amount.
// Hover, tap or the arrow keys pick a bar.
// points: [{ key, time, amount, gap, expected, label, tick, year }]
export function RepeatChart({ points, format, average = null, color = SERIES[0], verb = 'Paid', height = 186, label }) {
  const ref = useRef(null);
  const uid = `rc${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const width = useWidth(ref);
  const n = points.length;
  const { hover, setHover, keys } = useScrub(n);
  const padL = 6; const padR = 40; const top = 12; const bottom = 34;
  const plotW = width - padL - padR; const plotH = height - top - bottom;
  const t0 = n ? points[0].time : 0;
  const t1 = n ? points[n - 1].time : 1;
  const step = n > 1 ? (t1 - t0) / (n - 1) : 15 * 86400000;
  const pad = Math.max(2 * 86400000, step * 0.5);
  const x = (t) => padL + ((t - (t0 - pad)) / Math.max(1, t1 - t0 + 2 * pad)) * plotW;
  const xs = points.map((p) => x(p.time));
  const minDx = n > 1 ? Math.min(...xs.slice(1).map((v, i) => v - xs[i])) : 40;
  const bw = Math.max(4, Math.min(20, minDx * 0.62));
  const max = niceMax(Math.max(0, ...points.map((p) => p.amount), average || 0));
  const y = (v) => top + plotH * (1 - v / max);
  const base = top + plotH;
  const focus = hover;
  const shown = focus !== null ? points[focus] : null;
  const pick = (e) => {
    const r = ref.current.getBoundingClientRect();
    const px = e.clientX - r.left;
    let best = 0;
    xs.forEach((v, i) => { if (Math.abs(v - px) < Math.abs(xs[best] - px)) best = i; });
    return best;
  };
  // Date labels where they fit, left to right, with the year when it changes.
  const ticks = [];
  let lastX = -Infinity;
  let lastYear = null;
  points.forEach((p, i) => {
    if (xs[i] - lastX < 40 && i !== focus) return;
    ticks.push({ i, year: p.year !== lastYear ? p.year : null });
    lastX = xs[i];
    lastYear = p.year;
  });
  const roundTop = (x0, yt, yb, w) => { const r = Math.min(4, (yb - yt), w / 2); return `M${x0},${yb}V${yt + r}q0-${r} ${r}-${r}h${w - 2 * r}q${r} 0 ${r} ${r}V${yb}Z`; };
  const avgY = average > 0 ? y(average) : null;

  return (
    <div>
      <div aria-live="polite" style={{ minHeight: 50, padding: '9px 14px', borderRadius: 14, background: '#F1F7F5', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 3, fontSize: 12 }}>
        {shown ? (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10 }}>
              <span style={{ color: '#37524E', fontWeight: 600 }}>{shown.expected ? 'Expected' : verb} {shown.label}</span>
              <strong className="sp-money" style={{ fontSize: 14, whiteSpace: 'nowrap' }}>{shown.expected ? '≈ ' : ''}{format(shown.amount)}</strong>
            </div>
            <span style={{ color: '#526663' }}>{shown.gap ? `${shown.gap} day${shown.gap === 1 ? '' : 's'} after the ${shown.expected && !(focus > 0 && points[focus - 1].expected) ? 'last one' : 'one before'}` : shown.expected ? 'Nothing recorded before it' : 'The first one recorded'}</span>
          </>
        ) : <span style={{ color: '#526663' }}>Hover or tap a bar to see that date</span>}
      </div>
      <div ref={ref} style={{ marginTop: 10, touchAction: 'pan-y' }}>
        <svg
          width={width}
          height={height}
          role="group"
          aria-label={`${label}. Use the left and right arrow keys to move between dates.`}
          tabIndex={0}
          onKeyDown={(e) => keys(e, null)}
          onPointerMove={(e) => n && setHover(pick(e))}
          onPointerLeave={() => setHover(null)}
          onClick={(e) => n && setHover(pick(e))}
          style={{ display: 'block', cursor: 'pointer', outline: 'none', overflow: 'visible' }}
        >
          <defs>
            <pattern id={`${uid}x`} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="5" height="5" fill={color} fillOpacity=".12" />
              <rect width="1.6" height="5" fill={color} fillOpacity=".55" />
            </pattern>
          </defs>
          <Grid width={width} padL={padL} padR={padR} top={top} plotH={plotH} max={max} />
          {points.map((p, i) => {
            if (!i || !p.gap) return null;
            const mid = (xs[i - 1] + xs[i]) / 2;
            if (xs[i] - xs[i - 1] - bw < 18) return null;
            return <text key={`g${p.key}`} aria-hidden="true" x={mid} y={base - 5} textAnchor="middle" fontSize="9.5" fontWeight="600" fill={p.expected ? '#4B3A9E' : '#6B807C'}>{p.gap}d</text>;
          })}
          {focus !== null && <rect aria-hidden="true" x={xs[focus] - bw / 2 - 5} y={top - 6} width={bw + 10} height={plotH + 12} rx="8" fill="#0A1F1C" fillOpacity=".05" />}
          <g>
            {points.map((p, i) => {
              const yt = Math.min(base - 3, y(p.amount));
              const x0 = xs[i] - bw / 2;
              const dim = focus !== null && focus !== i;
              return (
                <g key={p.key} opacity={dim ? 0.42 : 1} style={{ transition: 'opacity .25s' }}>
                  {p.expected
                    ? <path d={roundTop(x0 + 0.75, yt + 0.75, base, bw - 1.5)} fill={`url(#${uid}x)`} stroke={color} strokeWidth="1.5" strokeDasharray="3 2.5" />
                    : <path className="sp-svg-grow" d={roundTop(x0, yt, base, bw)} fill={color} style={{ animationDelay: `${Math.min(i, 16) * 25}ms` }} />}
                </g>
              );
            })}
          </g>
          {avgY !== null && (
            <g aria-hidden="true">
              <line x1={padL} x2={width - padR + 2} y1={avgY} y2={avgY} stroke="#0A1F1C" strokeOpacity=".5" strokeWidth="1.25" strokeDasharray="3 3" />
              <text x={width - 2} y={avgY - 2} textAnchor="end" fontSize="9.5" fontWeight="700" fill="#37524E">avg</text>
              <text x={width - 2} y={avgY + 9} textAnchor="end" fontSize="9.5" fill="#37524E">{compact(average)}</text>
            </g>
          )}
          <line aria-hidden="true" x1={padL} x2={width - padR} y1={base} y2={base} stroke="#C9DAD6" strokeWidth="1" />
          <g aria-hidden="true" textAnchor="middle">
            {ticks.map(({ i, year }) => (
              <g key={i}>
                <text x={xs[i]} y={height - 19} fontSize="10" fontWeight={focus === i ? 700 : 400} fill={points[i].expected ? '#4B3A9E' : focus === i ? '#0A1F1C' : '#6B807C'}>{points[i].tick}</text>
                {year && <text x={xs[i]} y={height - 6} fontSize="9" fill="#8DA19D">{year}</text>}
              </g>
            ))}
          </g>
        </svg>
      </div>
    </div>
  );
}
