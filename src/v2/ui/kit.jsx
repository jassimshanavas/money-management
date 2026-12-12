import React, { useEffect, useRef, useState } from 'react';
import { back } from '../router';
import { P } from './icons';

export function Ico({ d, size = 20, stroke = 2, color = 'currentColor', style, className }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" style={style} className={className}>
      <path d={d} />
    </svg>
  );
}

export const WAVE = '/spentro-wave.svg';

// Goes back to the previous Spentro screen, or to `to` when the page was opened directly.
export function BackLink({ to = '/menu', label = 'Back' }) {
  return (
    <a
      href={to}
      className="sp-round"
      aria-label={label}
      onClick={(e) => {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        back(to);
      }}
    >
      <Ico d={P.back} size={18} stroke={2.4} />
    </a>
  );
}

export function Mark({ size = 34, light = false }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 34 34">
      <rect x="7" y="7" width="20" height="20" rx="6" transform="rotate(45 17 17)" fill={light ? '#FFFFFF' : '#0B3F38'} />
      <rect x="13" y="13" width="8" height="8" rx="2" transform="rotate(45 17 17)" fill={light ? '#0F766E' : '#8CF3DA'} />
    </svg>
  );
}

// Pill switch with a sliding thumb. options: [{ id, label }]
export function Seg({ options, value, onChange, label, style }) {
  const index = Math.max(0, options.findIndex((o) => o.id === value));
  return (
    <div className="sp-seg" role="group" aria-label={label} style={style}>
      <span className="sp-thumb" aria-hidden="true" style={{ width: `calc((100% - 8px) / ${options.length})`, transform: `translateX(${index * 100}%)` }} />
      {options.map((o) => (
        <button key={o.id} type="button" aria-pressed={o.id === value} onClick={() => onChange(o.id)}>{o.label}</button>
      ))}
    </div>
  );
}

// Digits roll from 0 to the value, and roll again whenever the value changes.
export function Odometer({ value, size = 52, centsSize = 36, centsColor = '#6F8581' }) {
  const [ready, setReady] = useState(false);
  useEffect(() => { const t = setTimeout(() => setReady(true), 160); return () => clearTimeout(t); }, []);
  const [whole, cents = '00'] = Math.abs(value).toFixed(2).split('.');
  const grouped = Number(whole).toLocaleString('en-US');
  let n = 0;
  const reel = (ch, key) => {
    const i = n++;
    return (
      <span className="sp-odo-col" key={key}>
        <span className="sp-odo-reel" style={{ transform: `translateY(-${ready ? Number(ch) : 0}em)`, transitionDelay: `${i * 45}ms` }}>
          {'0123456789'.split('').map((d) => <span key={d}>{d}</span>)}
        </span>
      </span>
    );
  };
  return (
    <span aria-hidden="true" style={{ display: 'inline-flex', alignItems: 'flex-end' }}>
      <span className="sp-odo" style={{ fontSize: size, lineHeight: 1 }}>
        {grouped.split('').map((ch, k) => (/\d/.test(ch) ? reel(ch, 'w' + k) : <span key={'s' + k}>{ch}</span>))}
      </span>
      <span className="sp-odo" style={{ fontSize: centsSize, lineHeight: 1, color: centsColor, marginBottom: 2 }}>
        <span>.</span>
        {cents.split('').map((ch, k) => reel(ch, 'c' + k))}
      </span>
    </span>
  );
}

