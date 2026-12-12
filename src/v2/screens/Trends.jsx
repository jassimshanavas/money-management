import React, { useEffect, useMemo, useState } from 'react';
import { format, differenceInDays, parseISO, startOfDay, endOfDay } from 'date-fns';
import { useApp } from '../../hooks/useAppContext';
import { Link } from '../router';
import { Ico, Seg, WAVE } from '../ui/kit';
import { P } from '../ui/icons';
import { catLook } from '../lib/look';
import { money, moneyShort, localDay } from '../lib/finance';
import { usedCategories, scopedTransactions, presetRange, splitPeriods, intervalFor, series, compareSeries, forecast, inBucket } from '../lib/trends';
import { TrendChart, CompareChart, ForecastChart, SERIES } from '../ui/charts';

// Category trends: how one category moves over time, a next-month forecast,
// and a side-by-side comparison of up to five categories. Read-only; the
// wallet filter is shared with History, as in the classic screen.

const PRESETS = [['7days', '7D'], ['30days', '1M'], ['3months', '3M'], ['6months', '6M'], ['1year', '1Y'], ['all', 'All']];
const PER = { day: 'day', week: 'week', month: 'month' };
const inputDay = (d) => (d ? format(d, 'yyyy-MM-dd') : '');

export default function Trends() {
  const { transactions = [], currency, categories = [], wallets = [], filterWallet = 'All', setFilterWallet } = useApp();
  const [type, setType] = useState('expense');
  const [catName, setCatName] = useState(null);
  const [preset, setPreset] = useState('30days');
  const [range, setRange] = useState(() => presetRange('30days', []));
  const [kind, setKind] = useState('area');
  const [comparing, setComparing] = useState(false);
  const [picked, setPicked] = useState([]);
  const [point, setPoint] = useState(null);
  const [custom, setCustom] = useState(false);
  const [limit, setLimit] = useState(40);
  const m = (v) => money(v, currency);
  const ms = (v) => moneyShort(v, currency);

  const walletTx = useMemo(() => (filterWallet === 'All' ? transactions : transactions.filter((t) => String(t.walletId) === String(filterWallet))), [transactions, filterWallet]);
  const available = useMemo(() => usedCategories(walletTx, type, categories), [walletTx, type, categories]);
  const cat = available.find((c) => c.name === catName) || available[0] || null;
  const scoped = useMemo(() => (cat ? scopedTransactions(walletTx, cat.name, type) : []), [walletTx, cat, type]);
  const { current, previous } = useMemo(() => splitPeriods(scoped, range), [scoped, range]);
  const interval = intervalFor(range, kind);
  const points = useMemo(() => (cat ? series(range, current, interval) : []), [cat, range, current, interval]);
  const pred = useMemo(() => forecast(scoped, cat?.name, currency), [scoped, cat, currency]);
  useEffect(() => { setPoint(null); setLimit(40); }, [cat?.name, type, range, kind, filterWallet]);

  const shown = point !== null && points[point] ? current.filter((t) => inBucket(parseISO(t.date), points[point].date, interval)) : current;
  const totalCurrent = current.reduce((s, t) => s + t.amount, 0);
  const totalPrevious = previous.reduce((s, t) => s + t.amount, 0);
  const average = totalCurrent / (points.length || 1);
  const trendPct = totalPrevious > 0 ? ((totalCurrent - totalPrevious) / totalPrevious) * 100 : totalCurrent > 0 ? 100 : 0;
  const good = type === 'expense' ? trendPct <= 0 : trendPct >= 0;
  const days = differenceInDays(range.to, range.from);

  const compareCats = picked.filter((p) => available.some((c) => c.name === p.name));
  const cmp = useMemo(() => (comparing && compareCats.length ? compareSeries(range, walletTx, compareCats, type) : { points: [] }), [comparing, compareCats, range, walletTx, type]);
  const cmpTotals = Object.fromEntries(compareCats.map((c) => [c.name, cmp.points.reduce((s, p) => s + (p.values[c.name] || 0), 0)]));

  const choosePreset = (id) => { setPreset(id); setCustom(false); setRange(presetRange(id, walletTx)); };
  const setDay = (field, value) => {
    const d = localDay(value);
    if (!d) return;
    const next = { ...range, [field]: field === 'from' ? startOfDay(d) : endOfDay(d) };
    if (next.from > next.to) return;
    setPreset('custom');
    setRange(next);
  };
  const togglePick = (c) => setPicked((prev) => {
    if (prev.some((p) => p.name === c.name)) return prev.filter((p) => p.name !== c.name);
    if (prev.length >= 5) return prev;
    const used = new Set(prev.map((p) => p.color));
    return [...prev, { name: c.name, color: SERIES.find((s) => !used.has(s)) }];
  });

  const word = type === 'expense' ? 'spending' : 'income';
  let subline = 'See how each category moves';
  if (comparing) subline = compareCats.length ? `Comparing ${compareCats.length} ${compareCats.length === 1 ? 'category' : 'categories'}` : 'Pick categories to compare';
  else if (cat && (totalCurrent > 0 || totalPrevious > 0)) subline = trendPct === 0 ? `${cat.name} is flat vs the previous ${days} days` : `${cat.name} is ${trendPct > 0 ? 'up' : 'down'} ${Math.abs(trendPct).toFixed(1)}% vs the previous ${days} days`;
  else if (!available.length) subline = `No ${word} to chart yet`;

  const rangeText = preset === 'custom' ? `${format(range.from, 'd MMM yyyy')} – ${format(range.to, 'd MMM yyyy')}` : `${format(range.from, 'd MMM yyyy')} – today`;

  const rangeBar = (
    <>
      <div role="group" aria-label="Time range" style={{ display: 'flex', marginTop: 10, padding: 4, borderRadius: 999, background: '#EEF5F3' }}>
        {PRESETS.map(([id, text]) => (
          <button key={id} type="button" onClick={() => choosePreset(id)} aria-pressed={preset === id} style={{ flex: 1, minWidth: 0, height: 44, borderRadius: 999, background: preset === id ? '#0B3F38' : 'transparent', color: preset === id ? '#FFFFFF' : '#37524E', fontSize: 12, fontWeight: 600 }}>{text}</button>
        ))}
        <button type="button" onClick={() => setCustom(!custom)} aria-expanded={custom} aria-label="Custom range" style={{ flex: 'none', width: 44, height: 44, borderRadius: 999, background: preset === 'custom' ? '#0B3F38' : custom ? '#FFFFFF' : 'transparent', color: preset === 'custom' ? '#FFFFFF' : '#37524E', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Ico d={P.calendar} size={17} stroke={2.2} /></button>
      </div>
      {custom && (
        <div className="sp-rise" style={{ marginTop: 10, display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
          <label className="sp-field" style={{ fontSize: 11, color: '#526663' }}>From<input className="sp-input" type="date" value={inputDay(range.from)} max={inputDay(range.to)} onChange={(e) => setDay('from', e.target.value)} style={{ height: 46, fontSize: 14 }} /></label>
          <label className="sp-field" style={{ fontSize: 11, color: '#526663' }}>To<input className="sp-input" type="date" value={inputDay(range.to)} min={inputDay(range.from)} onChange={(e) => setDay('to', e.target.value)} style={{ height: 46, fontSize: 14 }} /></label>
        </div>
      )}
      <div style={{ marginTop: 8, textAlign: 'center', fontSize: 11, color: '#6B807C' }}>{rangeText}</div>
    </>
  );

  return (
    <>
      <header className="sp-rise" style={{ padding: '30px 24px 0', fontFamily: 'var(--sp-display)', letterSpacing: '-0.025em' }}>
        <h1 style={{ margin: 0, fontSize: 34, fontWeight: 600 }}>Trends</h1>
        <p style={{ margin: 0, fontSize: 20, color: '#6B807C' }}>{subline}</p>
      </header>

      <div className="sp-rise sp-d1" style={{ display: 'flex', gap: 8, padding: '20px 16px 0' }}>
        <Seg label="Expenses or income" value={type} onChange={(t) => { setType(t); setCatName(null); setPicked([]); }} options={[{ id: 'expense', label: 'Expenses' }, { id: 'income', label: 'Income' }]} style={{ flex: 1 }} />
        <button type="button" onClick={() => { setComparing(!comparing); setPicked([]); setPoint(null); }} aria-pressed={comparing} style={{ flex: 'none', height: 54, padding: '0 18px', borderRadius: 999, border: `1px solid ${comparing ? '#0B3F38' : '#DCE8E5'}`, background: comparing ? '#0B3F38' : '#FFFFFF', color: comparing ? '#FFFFFF' : '#0A1F1C', fontSize: 13, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
          <Ico d={P.bars} size={16} stroke={2.2} />Compare
        </button>
      </div>

      <label className="sp-rise sp-d1" style={{ margin: '10px 16px 0', height: 50, padding: '0 18px', borderRadius: 999, background: '#FFFFFF', border: '1px solid #DCE8E5', display: 'flex', alignItems: 'center', gap: 10, fontSize: 12, color: '#526663' }}>
        <Ico d={P.wallet} size={17} stroke={2} color="#526663" />Wallet
        <select value={String(filterWallet)} onChange={(e) => setFilterWallet(e.target.value)} style={{ flex: 1, minWidth: 0, height: 46, border: 0, background: 'transparent', color: '#0A1F1C', fontSize: 14, fontWeight: 600, outline: 'none' }}>
          <option value="All">All wallets</option>
          {wallets.map((w) => <option key={w.id} value={String(w.id)}>{w.name}</option>)}
        </select>
      </label>

      {available.length > 0 && (
        <>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '16px 24px 0', fontSize: 12, fontWeight: 600, color: '#526663' }}>
            <span>{comparing ? `Pick up to 5 · ${compareCats.length} picked` : `${type === 'expense' ? 'Expense' : 'Income'} category`}</span>
            {comparing && compareCats.length > 0 && <button type="button" onClick={() => setPicked([])} style={{ minHeight: 32, color: '#A33412', fontWeight: 600 }}>Clear</button>}
          </div>
          <div role="group" aria-label="Categories" className="sp-hscroll" style={{ gap: 8, padding: '8px 16px 4px' }}>
            {available.map((c) => {
              const look = catLook(c.name, categories);
              const pickedAt = compareCats.findIndex((p) => p.name === c.name);
              const on = comparing ? pickedAt >= 0 : cat && cat.name === c.name;
              const full = comparing && pickedAt < 0 && compareCats.length >= 5;
              const ring = comparing && pickedAt >= 0 ? compareCats[pickedAt].color : '#0B3F38';
              return (
                <button key={c.name} type="button" disabled={full} aria-pressed={!!on} onClick={() => (comparing ? togglePick(c) : setCatName(c.name))} style={{ position: 'relative', flex: 'none', height: 48, padding: '0 16px 0 6px', borderRadius: 999, border: `1.5px solid ${on ? ring : '#E3EEEB'}`, background: on && !comparing ? '#0B3F38' : '#FFFFFF', color: on && !comparing ? '#FFFFFF' : '#0A1F1C', opacity: full ? 0.45 : 1, display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap' }}>
                  <span style={{ width: 36, height: 36, borderRadius: 999, background: on && !comparing ? 'rgba(255,255,255,.14)' : look.tint, color: on && !comparing ? '#8CF3DA' : look.ink, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 17, lineHeight: 1 }}>{look.emoji || <Ico d={look.d} size={17} />}</span>
                  {c.name}
                  {comparing && pickedAt >= 0 && <span className="sp-pop" style={{ width: 20, height: 20, borderRadius: 999, background: compareCats[pickedAt].color, color: '#FFFFFF', fontSize: 11, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{pickedAt + 1}</span>}
                </button>
              );
            })}
          </div>
        </>
      )}

      {available.length === 0 && (
        <div className="sp-card sp-empty sp-rise sp-d2">
          <span className="sp-ic" style={{ width: 64, height: 64, background: '#EEF5F3', color: '#0F766E' }}><Ico d={P.trend} size={26} /></span>
          <strong style={{ fontSize: 16, fontWeight: 600 }}>No {word} {filterWallet === 'All' ? 'yet' : 'in this wallet'}</strong>
          <span style={{ fontSize: 13, color: '#526663' }}>{filterWallet === 'All' ? `Add some ${type === 'expense' ? 'expenses' : 'income'} and their trends appear here.` : 'Choose All wallets above, or pick another wallet.'}</span>
          <Link to={`/add?type=${type}`} className="sp-btn sp-btn-dark" style={{ marginTop: 6 }}>Add {type === 'expense' ? 'an expense' : 'income'}</Link>
        </div>
      )}

      {available.length > 0 && comparing && (
        <section className="sp-rise sp-d2" style={card}>
          {compareCats.length < 2 ? (
            <div className="sp-empty" style={{ padding: '26px 16px' }}>
              <span className="sp-ic" style={{ width: 64, height: 64, background: '#EEE7FC', color: '#5B21B6' }}><Ico d={P.bars} size={26} /></span>
              <strong style={{ fontSize: 16, fontWeight: 600 }}>Pick at least two categories</strong>
              <span style={{ fontSize: 13, color: '#526663' }}>Tap them in the row above to see them side by side.</span>
            </div>
          ) : (
            <>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 14px', padding: '0 4px 12px', fontSize: 12 }}>
                {compareCats.map((c) => <span key={c.name} style={{ display: 'flex', alignItems: 'center', gap: 6 }}><span style={{ width: 10, height: 10, borderRadius: 3, background: c.color }} />{c.name}<strong>{ms(cmpTotals[c.name] || 0)}</strong></span>)}
              </div>
              <CompareChart points={cmp.points} cats={compareCats} format={m} label={`${compareCats.map((c) => c.name).join(', ')} over ${rangeText}`} />
            </>
          )}
          {rangeBar}
        </section>
      )}

      {available.length > 0 && !comparing && cat && (
        <>
          <section className="sp-rise sp-d2" style={card}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, padding: '0 4px 12px' }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 12, color: '#526663' }}>{cat.name} · period total</div>
                <div className="sp-money" style={{ fontSize: 40, letterSpacing: '-0.04em', whiteSpace: 'nowrap' }}>{ms(totalCurrent)}</div>
              </div>
              <span className="sp-badge" style={{ marginTop: 6, background: totalCurrent === 0 && totalPrevious === 0 ? '#F1F7F5' : good ? '#DDF3EC' : '#FDE4DD', color: totalCurrent === 0 && totalPrevious === 0 ? '#526663' : good ? '#075E46' : '#9F3412', padding: '6px 11px' }}>
                {trendPct === 0 ? 'No change' : `${trendPct > 0 ? '▲' : '▼'} ${Math.abs(trendPct).toFixed(1)}%`}
              </span>
            </div>
            <TrendChart
              points={points}
              kind={kind}
              selected={point}
              onSelect={(i) => setPoint(point === i ? null : i)}
              format={m}
              label={`${cat.name} ${word} by ${interval} for ${rangeText}`}
              animKey={`${cat.name}-${type}-${kind}-${range.from.getTime()}-${range.to.getTime()}-${filterWallet}`}
            />
            <div style={{ marginTop: 10 }}>
              <Seg label="Chart type" value={kind} onChange={setKind} options={[{ id: 'area', label: 'Trend' }, { id: 'bar', label: 'Monthly' }]} style={{ background: '#F7FAF9' }} />
            </div>
            {rangeBar}
          </section>

          <div className="sp-stagger" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8, padding: '14px 16px 0' }}>
            <Tile k="Period total" v={ms(totalCurrent)} />
            <Tile k="Average" v={ms(average)} unit={`/ ${PER[interval]}`} />
            <Tile k="Entries" v={String(current.length)} />
            <Tile k={`Previous ${days} days`} v={ms(totalPrevious)} muted />
          </div>

          {pred && (
            <section className="sp-rise sp-d3" style={{ margin: '14px 8px 0', position: 'relative', overflow: 'hidden', borderRadius: 36, background: 'radial-gradient(120% 70% at 100% 0%,#4FE0C6 0%,#0F7F70 28%,#08433B 60%,#041F1B 100%)', padding: '22px 8px 8px' }}>
              <img className="sp-wave" src={WAVE} alt="" style={{ height: 210, bottom: 'auto', opacity: 0.55 }} />
              <div style={{ position: 'relative', padding: '0 14px 16px', color: '#FFFFFF' }}>
                <h2 style={{ margin: 0, fontFamily: 'var(--sp-display)', fontSize: 19, fontWeight: 600 }}>{pred.nextLabel} forecast</h2>
                <div style={{ fontFamily: 'var(--sp-display)', fontSize: 44, fontWeight: 600, letterSpacing: '-0.04em' }}>{ms(pred.predictedAmount)}</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, fontSize: 12, color: '#C6EEE4' }}>
                  <span>Predicted {cat.name} {word}</span>
                  <span className="sp-badge" style={{ background: 'rgba(255,255,255,.14)', color: '#FFFFFF' }}>{pred.direction === 'steady' ? 'Holding pace' : `${pred.direction === 'up' ? '▲' : '▼'} ${Math.abs(pred.deltaPercent).toFixed(1)}% vs this month`}</span>
                </div>
                <p style={{ margin: '10px 0 0', fontSize: 13, lineHeight: 1.5, color: '#E1F7F1' }}>{pred.insight}</p>
              </div>
              <div style={{ position: 'relative', borderRadius: 30, background: '#FFFFFF', padding: '14px 12px 12px', color: '#0A1F1C' }}>
                <ForecastChart data={pred.chart} format={m} label={`${cat.name} ${word} for the last six months and the ${pred.nextLabel} forecast of ${m(pred.predictedAmount)}, likely between ${m(pred.lowerBound)} and ${m(pred.upperBound)}`} />
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '6px 10px', padding: '10px 6px', fontSize: 11, color: '#526663' }}>
                  <Key kind="solid">Actual {word}</Key>
                  <Key kind="hollow">This month's pace</Key>
                  <Key kind="dots">Forecast curve</Key>
                  <Key kind="band">Likely range</Key>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 6 }}>
                  <Stat k={`${pred.currentLabel} projection`} v={ms(pred.projectedCurrentMonth)} note={pred.currentMonthGap > 0 ? `About ${ms(pred.currentMonthGap)} more by month end` : 'Month looks nearly complete'} />
                  <Stat k="Model confidence" v={`${pred.confidenceScore}%`} note={`${pred.confidenceScore >= 75 ? 'High' : pred.confidenceScore >= 55 ? 'Moderate' : 'Low'} signal quality`} bar={pred.confidenceScore} />
                  <Stat k="Trend" v={pred.trendLabel} note={`${pred.sliceLabel} slope`} />
                  <Stat k="Volatility" v={`${pred.cv}%`} note={pred.cv < 25 ? 'Very consistent' : pred.cv < 50 ? 'Somewhat variable' : 'Highly variable'} />
                </div>
                <p style={{ margin: '10px 6px 2px', fontSize: 11, lineHeight: 1.5, color: '#526663' }}>Likely between {m(pred.lowerBound)} and {m(pred.upperBound)}. Based on the last six months of {cat.name}, weighting recent months more.</p>
              </div>
            </section>
          )}

          <section className="sp-base sp-rise sp-d4" style={{ marginTop: 18 }}>
            <div className="sp-grab" />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, padding: '10px 8px 4px' }}>
              <h2 className="sp-h2" style={{ fontSize: 18 }}>Entries</h2>
              <span className="sp-badge" style={{ background: '#E2F5F0', color: '#0B4F46', padding: '6px 12px' }}>{shown.length} {shown.length === 1 ? 'entry' : 'entries'}</span>
            </div>
            {point !== null && points[point] && (
              <button type="button" className="sp-pop" onClick={() => setPoint(null)} style={{ alignSelf: 'flex-start', margin: '6px 8px', height: 40, padding: '0 8px 0 14px', borderRadius: 999, background: '#0B3F38', color: '#FFFFFF', fontSize: 12, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 8 }}>
                {points[point].label}<span style={{ width: 26, height: 26, borderRadius: 999, background: 'rgba(255,255,255,.16)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Ico d={P.close} size={12} stroke={2.6} /></span>
              </button>
            )}
            {shown.length === 0 && <p style={{ margin: '14px 8px', fontSize: 13, color: '#526663' }}>No {cat.name} entries in this {point !== null ? 'period' : 'range'}.</p>}
            {shown.slice(0, limit).map((t) => {
              const look = catLook(cat.name, categories);
              return (
                <div key={t.id} className="sp-row">
                  <span className="sp-ic" style={{ background: look.tint, color: look.ink }}>{look.emoji || <Ico d={look.d} size={20} stroke={1.9} />}</span>
                  <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
                    <span style={{ fontSize: 15, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.description || cat.name}</span>
                    <span style={{ display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center', fontSize: 12, color: '#526663' }}>
                      {format(parseISO(t.date), 'EEE d MMM yyyy')}
                      {t.tag && <span style={{ padding: '2px 8px', borderRadius: 999, background: '#EEF5F3', fontSize: 11, fontWeight: 600 }}>#{t.tag}</span>}
                    </span>
                  </span>
                  <span className="sp-money" style={{ flex: 'none', fontSize: 16, color: type === 'income' ? '#0B7A5C' : '#0A1F1C' }}>{type === 'income' ? '+' : ''}{m(t.amount)}</span>
                </div>
              );
            })}
            {shown.length > limit && <button type="button" className="sp-btn sp-btn-soft" onClick={() => setLimit(shown.length)} style={{ marginTop: 14 }}>Show all {shown.length}</button>}
          </section>
        </>
      )}
      {(available.length === 0 || comparing) && <div className="sp-spacer" />}
    </>
  );
}

const card = { margin: '14px 8px 0', borderRadius: 36, background: '#FFFFFF', border: '1px solid #DCE8E5', boxShadow: '0 30px 44px -34px rgba(5,46,41,.55)', padding: '22px 16px 16px' };

function Tile({ k, v, unit, muted }) {
  return (
    <div style={{ padding: 16, borderRadius: 24, background: '#FFFFFF', border: '1px solid #DCE8E5', minWidth: 0 }}>
      <div style={{ fontSize: 11, color: '#526663' }}>{k}</div>
      <strong className="sp-money" style={{ fontSize: 18, color: muted ? '#526663' : '#0A1F1C', whiteSpace: 'nowrap' }}>{v}{unit && <span style={{ fontFamily: 'Inter, sans-serif', fontSize: 11, fontWeight: 500, color: '#526663' }}> {unit}</span>}</strong>
    </div>
  );
}

function Stat({ k, v, note, bar }) {
  return (
    <div style={{ padding: 12, borderRadius: 18, background: '#F1F7F5', minWidth: 0 }}>
      <div style={{ fontSize: 11, color: '#526663' }}>{k}</div>
      <strong style={{ fontSize: 15 }}>{v}</strong>
      {bar !== undefined && <div className="sp-track" style={{ height: 6, marginTop: 6, background: '#DCEBE7' }}><span style={{ width: `${bar}%`, background: 'linear-gradient(90deg,#5EEAD4,#0D9488)' }} /></div>}
      <div style={{ marginTop: 4, fontSize: 11, lineHeight: 1.35, color: '#526663' }}>{note}</div>
    </div>
  );
}

function Key({ kind, children }) {
  const mark = {
    solid: <span style={{ width: 16, height: 2.5, borderRadius: 2, background: '#0D9488' }} />,
    hollow: <span style={{ width: 9, height: 9, borderRadius: 999, border: '2px solid #0D9488' }} />,
    dots: <span style={{ width: 16, height: 0, borderTop: '2.5px dotted #0D9488' }} />,
    band: <span style={{ width: 12, height: 10, borderRadius: 3, background: '#0D9488', opacity: 0.25 }} />,
  }[kind];
  return <span style={{ display: 'flex', alignItems: 'center', gap: 7 }}><span aria-hidden="true" style={{ width: 16, display: 'flex', justifyContent: 'center' }}>{mark}</span>{children}</span>;
}
