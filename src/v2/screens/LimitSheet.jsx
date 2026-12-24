import React, { useEffect, useState } from 'react';
import { format } from 'date-fns';
import { useApp } from '../../hooks/useAppContext';
import { Ico, Note, Sheet } from '../ui/kit';
import { P } from '../ui/icons';
import { money, moneyShort, sameId, localDay } from '../lib/finance';

// Change a credit card's limit (usually a raise from the bank). Saves only the
// card's creditLimit and a short history of changes; every bill, EMI and entry
// stays as it is, and available credit follows the new limit straight away.

const UP = 'M12 19V5M6 11l6-6 6 6';
const DOWN = 'M12 5v14M6 13l6 6 6-6';
const today = () => format(new Date(), 'yyyy-MM-dd');
const decimal = (v) => v.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1');
const usedTone = (pct) => (pct > 75 ? '#B42318' : pct > 30 ? '#B45309' : '#067647');

// One card's limit as a bar: what's used, then what's left.
function LimitBar({ label, limit, used, scale, ready, highlight }) {
  const width = scale > 0 ? (limit / scale) * 100 : 0;
  const usedPart = limit > 0 ? Math.min(100, (used / limit) * 100) : 100;
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '38px minmax(0, 1fr)', alignItems: 'center', gap: 10 }}>
      <span style={{ fontSize: 11, fontWeight: 700, color: highlight ? '#0B5A4F' : '#7D928E', textTransform: 'uppercase', letterSpacing: '.06em' }}>{label}</span>
      <div style={{ height: 22, borderRadius: 8, background: '#EEF4F2', overflow: 'hidden' }}>
        <div style={{ width: ready ? `${width}%` : 0, height: '100%', display: 'flex', borderRadius: 8, overflow: 'hidden', transition: 'width .6s cubic-bezier(.2,.8,.2,1)' }}>
          <span style={{ width: `${usedPart}%`, background: '#D9622B' }} />
          <span style={{ flex: 1, background: highlight ? 'linear-gradient(90deg,#14B8A6,#5EEAD4)' : '#BFE9DF' }} />
        </div>
      </div>
    </div>
  );
}