// Swipe the knob to the end, or tap it, to confirm.
export function SwipeConfirm({ label, disabled, onConfirm, disabledLabel }) {
  const [drag, setDrag] = useState(0);
  const [dragging, setDragging] = useState(false);
  const g = useRef({});
  const knobRef = useRef(null);
  const max = () => (knobRef.current ? knobRef.current.parentElement.clientWidth - knobRef.current.offsetWidth - 12 : 0);
  const finish = () => { setDragging(false); setDrag(max()); onConfirm(); setTimeout(() => setDrag(0), 700); };
  const text = disabled ? disabledLabel || label : label;
  return (
    <div style={{ position: 'relative', flex: 'none', height: 64, borderRadius: 999, background: disabled ? '#EEF4F2' : 'linear-gradient(180deg,#0F5C51,#072F29)', boxShadow: disabled ? 'inset 0 0 0 1px #DCE8E5' : 'inset 0 1px 0 rgba(255,255,255,.2), 0 22px 30px -20px rgba(5,46,41,.75)', transition: 'background .3s ease' }}>
      <span style={{ position: 'absolute', left: 6, top: 6, bottom: 6, width: drag ? drag + 52 : 0, borderRadius: 999, background: 'rgba(94,234,212,.3)' }} />
      <span style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 15, fontWeight: 600, color: disabled ? '#7D928E' : '#FFFFFF', pointerEvents: 'none' }}>{text}</span>
      {!disabled && (
        <span className="sp-nudge" aria-hidden="true" style={{ position: 'absolute', right: 22, top: 23, color: '#8CF3DA', pointerEvents: 'none' }}>
          <svg width="30" height="18" viewBox="0 0 30 18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path opacity=".35" d="M3 3l6 6-6 6" /><path opacity=".65" d="M12 3l6 6-6 6" /><path d="M21 3l6 6-6 6" /></svg>
        </span>
      )}
      <button
        ref={knobRef}
        type="button"
        aria-label={text}
        disabled={disabled}
        onPointerDown={(e) => { if (disabled) return; g.current = { x0: e.clientX, moved: 0, max: max() }; e.currentTarget.setPointerCapture(e.pointerId); setDragging(true); }}
        onPointerMove={(e) => { if (!dragging) return; const x = Math.max(0, Math.min(g.current.max, e.clientX - g.current.x0)); g.current.moved = Math.max(g.current.moved, x); setDrag(x); }}
        onPointerUp={() => { if (!dragging) return; if (drag > g.current.max * 0.78) finish(); else { setDragging(false); setDrag(0); } }}
        onPointerCancel={() => { setDragging(false); setDrag(0); }}
        onClick={() => { if (disabled) return; if (g.current.moved > 6) { g.current.moved = 0; return; } finish(); }}
        style={{ position: 'absolute', left: 6, top: 6, width: 52, height: 52, borderRadius: 999, background: disabled ? '#DCE8E5' : '#FFFFFF', color: disabled ? '#8AA09B' : '#0B3F38', display: 'flex', alignItems: 'center', justifyContent: 'center', touchAction: 'none', transform: `translateX(${drag}px)`, transition: dragging ? 'none' : 'transform .45s cubic-bezier(.34,1.45,.5,1)', boxShadow: '0 6px 12px -6px rgba(0,0,0,.45)' }}
      >
        <Ico d={P.arrow} size={22} stroke={2.6} />
      </button>
    </div>
  );
}

// Big round check with ripple rings, for success states.
export function SuccessMark({ tone = 'teal', size = 100 }) {
  const bg = tone === 'violet' ? 'radial-gradient(120% 120% at 100% 0%,#A78BFA 0%,#5B21B6 55%,#2E1065 100%)' : 'radial-gradient(120% 120% at 100% 0%,#2FC9AE 0%,#0B5D52 45%,#052A25 100%)';
  return (
    <span style={{ position: 'relative', width: size, height: size, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <span className="sp-burst" aria-hidden="true" style={{ position: 'absolute', inset: 0, borderRadius: 999, border: '2px solid #14B8A6' }} />
      <span className="sp-burst late" aria-hidden="true" style={{ position: 'absolute', inset: 0, borderRadius: 999, border: '2px solid #5EEAD4' }} />
      <span className="sp-pop" style={{ width: size, height: size, borderRadius: 999, background: bg, color: '#8CF3DA', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 22px 34px -16px rgba(5,46,41,.8)' }}>
        <svg aria-hidden="true" width={size * 0.44} height={size * 0.44} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path className="sp-draw" pathLength="1" d={P.check} /></svg>
      </span>
    </span>
  );
}

// A small dark notice that slides up above the navigation, with an optional action.
export function Toast({ title, detail, action, onAction }) {
  return (
    <div style={{ position: 'fixed', left: 0, right: 0, bottom: 'calc(112px + env(safe-area-inset-bottom, 0px))', zIndex: 60, display: 'flex', justifyContent: 'center', padding: '0 16px', pointerEvents: 'none' }}>
      <div className="sp-toast" role="status" style={{ position: 'relative', overflow: 'hidden', width: '100%', maxWidth: 448, padding: '6px 6px 6px 18px', borderRadius: 22, background: '#0A1F1C', color: '#FFFFFF', display: 'flex', alignItems: 'center', gap: 12, boxShadow: '0 24px 40px -20px rgba(0,0,0,.7)', pointerEvents: 'auto' }}>
        <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1, padding: '8px 0' }}>
          <strong style={{ fontSize: 14, fontWeight: 600 }}>{title}</strong>
          {detail && <span style={{ fontSize: 12, color: '#9FC9BF', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{detail}</span>}
        </span>
        {action && <button type="button" onClick={onAction} style={{ height: 48, padding: '0 20px', borderRadius: 16, background: 'rgba(140,243,218,.14)', color: '#8CF3DA', fontSize: 14, fontWeight: 700 }}>{action}</button>}
        <span className="sp-drain" aria-hidden="true" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 3, background: '#14B8A6' }} />
      </div>
    </div>
  );
}

function useEscape(onClose) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
}

function useScrollLock() {
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, []);
}

