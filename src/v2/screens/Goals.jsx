import React, { useEffect, useMemo, useRef, useState } from 'react';
import { format, differenceInCalendarDays } from 'date-fns';
import { useApp } from '../../hooks/useAppContext';
import { BackLink, Ico, Note, Toast } from '../ui/kit';
import { P } from '../ui/icons';
import { money, moneyShort, toDate, localDay } from '../lib/finance';

// Savings goals. A goal's progress is what was kept since the goal was made:
// income minus spending, with moves between your own wallets left out. Goals
// are created and deleted with the same calls as the classic screen, and a
// reached goal is marked and announced once, as the classic screen intended.

const TROPHY = 'M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4';
const RING = 2 * Math.PI * 34;
const CONFETTI = Array.from({ length: 12 }, (_, i) => ({
  x: `${8 + i * 7.5}%`,
  c: ['#14B8A6', '#D9A93A', '#7C5CDB', '#D6457A', '#5EEAD4', '#F59E0B'][i % 6],
  delay: `${0.2 + (i % 4) * 0.08}s`,
  dx: `${(i % 2 ? 1 : -1) * (14 + ((i * 7) % 30))}px`,
  r: `${180 + i * 40}deg`,
}));
const clean = (v) => v.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1').replace(/^(\d*\.\d{0,2}).*$/, '$1');
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// Income adds, spending subtracts; transfers between wallets are neither.
const flow = (t) => {
  const amount = Number(t.amount) || 0;
  if (t.type === 'income' && !t.isTransfer) return amount;
  if (t.type === 'expense' && (!t.isTransfer || t.transferType === 'interest')) return -amount;
  return 0;
};

