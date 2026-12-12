import React, { useEffect, useMemo, useRef, useState } from 'react';
import { format } from 'date-fns';
import { useApp } from '../../hooks/useAppContext';
import { getAvailableMonths } from '../../utils/helpers';
import { Link } from '../router';
import { BackLink, Ico, Note, Toast, WAVE } from '../ui/kit';
import { P } from '../ui/icons';
import { PaceChart } from '../ui/charts';
import { PaceGauge, LimitCapsule, Standings, DayCalendar, PACE_ICON, PACE_COLOR, useCountUp, dayTitle } from '../ui/pace';
import { catLook } from '../lib/look';
import { money, moneyShort, sameId } from '../lib/finance';
import { categoryPace, paceMessages, keyOf } from '../lib/pace';

// Spending pace for one category (/budget/category?name=Food&month=2026-11),
// shown as pictures rather than sentences: a dial for the month, a capsule for
// today's limits, the running-total chart, a race of where you stood against
// your best month, budget and highest month on the same day, and a calendar of
// days. The sentences behind each picture are still there for screen readers.
// The budget is saved with the same setBudget call as the Budget screen.

const OVER = 0.005;
const BOLT = 'M13 2 4 14h7l-1 8 9-12h-7z';
const clean = (v) => v.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1').replace(/^(\d*\.\d{0,2}).*$/, '$1');
const readParams = () => {
  try {
    const q = new URLSearchParams(window.location.search);
    return { name: q.get('name') || '', month: q.get('month') };
  } catch { return { name: '', month: null }; }
};
const STATUS = {
  good: { word: 'within', bg: '#DDF3EC', fg: '#075E46', icon: PACE_ICON.check },
  warn: { word: 'over some', bg: '#FDF0D5', fg: '#7A4700', icon: PACE_ICON.cross },
  alert: { word: 'over all', bg: '#FDE4DD', fg: '#9F3412', icon: PACE_ICON.cross },
  none: { word: 'no spend', bg: '#F1F7F5', fg: '#7D928E', icon: 'M6 12h12' },
};

function Swatch({ color, dash, width = 2.5 }) {
  return <svg aria-hidden="true" width="16" height="8" style={{ flex: 'none' }}><line x1="1" y1="4" x2="15" y2="4" stroke={color} strokeWidth={width} strokeLinecap="round" strokeDasharray={dash || undefined} /></svg>;
}

function CardHead({ title, children }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '0 4px 14px' }}>
      <h2 className="sp-h2">{title}</h2>
      {children}
    </div>
  );
}