export default function LimitSheet({ wallet, onClose, onSaved }) {
  const { wallets = [], updateWallet, currency } = useApp();
  const m = (v) => money(v, currency);
  const ms = (v) => moneyShort(v, currency);
  const raw = wallets.find((w) => sameId(w.id, wallet.id)) || wallet;
  const history = (Array.isArray(raw.creditLimitHistory) ? raw.creditLimitHistory : []).filter((h) => h && Number.isFinite(Number(h.to)));
  const current = Number(wallet.creditLimit) || 0;
  const used = Math.max(0, Number(wallet.creditUsed) || 0);

  const [value, setValue] = useState(current ? String(current) : '');
  const [on, setOn] = useState(today);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);
  useEffect(() => { const t = setTimeout(() => setReady(true), 80); return () => clearTimeout(t); }, []);

  const next = parseFloat(value);
  const valid = Number.isFinite(next) && next > 0;
  const changed = valid && Math.round(next * 100) !== Math.round(current * 100);
  const up = changed && next > current;
  const scale = Math.max(current, valid ? next : 0, used, 1);
  const availNow = Math.max(0, current - used);
  const availNew = valid ? Math.max(0, next - used) : availNow;
  const pctNow = current > 0 ? Math.round((used / current) * 100) : 0;
  const pctNew = valid && next > 0 ? Math.round((used / next) * 100) : pctNow;
  let steps = [1000, 5000, 10000];
  if (current >= 100000) steps = [25000, 50000, 100000];
  else if (current >= 20000) steps = [5000, 10000, 25000];

  const save = async (e) => {
    e.preventDefault();
    if (!valid) { setError('Enter the new limit.'); return; }
    if (!changed) { setError('That is the current limit.'); return; }
    if (!localDay(on)) { setError('Pick the day it changed.'); return; }
    setBusy(true);
    setError('');
    try {
      const entry = { from: current, to: next, date: on };
      await updateWallet(wallet.id, { creditLimit: next, creditLimitHistory: [...history, entry].slice(-24) });
      onSaved(`Limit ${up ? 'raised' : 'lowered'} to ${m(next)}`, `${wallet.name} · was ${m(current)}`);
    } catch (err) {
      console.error('Spentro: credit limit change failed', err);
      setError("Couldn't save the new limit. Check your connection and try again.");
      setBusy(false);
    }
  };

  return (
    <Sheet title="Credit limit" sub={wallet.name} onClose={onClose}>
      <form onSubmit={save} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div role="img" aria-label={`Now ${m(current)}, ${m(availNow)} available, ${pctNow} percent used.${changed ? ` New ${m(next)}, ${m(availNew)} available, ${pctNew} percent used.` : ''}`} style={{ padding: 16, borderRadius: 24, background: '#F6FAF9', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <LimitBar label="Now" limit={current} used={used} scale={scale} ready={ready} highlight={!changed} />
          {changed && <LimitBar label="New" limit={next} used={used} scale={scale} ready={ready} highlight />}
          <div aria-hidden="true" style={{ display: 'flex', gap: 14, fontSize: 11, color: '#526663', paddingLeft: 48 }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}><span style={{ width: 8, height: 8, borderRadius: 3, background: '#D9622B' }} />used {ms(used)}</span>
            <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}><span style={{ width: 8, height: 8, borderRadius: 3, background: '#14B8A6' }} />available</span>
          </div>
        </div>

        <div aria-hidden="true" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
          <div style={{ padding: '12px 14px', borderRadius: 20, background: '#FFFFFF', border: '1px solid #EDF3F1' }}>
            <div className="sp-k">Available</div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, flexWrap: 'wrap' }}>
              {changed && <span className="sp-money" style={{ fontSize: 13, color: '#7D928E', textDecoration: 'line-through' }}>{ms(availNow)}</span>}
              <strong key={availNew} className="sp-money sp-pop" style={{ fontSize: 20, color: '#0B7A5C' }}>{ms(availNew)}</strong>
            </div>
          </div>
          <div style={{ padding: '12px 14px', borderRadius: 20, background: '#FFFFFF', border: '1px solid #EDF3F1' }}>
            <div className="sp-k">Used</div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, flexWrap: 'wrap' }}>
              {changed && <span style={{ fontSize: 13, color: '#7D928E', textDecoration: 'line-through' }}>{pctNow}%</span>}
              <strong key={pctNew} className="sp-pop" style={{ fontSize: 20, color: usedTone(pctNew) }}>{pctNew}%</strong>
            </div>
          </div>
        </div>

        <label className="sp-field">New limit
          <input className="sp-input" type="text" inputMode="decimal" value={value} onChange={(e) => { setValue(decimal(e.target.value)); setError(''); }} aria-describedby="limit-was" style={{ fontSize: 20, fontWeight: 600 }} />
        </label>
        <div role="group" aria-label="Raise by" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: -6 }}>
          {steps.map((s) => (
            <button key={s} type="button" className="sp-chip" onClick={() => { setValue(String(current + s)); setError(''); }} aria-pressed={valid && next === current + s} style={{ height: 38 }}>
              <Ico d={UP} size={12} stroke={2.6} />{ms(s)}
            </button>
          ))}
          {changed && <button type="button" className="sp-chip" onClick={() => setValue(String(current))} style={{ height: 38 }}>Reset</button>}
        </div>
        <span id="limit-was" className="sp-help" style={{ marginTop: -8 }}>Now {m(current)}</span>

        <label className="sp-field">Changed on<input className="sp-input" type="date" value={on} max={today()} onChange={(e) => e.target.value && setOn(e.target.value)} /></label>

        {valid && changed && next < used && <Note tone="warn">That's below the {m(used)} already used, so nothing is available until you pay it down.</Note>}
        {error && <Note tone="error">{error}</Note>}

        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="sp-btn sp-btn-ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="sp-btn sp-btn-dark" disabled={busy || !changed} style={{ flex: 1 }}>
            {busy ? 'Saving…' : changed ? <><Ico d={up ? UP : DOWN} size={16} stroke={2.6} />{up ? 'Raise' : 'Lower'} to {ms(next)}</> : 'Save limit'}
          </button>
        </div>

        {history.length > 0 && (
          <section aria-label="Limit changes" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <h3 style={{ margin: '4px 2px 0', fontSize: 13, fontWeight: 600, color: '#526663' }}>Earlier changes</h3>
            {history.slice(-5).reverse().map((h, i) => {
              const rise = Number(h.to) >= Number(h.from);
              const d = localDay(h.date);
              return (
                <div key={`${h.date}-${i}`} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px', borderRadius: 16, background: '#F6FAF9', fontSize: 13 }}>
                  <span className="sp-ic" style={{ width: 28, height: 28, background: rise ? '#DDF3EC' : '#FDE4DD', color: rise ? '#067647' : '#B42318' }}><Ico d={rise ? UP : DOWN} size={13} stroke={2.6} /></span>
                  <span style={{ flex: 1, minWidth: 0 }}>{d ? format(d, 'd MMM yyyy') : ''}</span>
                  <span className="sp-money" style={{ color: '#7D928E' }}>{ms(h.from)}</span>
                  <Ico d={P.arrow} size={12} stroke={2.4} color="#7D928E" />
                  <strong className="sp-money">{ms(h.to)}</strong>
                </div>
              );
            })}
          </section>
        )}
      </form>
    </Sheet>
  );
}