export default function Goals() {
  const { goals = [], transactions = [], currency, addGoal, updateGoal, deleteGoal, addNotification } = useApp();
  const m = (v) => money(v, currency);
  const ms = (v) => moneyShort(v, currency);
  const opened = useRef(Date.now());
  const [rolled, setRolled] = useState(false);
  useEffect(() => { const t = setTimeout(() => setRolled(true), 200); return () => clearTimeout(t); }, []);

  const ledger = useMemo(() => transactions
    .map((t) => ({ at: new Date(t.date).getTime(), v: flow(t) }))
    .filter((x) => x.v !== 0 && !Number.isNaN(x.at))
    .sort((a, b) => a.at - b.at), [transactions]);

  const rows = useMemo(() => {
    const today = new Date();
    const list = goals.map((goal) => {
      const started = toDate(goal.createdAt);
      const start = started ? started.getTime() : opened.current;
      const target = Number(goal.targetAmount) || 0;
      let saved = 0;
      let reachedAt = null;
      ledger.forEach((x) => {
        if (x.at < start) return;
        const before = saved;
        saved += x.v;
        if (target > 0 && before < target && saved >= target) reachedAt = x.at;
      });
      const achieved = target > 0 && saved >= target;
      const due = localDay(goal.targetDate) || toDate(goal.targetDate);
      const daysLeft = due ? differenceInCalendarDays(due, today) : null;
      const remaining = Math.max(0, target - saved);
      const pct = target > 0 ? Math.max(0, Math.min(1, saved / target)) : 0;

      let when = 'No deadline';
      if (achieved) when = reachedAt ? `Reached on ${format(new Date(reachedAt), 'd MMM yyyy')}` : 'Reached';
      else if (due) when = daysLeft > 0 ? `By ${format(due, 'd MMM yyyy')} · ${plural(daysLeft, 'day', 'days')} left` : daysLeft === 0 ? `Due today, ${format(due, 'd MMM yyyy')}` : `Was due ${format(due, 'd MMM yyyy')}`;

      let note;
      if (achieved) note = 'Goal reached. You can keep it as a record or delete it.';
      else if (saved < 0) note = `Since this goal began you've spent ${ms(-saved)} more than came in. Progress starts once income gets ahead.`;
      else if (daysLeft !== null && daysLeft >= 7) note = `Save about ${ms(remaining / (daysLeft / 7))} a week to reach it on time.`;
      else if (daysLeft !== null && daysLeft > 0) note = `${ms(remaining)} to go in ${plural(daysLeft, 'day', 'days')}.`;
      else if (daysLeft !== null) note = `The target date has passed. ${ms(remaining)} to go.`;
      else note = `${ms(remaining)} to go.`;

      return { goal, id: goal.id, name: goal.name || 'Goal', target, saved, pct, achieved, when, note, late: !achieved && daysLeft !== null && daysLeft < 0 };
    });
    // Goals still in progress first, reached ones after; otherwise the saved order.
    return [...list.filter((g) => !g.achieved), ...list.filter((g) => g.achieved)];
  }, [goals, ledger, currency]);

  // Mark each newly reached goal once and send the classic notification.
  const fired = useRef(new Set());
  const [party, setParty] = useState([]);
  useEffect(() => {
    rows.forEach((g) => {
      if (!g.achieved || g.goal.notified || fired.current.has(g.id)) return;
      fired.current.add(g.id);
      setParty((p) => [...p, g.id]);
      Promise.resolve().then(() => updateGoal(g.id, { notified: true })).catch((err) => console.error('Spentro: could not mark goal reached', err));
      Promise.resolve().then(() => addNotification({ type: 'success', title: 'Goal Achieved! 🎉', message: `Congratulations! You've reached your goal: ${g.name}` })).catch((err) => console.error('Spentro: goal notification failed', err));
    });
  }, [rows, updateGoal, addNotification]);

  const [form, setForm] = useState(false);
  const [draft, setDraft] = useState({ name: '', target: '', date: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(null);
  const [leaving, setLeaving] = useState(null);
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);
  useEffect(() => () => clearTimeout(toastTimer.current), []);
  const say = (title, detail) => {
    clearTimeout(toastTimer.current);
    setToast({ title, detail, at: Date.now() });
    toastTimer.current = setTimeout(() => setToast(null), 4000);
  };

  const todayKey = format(new Date(), 'yyyy-MM-dd');
  const targetNum = parseFloat(draft.target);
  const valid = draft.name.trim() && targetNum > 0 && draft.date && draft.date >= todayKey;
  const draftDays = draft.date ? differenceInCalendarDays(localDay(draft.date) || new Date(), new Date()) : 0;

  const create = async (e) => {
    e.preventDefault();
    if (!valid || saving) return;
    setSaving(true); setError('');
    try {
      await addGoal({ name: draft.name.trim(), targetAmount: targetNum, targetDate: draft.date, category: 'Other' });
      say('Goal created', `${draft.name.trim()} · ${m(targetNum)}`);
      setDraft({ name: '', target: '', date: '' });
      setForm(false);
    } catch (err) {
      console.error('Spentro: goal create failed', err);
      setError("Couldn't create the goal. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  };

  const remove = (g) => {
    setConfirm(null); setError('');
    setLeaving(g.id);
    setTimeout(async () => {
      try {
        await deleteGoal(g.id);
        say('Goal deleted', g.name);
      } catch (err) {
        console.error('Spentro: goal delete failed', err);
        setError("Couldn't delete the goal. Check your connection and try again.");
      } finally {
        setLeaving(null);
      }
    }, 320);
  };

  const inProgress = rows.filter((g) => !g.achieved).length;
  const reached = rows.length - inProgress;

  return (
    <>
      <div className="sp-topbar">
        <BackLink to="/menu" label="Back to all features" />
        <button type="button" className="sp-btn sp-btn-dark sp-btn-sm" onClick={() => { setForm(!form); setError(''); }} aria-expanded={form} style={{ height: 46 }}>
          {form ? 'Close' : <><Ico d={P.plus} size={16} stroke={2.4} />New goal</>}
        </button>
      </div>
      <header className="sp-rise" style={{ padding: '10px 24px 0', fontFamily: 'var(--sp-display)', letterSpacing: '-0.025em' }}>
        <h1 style={{ margin: 0, fontSize: 34, fontWeight: 600 }}>Goals</h1>
        <p style={{ margin: 0, fontSize: 20, color: '#6B807C' }}>{rows.length ? `${inProgress} in progress · ${reached} reached` : 'Give your savings a target'}</p>
      </header>

      {form && (
        <form className="sp-card sp-rise" aria-label="New goal" onSubmit={create} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <h2 className="sp-h2">New goal</h2>
          <label className="sp-field">Goal name<input className="sp-input" type="text" autoFocus maxLength={60} placeholder="Holiday, laptop, emergency fund" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></label>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
            <label className="sp-field">Target amount<input className="sp-input" type="text" inputMode="decimal" placeholder="50000" value={draft.target} onChange={(e) => setDraft({ ...draft, target: clean(e.target.value) })} /></label>
            <label className="sp-field">Target date<input className="sp-input" type="date" min={todayKey} value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} style={{ paddingRight: 8 }} /></label>
          </div>
          {valid && draftDays > 0 && <p className="sp-help sp-fade" style={{ margin: '-4px 0 0', color: '#0B5A4F' }}>That is about {ms(targetNum / Math.max(1, draftDays / 7))} a week for {plural(draftDays, 'day', 'days')}.</p>}
          {draft.date && draft.date < todayKey && <p className="sp-help" style={{ margin: '-4px 0 0', color: '#9F3412' }}>Pick today or a later date.</p>}
          {error && <Note tone="error">{error}</Note>}
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="sp-btn sp-btn-ghost" onClick={() => { setForm(false); setError(''); }}>Cancel</button>
            <button type="submit" className="sp-btn sp-btn-dark" disabled={!valid || saving} style={{ flex: 1 }}>{saving ? 'Creating…' : 'Create goal'}</button>
          </div>
        </form>
      )}

      {!form && error && <Note tone="error" style={{ margin: '14px 16px 0' }}>{error}</Note>}

      <section style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: '18px 16px 0' }}>
        {rows.map((g, i) => {
          const done = g.achieved;
          return (
            <article
              key={g.id}
              className={leaving === g.id ? 'sp-collapse' : 'sp-rise'}
              style={{ position: 'relative', overflow: 'hidden', padding: 18, borderRadius: 30, background: done ? 'linear-gradient(160deg,#FFF8E6 0%,#FCEBC0 100%)' : '#FFFFFF', border: `1px solid ${done ? '#F0D597' : '#DCE8E5'}`, boxShadow: '0 22px 34px -30px rgba(5,46,41,.5)', display: 'flex', flexDirection: 'column', gap: 14, animationDelay: leaving === g.id ? undefined : `${Math.min(i, 5) * 0.05}s` }}
            >
              {party.includes(g.id) && CONFETTI.map((p, k) => <span key={k} className="sp-confetti" aria-hidden="true" style={{ left: p.x, background: p.c, animationDelay: p.delay, '--dx': p.dx, '--r': p.r }} />)}
              <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                <div style={{ position: 'relative', flex: 'none', width: 84, height: 84 }}>
                  <svg aria-hidden="true" width="84" height="84" viewBox="0 0 84 84" style={{ transform: 'rotate(-90deg)' }}>
                    <circle cx="42" cy="42" r="34" fill="none" stroke={done ? '#F6E3B4' : '#E3EFEC'} strokeWidth="9" />
                    <circle cx="42" cy="42" r="34" fill="none" stroke={done ? '#D9A93A' : '#0D9488'} strokeWidth="9" strokeLinecap="round" style={{ strokeDasharray: `${(rolled ? g.pct * RING : 0).toFixed(1)} ${RING.toFixed(1)}`, transition: 'stroke-dasharray 1.2s cubic-bezier(.2,.8,.2,1)', opacity: g.pct > 0 ? 1 : 0 }} />
                  </svg>
                  <span style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    {done
                      ? <svg className="sp-pop" role="img" aria-label="Reached" width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#8A4F00" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={TROPHY} /></svg>
                      : <strong className="sp-money" aria-label={`${Math.round(g.pct * 100)} percent saved`} style={{ fontSize: 19 }}>{Math.round(g.pct * 100)}%</strong>}
                  </span>
                </div>
                <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <strong style={{ fontSize: 17, fontWeight: 600, overflowWrap: 'anywhere' }}>{g.name}</strong>
                  <span style={{ fontSize: 12, fontWeight: 600, color: done ? '#7A4700' : g.late ? '#9F3412' : '#526663' }}>{g.when}</span>
                  <span className="sp-money" style={{ fontSize: 22, lineHeight: 1.1, color: g.saved < 0 ? '#9F3412' : '#0A1F1C' }}>{g.saved < 0 ? '−' : ''}{ms(Math.abs(g.saved))}</span>
                  <span style={{ marginTop: -2, fontSize: 12, color: '#526663' }}>of {ms(g.target)}</span>
                </div>
                <button type="button" onClick={() => setConfirm(g.id)} aria-label={`Delete ${g.name}`} style={{ alignSelf: 'flex-start', flex: 'none', width: 44, height: 44, borderRadius: 999, background: done ? 'rgba(255,255,255,.7)' : '#F3F7F6', color: '#526663', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Ico d={P.close} size={16} stroke={2.4} />
                </button>
              </div>
              <div style={{ padding: '12px 14px', borderRadius: 18, background: done ? 'rgba(255,255,255,.7)' : g.saved < 0 || g.late ? '#FDF3DC' : '#E2F5F0', fontSize: 13, lineHeight: 1.45, color: done ? '#6B4A12' : g.saved < 0 || g.late ? '#6B3E00' : '#0B4F46' }}>{g.note}</div>
              {confirm === g.id && (
                <div className="sp-pop" role="alertdialog" aria-label={`Delete ${g.name}?`} style={{ position: 'absolute', inset: 0, padding: 22, background: 'rgba(4,31,27,.95)', color: '#FFFFFF', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 14 }}>
                  <strong style={{ fontSize: 16 }}>Delete {g.name}?</strong>
                  <span style={{ fontSize: 13, color: '#C6EEE4' }}>Your entries stay. Only the goal is removed.</span>
                  <span style={{ display: 'flex', gap: 8 }}>
                    <button type="button" className="sp-btn" autoFocus onClick={() => setConfirm(null)} style={{ flex: 1, background: '#FFFFFF', color: '#0A1F1C' }}>Keep goal</button>
                    <button type="button" className="sp-btn" onClick={() => remove(g)} style={{ flex: 1, background: '#C2410C', color: '#FFFFFF' }}>Delete</button>
                  </span>
                </div>
              )}
            </article>
          );
        })}
        {rows.length === 0 && !form && (
          <div className="sp-card sp-empty sp-rise" style={{ margin: 0 }}>
            <span className="sp-ic" style={{ width: 64, height: 64, background: '#E2F5F0', color: '#0F766E' }}><Ico d={P.flag} size={28} /></span>
            <strong style={{ fontSize: 17, fontWeight: 600 }}>No goals yet</strong>
            <span style={{ fontSize: 13, color: '#526663' }}>Give your savings something to aim for.</span>
            <button type="button" className="sp-btn sp-btn-dark" onClick={() => setForm(true)} style={{ marginTop: 6 }}>Create a goal</button>
          </div>
        )}
      </section>
      {rows.length > 0 && <p style={{ margin: '16px 28px 0', fontSize: 12, lineHeight: 1.5, color: '#526663', textAlign: 'center' }}>Progress counts what you kept since each goal began: income minus spending. Moving money between your own wallets doesn't count either way.</p>}
      <div className="sp-spacer" />
      {toast && <Toast key={toast.at} title={toast.title} detail={toast.detail} />}
    </>
  );
}