export default function CategoryPace() {
  const { transactions = [], currency, categories = [], budgets = {}, setBudget, wallets = [] } = useApp();
  const [{ name, month: askedMonth }] = useState(readParams);
  const now = new Date();
  const currentKey = keyOf(now.getFullYear(), now.getMonth());
  const m = (v) => money(v, currency);
  const ms = (v) => moneyShort(v, currency);
  const symbol = money(0, currency).replace(/[\d.,\s]/g, '') || '';

  // Months with entries up to this one, plus this month even before anything is spent.
  const months = useMemo(() => {
    const today = new Date();
    const list = getAvailableMonths(transactions).filter((x) => new Date(x.year, x.month, 1) <= today);
    if (!list.some((x) => x.value === currentKey)) list.push({ year: today.getFullYear(), month: today.getMonth(), label: format(today, 'MMMM yyyy'), value: currentKey });
    return list.sort((a, b) => b.year - a.year || b.month - a.month);
  }, [transactions, currentKey]);
  const [selected, setSelected] = useState(askedMonth || currentKey);
  const active = months.find((x) => x.value === selected) || months.find((x) => x.value === currentKey) || months[0];
  const monthName = format(new Date(active.year, active.month, 1), 'MMMM');
  const budget = Number(budgets[name]) || 0;
  const pace = useMemo(
    () => categoryPace({ transactions, name, year: active.year, month: active.month, budget }),
    [transactions, name, active.year, active.month, budget],
  );
  const look = catLook(name, categories);
  const known = !!name && (categories.some((c) => c && c.name === name) || budget > 0 || pace.total > 0 || pace.history.some((h) => h.total > 0));
  const [hidden, setHidden] = useState({});
  const toggle = (key) => setHidden((h) => ({ ...h, [key]: !h[key] }));
  const { guide, isCurrent, days, today } = pace;
  const shownSpent = isCurrent ? pace.spent : pace.total;
  const T = pace.todayLimits;
  const bigSpent = useCountUp(shownSpent);
  const bigToday = useCountUp(T ? T.spend : 0, 800);

  // The calendar's picked day: today, or the last day with spending.
  const defaultDay = isCurrent ? today : (pace.marks.reduce((last, mk, d) => (mk && mk.spend > 0 ? d : last), 0) || null);
  const [pickedDay, setPickedDay] = useState(null);
  const day = pickedDay && pace.marks[pickedDay] ? pickedDay : defaultDay;

  // Budget editing, as on the Budget screen.
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);
  useEffect(() => () => clearTimeout(toastTimer.current), []);
  const say = (title, detail) => {
    clearTimeout(toastTimer.current);
    setToast({ title, detail, at: Date.now() });
    toastTimer.current = setTimeout(() => setToast(null), 4000);
  };
  const startEdit = () => { setError(''); setDraft(budget > 0 ? String(budget) : ''); setEditing(true); };
  const save = async () => {
    const amount = parseFloat(draft);
    if (draft.trim() === '' || Number.isNaN(amount) || amount < 0) { setError('Enter an amount, or 0 to remove the limit.'); return; }
    setSaving(true); setError('');
    try {
      await setBudget(name, amount);
      setEditing(false);
      say(amount > 0 ? 'Budget saved' : 'Limit removed', amount > 0 ? `${name} · ${m(amount)} a month` : `${name} has no limit now`);
    } catch (err) {
      console.error('Spentro: budget save failed', err);
      setError("Couldn't save the budget. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  };

  const topbar = (
    <div className="sp-topbar">
      <BackLink to="/budget" label="Back to budget" />
      {known && (
        <label style={{ position: 'relative', height: 46, padding: '0 14px 0 16px', borderRadius: 999, background: '#FFFFFF', border: '1px solid #DCE8E5', display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap' }}>
          {format(new Date(active.year, active.month, 1), 'MMM yyyy')}
          <Ico d={P.down} size={14} stroke={2.4} />
          <select aria-label="Month" value={active.value} onChange={(e) => { setSelected(e.target.value); setHidden({}); setPickedDay(null); }} style={{ position: 'absolute', inset: 0, width: '100%', opacity: 0, cursor: 'pointer' }}>
            {months.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}
          </select>
        </label>
      )}
    </div>
  );

  if (!known) {
    return (
      <>
        {topbar}
        <div className="sp-card sp-empty" style={{ marginTop: 24 }}>
          <span className="sp-ic" style={{ width: 64, height: 64, background: '#EEF5F3', color: '#0F766E' }}><Ico d={P.target} size={26} /></span>
          <strong style={{ fontSize: 16, fontWeight: 600 }}>{name ? `No category called ${name}` : 'Pick a category'}</strong>
          <span style={{ fontSize: 13, color: '#526663' }}>Open Budget and tap a category to see how its spending is going.</span>
          <Link to="/budget" className="sp-btn sp-btn-dark" style={{ marginTop: 6 }}>Open Budget</Link>
        </div>
        <div className="sp-spacer" />
      </>
    );
  }

  // Names, icons and colours for the three marks.
  const short = (h) => h.label.slice(0, 3);
  const targetOf = (key) => pace.targets.find((t) => t.key === key);
  const nameOf = (key) => {
    if (key === 'budget') return 'Budget';
    const h = key === 'best' ? pace.best : pace.highest;
    if (key === 'best' && pace.onlyMonth) return short(h);
    return `${key === 'best' ? 'Best' : 'Highest'} · ${short(h)}`;
  };
  const goalOf = (key) => {
    if (key === 'budget') return 'stay within budget';
    const h = targetOf(key).month;
    return key === 'best' && !pace.onlyMonth ? `beat ${h.label}` : `stay below ${h.label}`;
  };
  const multi = pace.targets.length > 1;
  const messages = paceMessages(pace, { ms, budget });

  // ---- The dial ----
  const near = guide && Math.abs(pace.diff) < guide.total * 0.03;
  let pill = null;
  if (guide && guide.kind === 'budget') {
    if (pace.total > budget) pill = { up: true, text: `${ms(pace.total - budget)} over budget` };
    else if (!isCurrent) pill = { up: false, text: `${ms(budget - pace.total)} under budget` };
    else if (near) pill = { up: false, text: 'on pace', flat: true };
    else pill = pace.diff < 0 ? { up: false, text: `${ms(-pace.diff)} below pace` } : { up: true, text: `${ms(pace.diff)} above pace` };
  } else if (guide) {
    pill = near ? { up: false, text: 'a typical month', flat: true } : pace.diff < 0 ? { up: false, text: `${ms(-pace.diff)} below usual` } : { up: true, text: `${ms(pace.diff)} above usual` };
  }
  const gaugeMarks = [];
  if (pace.best) gaugeMarks.push({ key: 'best', value: pace.best.total, color: PACE_COLOR.best, icon: PACE_ICON.best });
  const gaugeTop = Math.max(guide ? guide.total : 0, shownSpent, pace.projected || 0, pace.best ? pace.best.total : 0, pace.highest ? pace.highest.total : 0);
  const gaugeMax = guide && gaugeTop === guide.total ? gaugeTop : gaugeTop * 1.06;
  if (guide && guide.total < gaugeMax * 0.97) gaugeMarks.push({ key: 'budget', value: guide.total, color: '#E6F2EF', icon: guide.kind === 'budget' ? PACE_ICON.budget : PACE_ICON.typical, iconColor: '#0B3F38' });
  if (pace.highest) gaugeMarks.push({ key: 'highest', value: pace.highest.total, color: PACE_COLOR.highest, icon: PACE_ICON.highest });

  const stats = [];
  if (isCurrent) {
    const open = T ? T.rows.find((r) => r.key === 'budget') || T.rows.find((r) => r.limit > 0) : null;
    stats.push({ k: 'today', v: open ? ms(open.limit) : ms(pace.spent / Math.max(1, today)), icon: PACE_ICON.budget, sub: open ? 'limit' : 'a day' });
    stats.push({ k: 'month end', v: pace.projected !== null ? `≈${ms(pace.projected)}` : '—', icon: 'M5 12h11M12 6l6 6-6 6', warn: budget > 0 && pace.projected > budget });
    stats.push({ k: 'days left', v: String(days - today + 1), icon: P.calendar });
  } else {
    stats.push({ k: 'a day', v: ms(pace.total / days), icon: P.calendar });
    stats.push({ k: 'rank', v: pace.rank ? `#${pace.rank.position}` : '—', sub: pace.rank ? `of ${pace.rank.count}` : '', icon: PACE_ICON.best });
    stats.push({ k: budget > 0 ? 'budget' : 'typical', v: guide ? ms(guide.total) : '—', icon: PACE_ICON.budget });
  }

  // ---- The race on this day ----
  const raceDay = isCurrent ? today : days;
  const racers = [{ key: 'you', name: monthName, value: shownSpent, color: PACE_COLOR.you, you: true }];
  if (guide) racers.push({ key: 'budget', name: guide.kind === 'budget' ? 'Budget pace' : 'Typical pace', value: isCurrent ? pace.paceNow : guide.total, color: '#526663', icon: guide.kind === 'budget' ? PACE_ICON.budget : PACE_ICON.typical });
  if (pace.best) racers.push({ key: 'best', name: pace.onlyMonth ? pace.best.long : `Best · ${pace.best.long}`, value: pace.best.cum[raceDay], color: PACE_COLOR.best, icon: PACE_ICON.best });
  if (pace.highest) racers.push({ key: 'highest', name: `Highest · ${pace.highest.long}`, value: pace.highest.cum[raceDay], color: PACE_COLOR.highest, icon: PACE_ICON.highest });
  racers.sort((a, b) => a.value - b.value || (a.you ? -1 : b.you ? 1 : 0));
  const myRank = racers.findIndex((x) => x.you) + 1;

  // ---- Days ----
  const counts = { good: 0, warn: 0, alert: 0 };
  // A day with nothing spent is within every limit.
  pace.marks.forEach((mk) => { if (mk) counts[mk.tone === 'none' ? 'good' : mk.tone] += 1; });
  let streak = 0;
  for (let d = isCurrent ? today : days; d >= 1; d--) {
    const mk = pace.marks[d];
    if (!mk || mk.tone === 'warn' || mk.tone === 'alert') break;
    streak += 1;
  }
  const describeDay = (d) => {
    const mk = pace.marks[d];
    if (!mk) return `${dayTitle(active.year, active.month, d)}: still to come`;
    if (mk.tone === 'none') return `${dayTitle(active.year, active.month, d)}: nothing spent`;
    const over = mk.limits.filter((l) => mk.spend > l.limit + OVER);
    let how = multi ? 'within all daily limits' : 'within the daily limit';
    if (over.length) how = multi && over.length === mk.limits.length ? 'over all daily limits' : `over the ${ms(over[over.length - 1].limit)} limit to ${goalOf(over[over.length - 1].key)}`;
    return `${dayTitle(active.year, active.month, d)}: ${ms(mk.spend)} spent, ${how}`;
  };
  const pickedMark = day ? pace.marks[day] : null;

  // ---- Chart ----
  const series = [
    { key: 'you', name: 'You', color: PACE_COLOR.you, values: pace.cum.slice(0, pace.lineEnd + 1), width: 2.75, area: true },
    pace.best && { key: 'best', name: pace.onlyMonth ? short(pace.best) : 'Best', color: PACE_COLOR.best, values: pace.best.cum, width: 2, hidden: hidden.best },
    pace.highest && { key: 'highest', name: 'Highest', color: PACE_COLOR.highest, values: pace.highest.cum, width: 2, hidden: hidden.highest },
  ].filter(Boolean);
  const chartGuide = guide ? { name: guide.kind === 'budget' ? 'Budget' : 'Typical', total: guide.total, hidden: hidden.guide } : null;
  const projection = pace.projected !== null ? { from: today, fromValue: pace.spent, value: pace.projected } : null;
  const legend = [
    { key: 'you', name: 'You', color: PACE_COLOR.you, width: 3, fixed: true },
    guide && { key: 'guide', name: guide.kind === 'budget' ? 'Budget' : 'Typical', color: '#526663', dash: '4 3', width: 2 },
    pace.best && { key: 'best', name: pace.onlyMonth ? short(pace.best) : 'Best', color: PACE_COLOR.best },
    pace.highest && { key: 'highest', name: 'Highest', color: PACE_COLOR.highest },
  ].filter(Boolean);
  const hasAnything = pace.total > 0 || pace.history.some((h) => h.total > 0) || guide;
  const walletName = (id) => { const w = wallets.find((x) => sameId(x.id, id)); return w ? w.name : ''; };

  const budgetCard = (
    <section className="sp-card" aria-label="Monthly budget" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <span className="sp-ic" style={{ width: 42, height: 42, background: '#EEF5F3', color: '#0F766E' }}><Ico d={P.target} size={19} /></span>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}>
          <span className="sp-k">Monthly budget</span>
          <strong className="sp-money" style={{ fontSize: 18 }}>{budget > 0 ? m(budget) : 'Not set'}</strong>
        </div>
        <button type="button" className={`sp-btn sp-btn-sm ${budget > 0 || editing ? 'sp-btn-ghost' : 'sp-btn-dark'}`} onClick={() => (editing ? setEditing(false) : startEdit())} aria-expanded={editing} style={{ height: 44 }}>
          <Ico d={editing ? P.close : budget > 0 ? P.pencil : P.plus} size={15} stroke={2.2} />{editing ? 'Cancel' : budget > 0 ? 'Edit' : 'Set budget'}
        </button>
      </div>
      {editing && (
        <form className="sp-rise" onSubmit={(e) => { e.preventDefault(); save(); }} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <label style={{ position: 'relative', flex: 1, minWidth: 0 }}>
              <span className="sp-sr">Monthly budget for {name}</span>
              <span aria-hidden="true" style={{ position: 'absolute', left: 16, top: 15, fontWeight: 600, color: '#526663' }}>{symbol}</span>
              <input className="sp-input" autoFocus type="text" inputMode="decimal" placeholder={pace.typical > 0 ? String(Math.round(pace.typical)) : '0'} value={draft} onChange={(e) => setDraft(clean(e.target.value))} style={{ paddingLeft: 18 + symbol.length * 10 }} />
            </label>
            <button type="submit" className="sp-btn sp-btn-dark" disabled={saving} style={{ flex: 'none', height: 52 }}>{saving ? 'Saving…' : 'Save'}</button>
          </div>
          {(pace.typical > 0 || pace.best) && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {pace.best && <button type="button" className="sp-chip" onClick={() => setDraft(String(Math.round(pace.best.total)))} style={{ height: 36 }}><Ico d={PACE_ICON.best} size={13} stroke={2.4} color={PACE_COLOR.best} />{ms(pace.best.total)}</button>}
              {pace.typical > 0 && <button type="button" className="sp-chip" onClick={() => setDraft(String(Math.round(pace.typical)))} style={{ height: 36 }}><Ico d={PACE_ICON.typical} size={13} stroke={2.4} />{ms(pace.typical)}</button>}
              {pace.highest && <button type="button" className="sp-chip" onClick={() => setDraft(String(Math.round(pace.highest.total)))} style={{ height: 36 }}><Ico d={PACE_ICON.highest} size={13} stroke={2.4} color={PACE_COLOR.highest} />{ms(pace.highest.total)}</button>}
            </div>
          )}
          {error && <Note tone="error">{error}</Note>}
        </form>
      )}
    </section>
  );

  return (
    <>
      {topbar}
      <header className="sp-rise" style={{ padding: '6px 24px 0', display: 'flex', alignItems: 'center', gap: 14 }}>
        <span className="sp-ic" style={{ width: 52, height: 52, fontSize: 24, background: look.tint, color: look.ink }}>{look.emoji || <Ico d={look.d} size={24} />}</span>
        <div style={{ minWidth: 0, fontFamily: 'var(--sp-display)', letterSpacing: '-0.025em' }}>
          <h1 style={{ margin: 0, fontSize: 32, lineHeight: 1.1, fontWeight: 600, overflowWrap: 'anywhere' }}>{name}</h1>
          <p style={{ margin: 0, fontSize: 18, color: '#6B807C' }}>{monthName}</p>
        </div>
      </header>

      <ul className="sp-sr" aria-label="Summary">{messages.map((x) => <li key={x.text}>{x.text}</li>)}</ul>

      <section className="sp-hero sp-rise sp-d1" aria-label={`${name} in ${monthName}`} style={{ paddingTop: 14 }}>
        <img className="sp-wave" src={WAVE} alt="" />
        <PaceGauge
          spent={shownSpent}
          max={gaugeMax}
          pace={isCurrent && guide ? pace.paceNow : null}
          projected={pace.projected}
          marks={gaugeMarks}
          over={guide ? shownSpent > guide.total : false}
          label={`${ms(shownSpent)} spent${guide ? ` of ${ms(guide.total)}` : ''}. ${messages[0] ? messages[0].text : ''}`}
        >
          <span style={{ fontSize: 11, letterSpacing: '.08em', textTransform: 'uppercase', color: '#9FE3D4', fontWeight: 700 }}>{isCurrent ? 'Spent so far' : 'Spent'}</span>
          <strong className="sp-money" style={{ fontSize: 42, lineHeight: 1, color: '#FFFFFF', whiteSpace: 'nowrap' }}>{ms(bigSpent)}</strong>
          {guide && <span style={{ fontSize: 12, color: '#C6EEE4' }}>of {ms(guide.total)}{guide.kind === 'typical' ? ' usual' : ''}</span>}
          {pill && (
            <span className="sp-pop" style={{ animationDelay: '.9s', marginTop: 4, display: 'inline-flex', alignItems: 'center', gap: 5, padding: '5px 11px', borderRadius: 999, background: pill.up ? 'rgba(253,186,116,.22)' : 'rgba(94,234,212,.18)', color: pill.up ? '#FFE4D2' : '#CCFBF1', fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap' }}>
              {!pill.flat && <Ico d={pill.up ? PACE_ICON.up : PACE_ICON.down} size={12} stroke={3} />}{pill.text}
            </span>
          )}
        </PaceGauge>
        <div className="sp-tiles" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', marginTop: 6 }}>
          {stats.map((t) => (
            <div key={t.k} className="sp-tile" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 5, color: '#526663' }}><Ico d={t.icon} size={13} stroke={2.4} /><span className="sp-k">{t.k}</span></span>
              <strong className="sp-money" style={{ fontSize: 17, whiteSpace: 'nowrap', color: t.warn ? '#9F3412' : '#0A1F1C' }}>{t.v}{t.sub && <span style={{ fontSize: 11, fontWeight: 500, color: '#7D928E' }}> {t.sub}</span>}</strong>
            </div>
          ))}
        </div>
      </section>

      {T && (
        <section className="sp-card sp-rise sp-d2" aria-label="Today's limit" style={{ padding: '18px 16px' }}>
          <CardHead title="Today">
            <span className="sp-badge" style={{ background: STATUS[T.tone].bg, color: STATUS[T.tone].fg }}><Ico d={STATUS[T.tone].icon} size={11} stroke={3} />{T.spend > 0 ? STATUS[T.tone].word : 'nothing yet'}</span>
          </CardHead>
          <div style={{ display: 'flex', gap: 18, alignItems: 'stretch' }}>
            <LimitCapsule spend={T.spend} rows={T.rows.map((r) => ({ key: r.key, limit: r.limit, passed: r.passedOn !== null }))} tone={T.tone} label={`${ms(T.spend)} spent today. ${T.rows.map((r) => (r.passedOn !== null ? `${nameOf(r.key)} already passed` : `${nameOf(r.key)} limit ${ms(r.limit)}`)).join('. ')}`} />
            <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <strong className="sp-money" style={{ display: 'block', fontSize: 34, lineHeight: 1 }}>{ms(bigToday)}</strong>
                <span className="sp-k">{format(now, 'EEE d MMM')}</span>
              </div>
              {T.rows.map((r) => {
                const passed = r.passedOn !== null;
                const overToday = T.spend > r.limit + OVER;
                const state = passed ? { icon: PACE_ICON.lock, bg: '#EEF4F2', fg: '#7D928E' } : overToday ? { icon: PACE_ICON.cross, bg: '#FDE4DD', fg: '#B42318' } : { icon: PACE_ICON.check, bg: '#DDF3EC', fg: '#067647' };
                return (
                  <div key={r.key} data-limit={r.key} style={{ display: 'grid', gridTemplateColumns: '30px minmax(0, 1fr) 26px', alignItems: 'center', gap: 10 }}>
                    <span className="sp-ic" style={{ width: 30, height: 30, background: r.key === 'budget' ? '#EEF5F3' : `${PACE_COLOR[r.key]}1F`, color: r.key === 'budget' ? '#0B3F38' : PACE_COLOR[r.key] }}><Ico d={PACE_ICON[r.key]} size={15} stroke={2.4} /></span>
                    <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column' }}>
                      <strong className="sp-money" style={{ fontSize: 17, lineHeight: 1.2, color: passed ? '#9DB2AD' : '#0A1F1C', textDecoration: passed ? 'line-through' : 'none' }}>{ms(r.limit)}</strong>
                      <span style={{ fontSize: 11, color: '#7D928E', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {nameOf(r.key)}{passed ? ` · ${r.passedOn <= today ? format(new Date(active.year, active.month, r.passedOn), 'd MMM') : 'passed'}` : r.thenPerDay !== null ? ` · then ${ms(r.thenPerDay)}` : ''}
                      </span>
                    </div>
                    <span className="sp-ic sp-pop" aria-label={passed ? 'passed' : overToday ? 'over' : 'within'} style={{ width: 26, height: 26, background: state.bg, color: state.fg, animationDelay: '.7s' }}><Ico d={state.icon} size={13} stroke={3} /></span>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {budget <= 0 && budgetCard}

      <section className="sp-card" aria-label="Day by day" style={{ padding: '18px 12px 16px' }}>
        <CardHead title="Running total">
          {pace.projected !== null && <span className="sp-badge" style={{ background: '#E2F5F0', color: '#0B5A4F' }}><Swatch color={PACE_COLOR.you} dash="1 4" width={2.5} />≈ {ms(pace.projected)}</span>}
        </CardHead>
        {hasAnything ? (
          <>
            <PaceChart
              days={days}
              series={series}
              guide={chartGuide}
              today={isCurrent ? today : null}
              projection={projection}
              format={ms}
              dayLabel={(d) => format(new Date(active.year, active.month, d), 'EEE d MMM')}
              zoneText={guide ? 'too fast' : null}
              label={`${name} running total for ${monthName}: ${ms(shownSpent)} spent${guide ? ` against ${ms(guide.total)}` : ''}`}
            />
            <div role="group" aria-label="Lines on the chart" style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginTop: 10, padding: '0 4px' }}>
              {legend.map((l) => {
                const off = !l.fixed && hidden[l.key];
                const style = { display: 'inline-flex', alignItems: 'center', gap: 5, height: 32, padding: '0 10px', borderRadius: 999, fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap', color: off ? '#9DB2AD' : '#0A1F1C', background: off ? '#FFFFFF' : '#F1F7F5', border: `1px solid ${off ? '#DCE8E5' : '#F1F7F5'}` };
                const body = <><Swatch color={off ? '#C9D8D4' : l.color} dash={l.dash} width={l.width} />{l.name}</>;
                return l.fixed
                  ? <span key={l.key} style={style}>{body}</span>
                  : <button key={l.key} type="button" aria-pressed={!off} aria-label={`${off ? 'Show' : 'Hide'} ${l.name} line`} onClick={() => toggle(l.key)} style={style}>{body}</button>;
              })}
            </div>
          </>
        ) : (
          <div className="sp-empty" style={{ padding: '18px 8px' }}>
            <span className="sp-ic" style={{ width: 56, height: 56, background: '#EEF5F3', color: '#0F766E' }}><Ico d={P.trend} size={24} /></span>
            <strong style={{ fontSize: 15, fontWeight: 600 }}>Nothing spent on {name} yet</strong>
          </div>
        )}
      </section>

      {racers.length > 1 && (
        <section className="sp-card" aria-label={isCurrent ? `Standings on day ${raceDay}` : 'Standings at month end'} style={{ padding: '18px 16px' }}>
          <CardHead title={isCurrent ? `Day ${raceDay}` : 'Month end'}>
            <span className="sp-badge" style={{ background: myRank === 1 ? '#DDF3EC' : '#EEF4F2', color: myRank === 1 ? '#075E46' : '#37524E' }}>
              {myRank === 1 && <Ico d={PACE_ICON.best} size={12} stroke={2.6} />}You #{myRank} of {racers.length}
            </span>
          </CardHead>
          <Standings racers={racers} format={ms} />
          <p className="sp-k" style={{ margin: '12px 4px 0', display: 'flex', alignItems: 'center', gap: 5 }}><Ico d={PACE_ICON.down} size={12} stroke={2.6} />lower spend ranks higher</p>
        </section>
      )}

      {pace.targets.length > 0 && (
        <section className="sp-card" aria-label="Days" style={{ padding: '18px 14px' }}>
          <CardHead title="Days">
            {streak >= 2 && (
              <span className="sp-badge sp-pop" style={{ background: '#0B3F38', color: '#FFFFFF', animationDelay: '.4s' }}><Ico d={BOLT} size={12} stroke={2.4} color="#5EEAD4" />{streak}-day streak</span>
            )}
          </CardHead>
          <DayCalendar year={active.year} month={active.month} days={days} marks={pace.marks} today={isCurrent ? today : null} selected={day} onSelect={setPickedDay} describe={describeDay} />
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 14 }}>
            {(multi ? ['good', 'warn', 'alert'] : ['good', 'warn']).map((tone) => (
              <span key={tone} className="sp-badge" style={{ background: STATUS[tone].bg, color: STATUS[tone].fg, padding: '6px 10px' }}>
                <strong style={{ fontSize: 13 }}>{counts[tone]}</strong>{multi ? STATUS[tone].word : tone === 'good' ? 'within' : 'over'}
              </span>
            ))}
          </div>
          {pickedMark && (
            <div key={day} className="sp-fade" aria-live="polite" style={{ marginTop: 12, display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 16, background: '#F1F7F5' }}>
              <span className="sp-ic" style={{ width: 30, height: 30, background: STATUS[pickedMark.tone].bg, color: STATUS[pickedMark.tone].fg }}><Ico d={STATUS[pickedMark.tone].icon} size={14} stroke={3} /></span>
              <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
                <strong style={{ fontSize: 13 }}>{dayTitle(active.year, active.month, day)}</strong>
                <span className="sp-k">{pickedMark.tone === 'none' ? 'nothing spent' : multi ? STATUS[pickedMark.tone].word : pickedMark.tone === 'good' ? 'within' : 'over'}</span>
              </div>
              <div style={{ display: 'flex', gap: 4 }}>
                {pickedMark.limits.map((l) => {
                  const overL = pickedMark.spend > l.limit + OVER;
                  return <span key={l.key} title={`${nameOf(l.key)} ${ms(l.limit)}`} className="sp-ic" style={{ width: 24, height: 24, background: overL ? '#FDE4DD' : '#DDF3EC', color: overL ? '#B42318' : '#067647' }}><Ico d={PACE_ICON[l.key]} size={12} stroke={2.6} /></span>;
                })}
              </div>
              <strong className="sp-money" style={{ fontSize: 16 }}>{ms(pickedMark.spend)}</strong>
            </div>
          )}
        </section>
      )}

      {budget > 0 && budgetCard}

      <section className="sp-card" aria-label={`Entries in ${monthName}`} style={{ padding: '18px 12px 8px' }}>
        <CardHead title="Entries">
          <span className="sp-badge" style={{ background: '#EEF4F2', color: '#37524E' }}>{pace.entries.length}</span>
        </CardHead>
        {pace.entries.length === 0 && <p className="sp-k" style={{ margin: '0 8px 14px' }}>None in {monthName}</p>}
        {pace.entries.map((t, i) => (
          <div key={t.id || i} className="sp-row" style={{ borderBottom: i === pace.entries.length - 1 ? 'none' : undefined }}>
            <div style={{ flex: 'none', width: 40, height: 40, borderRadius: 12, background: '#F1F7F5', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', lineHeight: 1.05 }}>
              <strong style={{ fontSize: 15 }}>{format(t.when, 'd')}</strong>
              <span style={{ fontSize: 10, color: '#7D928E' }}>{format(t.when, 'EEE')}</span>
            </div>
            <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
              <strong style={{ fontSize: 14, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.description || name}</strong>
              <span className="sp-k">{[walletName(t.walletId), isCurrent && t.when.getDate() > today ? 'later' : ''].filter(Boolean).join(' · ') || ' '}</span>
            </div>
            <div style={{ flex: 'none', textAlign: 'right', display: 'flex', flexDirection: 'column', gap: 2 }}>
              <strong className="sp-money" style={{ fontSize: 15 }}>{t.type === 'income' ? '+' : ''}{m(t.amount)}</strong>
              <span style={{ fontSize: 11, color: '#7D928E' }}>Σ {ms(t.runningTotal)}</span>
            </div>
          </div>
        ))}
      </section>
      <div className="sp-spacer" />
      {toast && <Toast key={toast.at} title={toast.title} detail={toast.detail} />}
    </>
  );
}