// A bottom sheet over a dimmed page. Centred with auto margins because the
// slide-up animation owns transform.
export function Sheet({ title, sub, label, onClose, children, gap = 14 }) {
  useEscape(onClose);
  useScrollLock();
  return (
    <>
      <button type="button" className="sp-fade" aria-label="Close" onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 64, background: 'rgba(4,31,27,.42)', cursor: 'default' }} />
      <div className="sp-sheet" role="dialog" aria-modal="true" aria-label={label || title} style={{ position: 'fixed', left: 0, right: 0, bottom: 'calc(8px + env(safe-area-inset-bottom, 0px))', zIndex: 65, width: 'calc(100% - 16px)', maxWidth: 464, maxHeight: '88vh', overflowY: 'auto', overscrollBehavior: 'contain', margin: '0 auto', padding: 22, borderRadius: 34, background: '#FFFFFF', boxShadow: '0 -20px 40px -20px rgba(5,46,41,.5)', display: 'flex', flexDirection: 'column', gap }}>
        {title && (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
            <div style={{ minWidth: 0 }}>
              <h2 style={{ margin: 0, fontFamily: 'var(--sp-display)', fontSize: 22, fontWeight: 600, letterSpacing: '-0.02em' }}>{title}</h2>
              {sub && <div style={{ marginTop: 2, fontSize: 12, color: '#526663' }}>{sub}</div>}
            </div>
            <button type="button" onClick={onClose} aria-label="Close" style={{ flex: 'none', width: 44, height: 44, borderRadius: 999, background: '#EEF5F3', color: '#0A1F1C', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Ico d={P.close} size={16} stroke={2.4} />
            </button>
          </div>
        )}
        {children}
      </div>
    </>
  );
}

// A full-screen page that slides over the current screen, with the deep teal
// header used by the Add screen.
export function FullSheet({ title, sub, onClose, children, label }) {
  useEscape(onClose);
  useScrollLock();
  return (
    <div className="sp-add sp-fade" role="dialog" aria-modal="true" aria-label={label || title} style={{ position: 'fixed', inset: 0, zIndex: 66, overflowY: 'auto', overscrollBehavior: 'contain' }}>
      <div className="sp-add-col">
        <header style={{ padding: '16px 16px 14px', display: 'flex', alignItems: 'center', gap: 12, color: '#FFFFFF' }}>
          <button type="button" onClick={onClose} aria-label="Close" style={{ flex: 'none', width: 52, height: 52, borderRadius: 999, background: 'rgba(255,255,255,.12)', border: '1px solid rgba(255,255,255,.2)', color: '#FFFFFF', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Ico d={P.close} size={18} stroke={2.4} />
          </button>
          <div style={{ minWidth: 0 }}>
            <h1 style={{ margin: 0, fontFamily: 'var(--sp-display)', fontSize: 22, fontWeight: 600, letterSpacing: '-0.02em' }}>{title}</h1>
            {sub && <div style={{ fontSize: 12, color: '#BDEBE0', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{sub}</div>}
          </div>
        </header>
        <main className="sp-sheet" style={{ position: 'relative', flex: 1, borderRadius: '36px 36px 0 0', background: '#F7FAF9', padding: '10px 16px calc(24px + env(safe-area-inset-bottom, 0px))', display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="sp-grab" />
          {children}
        </main>
      </div>
    </div>
  );
}

// Small inline notice: tone is 'info', 'warn' or 'error'.
export function Note({ tone = 'info', children, style }) {
  const look = { info: ['#E7F5F1', '#0B5A4F'], warn: ['#FDF3DC', '#6B3E00'], error: ['#FDEDE7', '#9F3412'] }[tone];
  return <div role={tone === 'error' ? 'alert' : undefined} className="sp-pop" style={{ padding: '12px 14px', borderRadius: 16, background: look[0], color: look[1], fontSize: 12.5, lineHeight: 1.5, fontWeight: 500, ...style }}>{children}</div>;
}

export function useLocalFlag(key, initial) {
  const [value, setValue] = useState(() => {
    try { const v = localStorage.getItem(key); return v === null ? initial : v === 'true'; } catch { return initial; }
  });
  const set = (v) => { setValue(v); try { localStorage.setItem(key, String(v)); } catch { /* storage may be blocked */ } };
  return [value, set];
}
