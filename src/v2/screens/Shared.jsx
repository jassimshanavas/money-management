import React, { useEffect, useMemo, useRef, useState } from 'react';
import { format } from 'date-fns';
import { useApp } from '../../hooks/useAppContext';
import { BackLink, Ico, Note, Seg, Toast, WAVE } from '../ui/kit';
import { P } from '../ui/icons';
import { catLook } from '../lib/look';
import { money, moneyShort, toDate, isoFromDay } from '../lib/finance';

// Bills split with other people. Saved and settled with the classic
// add/update/deleteSharedExpense calls. "You" is the person who paid, as in
// the classic screen, so everyone else's unpaid share is owed to you.

const AVATAR = ['#0F766E', '#7C5CDB', '#D97706', '#D6457A', '#2563EB', '#B45309', '#475569'];
const clean = (v) => v.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1').replace(/^(\d*\.\d{0,2}).*$/, '$1');
const isYou = (p) => p && p.name === 'You';
const todayKey = () => format(new Date(), 'yyyy-MM-dd');

// An even split in whole cents; any leftover cent goes to you, so shares add up to the total.
function evenSplit(total, n) {
  const cents = Math.round(total * 100);
  if (!(n > 0) || !(cents > 0)) return Array(Math.max(0, n)).fill(0);
  const base = Math.floor(cents / n);
  return [...Array(n)].map((_, i) => (base + (i === 0 ? cents - base * n : 0)) / 100);
}

export default function Shared() {
  const { sharedExpenses = [], categories = [], currency, addSharedExpense, updateSharedExpense, deleteSharedExpense } = useApp();
  const m = (v) => money(v, currency);
  const ms = (v) => moneyShort(v, currency);
  const expenseCats = categories.filter((c) => c && c.name && (c.type || 'expense') === 'expense');

  const rows = useMemo(() => (sharedExpenses || []).filter(Boolean).map((e) => {
    const people = Array.isArray(e.participants) ? e.participants : [];
    const paid = people.filter((p) => p && p.paid).length;
    const toCollect = people.filter((p) => p && !p.paid && !isYou(p)).reduce((s, p) => s + (Number(p.amount) || 0), 0);
    return { ...e, people, paid, toCollect, settled: people.length > 0 && paid === people.length, when: toDate(e.date) };
  }).sort((a, b) => (a.settled - b.settled) || ((b.when ? b.when.getTime() : 0) - (a.when ? a.when.getTime() : 0))), [sharedExpenses]);

  const latest = useRef(rows);
  latest.current = rows;
  const owed = rows.reduce((s, r) => s + r.toCollect, 0);
  const owers = new Set(rows.flatMap((r) => r.people.filter((p) => p && !p.paid && !isYou(p)).map((p) => String(p.name).trim().toLowerCase()))).size;
  const openCount = rows.filter((r) => !r.settled).length;
  const settledCount = rows.length - openCount;

  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);
  useEffect(() => () => clearTimeout(toastTimer.current), []);
  const say = (title, detail, undo) => {
    clearTimeout(toastTimer.current);
    setToast({ title, detail, undo, at: Date.now() });
    toastTimer.current = setTimeout(() => setToast(null), 6000);
  };
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(null);
  const [confirm, setConfirm] = useState(null);

  // Mark one person's share paid (or back to unpaid), without touching the others.
  const setPaid = async (r, index, paid) => {
    const people = r.people.map((p, i) => (i === index ? { ...p, paid } : p));
    setBusy(`${r.id}-${index}`); setError('');
    try {
      await updateSharedExpense(r.id, { participants: people });
      return true;
    } catch (err) {
      console.error('Spentro: shared expense update failed', err);
      setError("Couldn't update it. Check your connection and try again.");
      return false;
    } finally { setBusy(null); }
  };
  const settle = async (r, index) => {
    const p = r.people[index];
    if (await setPaid(r, index, true)) {
      say(`${p.name} paid`, `${ms(p.amount)} for ${r.description}`, async () => {
        setToast(null);
        const fresh = latest.current.find((x) => x.id === r.id) || r;
        if (await setPaid(fresh, index, false)) say('Undone', `${p.name} still owes ${ms(p.amount)}`);
      });
    }
  };
  const remove = async (r) => {
    setBusy(r.id); setError('');
    try {
      await deleteSharedExpense(r.id);
      setConfirm(null);
      say('Split deleted', r.description);
    } catch (err) {
      console.error('Spentro: shared expense delete failed', err);
      setError("Couldn't delete it. Check your connection and try again.");
    } finally { setBusy(null); }
  };

  // New split.
  const blank = () => ({ description: '', total: '', category: expenseCats[0]?.name || categories[0]?.name || 'Other', date: todayKey(), people: ['You'], name: '', mode: 'even', custom: {} });
  const [form, setForm] = useState(false);
  const [draft, setDraft] = useState(blank);
  const total = parseFloat(draft.total) || 0;
  const shares = draft.mode === 'even' ? evenSplit(total, draft.people.length) : draft.people.map((n) => parseFloat(draft.custom[n]) || 0);
  const assigned = shares.reduce((s, v) => s + v, 0);
  const gap = Math.round((total - assigned) * 100) / 100;
  const nameTaken = draft.people.some((n) => n.toLowerCase() === draft.name.trim().toLowerCase());
  const addPerson = () => {
    const name = draft.name.trim();
    if (!name || nameTaken) return;
    setDraft({ ...draft, people: [...draft.people, name], name: '' });
  };
  const dropPerson = (name) => {
    const custom = { ...draft.custom }; delete custom[name];
    setDraft({ ...draft, people: draft.people.filter((n) => n !== name), custom });
  };
  let problem = '';
  if (!draft.description.trim()) problem = 'Add a description.';
  else if (!(total > 0)) problem = 'Enter the total amount.';
  else if (draft.people.length < 2) problem = 'Add at least one other person.';
  else if (Math.abs(gap) >= 0.01) problem = gap > 0 ? `${m(gap)} of the total isn't assigned yet.` : `Shares are ${m(-gap)} more than the total.`;
  const create = async (e) => {
    e.preventDefault();
    if (problem || busy) return;
    setBusy('form'); setError('');
    try {
      await addSharedExpense({
        description: draft.description.trim(),
        totalAmount: total,
        category: draft.category,
        date: isoFromDay(draft.date),
        participants: draft.people.map((name, i) => ({ name, amount: shares[i], paid: name === 'You' })),
      });
      say('Split created', `${draft.description.trim()} · ${draft.people.length} people`);
      setDraft(blank()); setForm(false);
    } catch (err) {
      console.error('Spentro: shared expense create failed', err);
      setError("Couldn't save the split. Check your connection and try again.");
    } finally { setBusy(null); }
  };

  return (
    <>
      <div className="sp-topbar">
        <BackLink to="/menu" label="Back to all features" />
        <button type="button" className="sp-btn sp-btn-dark sp-btn-sm" onClick={() => { setForm(!form); setError(''); }} aria-expanded={form} style={{ height: 46 }}>
          {form ? 'Close' : <><Ico d={P.plus} size={16} stroke={2.4} />New split</>}
        </button>
      </div>
      <header className="sp-rise" style={{ padding: '10px 24px 0', fontFamily: 'var(--sp-display)', letterSpacing: '-0.025em' }}>
        <h1 style={{ margin: 0, fontSize: 34, fontWeight: 600 }}>Shared</h1>
        <p style={{ margin: 0, fontSize: 20, color: '#6B807C' }}>{owed > 0 ? `${ms(owed)} to collect` : rows.length ? 'All settled' : 'Split bills with people'}</p>
      </header>

      {form && (
        <form className="sp-card sp-rise" aria-label="New split" onSubmit={create} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <h2 className="sp-h2">New split</h2>
          <label className="sp-field">Description<input className="sp-input" type="text" autoFocus maxLength={60} placeholder="Dinner, trip, rent" value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} /></label>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
            <label className="sp-field">Total<input className="sp-input" type="text" inputMode="decimal" placeholder="4800" value={draft.total} onChange={(e) => setDraft({ ...draft, total: clean(e.target.value) })} /></label>
            <label className="sp-field">Date<input className="sp-input" type="date" value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value || todayKey() })} style={{ paddingRight: 8 }} /></label>
          </div>
          <label className="sp-field">Category
            <select className="sp-input" value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value })}>
              {(expenseCats.length ? expenseCats : categories).map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
            </select>
          </label>
          <div className="sp-field">People
            <div style={{ display: 'flex', gap: 8 }}>
              <input className="sp-input" type="text" maxLength={40} placeholder="Add a name" aria-label="Name to add" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addPerson(); } }} />
              <button type="button" className="sp-btn sp-btn-soft" onClick={addPerson} disabled={!draft.name.trim() || nameTaken} style={{ flex: 'none', padding: '0 18px' }}>Add</button>
            </div>
            {nameTaken && draft.name.trim() && <span className="sp-help" style={{ color: '#9F3412' }}>That name is already in this split.</span>}
          </div>
          <Seg label="How to split" value={draft.mode} onChange={(v) => setDraft({ ...draft, mode: v, custom: v === 'custom' ? Object.fromEntries(draft.people.map((n, i) => [n, shares[i] ? String(shares[i]) : ''])) : draft.custom })} options={[{ id: 'even', label: 'Split evenly' }, { id: 'custom', label: 'Custom amounts' }]} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {draft.people.map((name, i) => (
              <div key={name} style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 52 }}>
                <span aria-hidden="true" style={{ flex: 'none', width: 36, height: 36, borderRadius: 999, background: AVATAR[i % AVATAR.length], color: '#FFFFFF', fontSize: 14, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{name.slice(0, 1).toUpperCase()}</span>
                <span style={{ flex: 1, minWidth: 0, fontSize: 14, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}{name === 'You' ? <span style={{ fontWeight: 400, color: '#526663' }}> · paid the bill</span> : ''}</span>
                {draft.mode === 'even'
                  ? <strong style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{m(shares[i] || 0)}</strong>
                  : <input className="sp-input" type="text" inputMode="decimal" aria-label={`${name}'s share`} placeholder="0" value={draft.custom[name] ?? ''} onChange={(e) => setDraft({ ...draft, custom: { ...draft.custom, [name]: clean(e.target.value) } })} style={{ width: 112, height: 44, textAlign: 'right' }} />}
                {name !== 'You' && (
                  <button type="button" onClick={() => dropPerson(name)} aria-label={`Remove ${name}`} style={{ flex: 'none', width: 40, height: 40, borderRadius: 999, background: '#F3F7F6', color: '#526663', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Ico d={P.close} size={14} stroke={2.4} /></button>
                )}
              </div>
            ))}
          </div>
          {problem && (draft.description || draft.total || draft.people.length > 1) && <p className="sp-help" style={{ margin: 0, color: problem.includes('assigned') || problem.includes('more than') ? '#9F3412' : '#526663' }}>{problem}</p>}
          {error && <Note tone="error">{error}</Note>}
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="sp-btn sp-btn-ghost" onClick={() => { setForm(false); setError(''); }}>Cancel</button>
            <button type="submit" className="sp-btn sp-btn-dark" disabled={!!problem || busy === 'form'} style={{ flex: 1 }}>{busy === 'form' ? 'Creating…' : 'Create split'}</button>
          </div>
        </form>
      )}
      {!form && error && <Note tone="error" style={{ margin: '14px 16px 0' }}>{error}</Note>}

      {rows.length > 0 && (
        <section className="sp-hero sp-rise sp-d1" aria-label="Shared summary">
          <img className="sp-wave" src={WAVE} alt="" />
          <div style={{ padding: '0 12px' }}>
            <div style={{ fontSize: 12, color: '#C6EEE4' }}>Owed to you</div>
            <div style={{ fontFamily: 'var(--sp-display)', fontSize: 46, lineHeight: 1.1, fontWeight: 600, letterSpacing: '-0.04em', whiteSpace: 'nowrap' }}>{ms(owed)}</div>
            <div style={{ fontSize: 12, color: '#C6EEE4' }}>{owers ? `From ${owers} ${owers === 1 ? 'person' : 'people'}` : 'Everyone has paid you back'}</div>
          </div>
          <div className="sp-tiles" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
            <div className="sp-tile"><div className="sp-k">Open splits</div><strong style={{ fontSize: 17 }}>{openCount}</strong></div>
            <div className="sp-tile"><div className="sp-k">Settled</div><strong style={{ fontSize: 17, color: '#0B7A5C' }}>{settledCount}</strong></div>
          </div>
        </section>
      )}

      {rows.length === 0 && !form && (
        <div className="sp-card sp-empty sp-rise sp-d1">
          <span className="sp-ic" style={{ width: 64, height: 64, background: '#E2F5F0', color: '#0F766E' }}><Ico d={P.people} size={28} /></span>
          <strong style={{ fontSize: 17, fontWeight: 600 }}>No shared expenses yet</strong>
          <span style={{ fontSize: 13, color: '#526663', lineHeight: 1.5 }}>Split a bill to keep track of who has paid you back.</span>
          <button type="button" className="sp-btn sp-btn-dark" onClick={() => setForm(true)} style={{ marginTop: 6 }}>New split</button>
        </div>
      )}

      <section className="sp-stagger" style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '14px 16px 0' }}>
        {rows.map((r) => {
          const look = catLook(r.category, categories);
          const you = r.people.find(isYou);
          const pct = r.people.length ? (r.paid / r.people.length) * 100 : 0;
          return (
            <article key={r.id} aria-label={r.description} style={{ position: 'relative', overflow: 'hidden', padding: 16, borderRadius: 26, background: '#FFFFFF', border: '1px solid #DCE8E5', display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
                <span className="sp-ic" style={{ width: 42, height: 42, fontSize: 19, background: look.tint, color: look.ink }}>{look.emoji || <Ico d={look.d} size={19} />}</span>
                <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <strong style={{ fontSize: 16, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.description}</strong>
                  <span style={{ fontSize: 12, color: '#526663' }}>{[r.when ? format(r.when, 'd MMM') : null, r.category, `${r.people.length} people`].filter(Boolean).join(' · ')}</span>
                </div>
                <div style={{ textAlign: 'right', flex: 'none' }}>
                  <strong className="sp-money" style={{ display: 'block', fontSize: 17, fontWeight: 700, whiteSpace: 'nowrap' }}>{ms(r.totalAmount)}</strong>
                  {you && <span style={{ fontSize: 11, color: '#526663', whiteSpace: 'nowrap' }}>Your share {ms(you.amount)}</span>}
                </div>
              </div>
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#526663', marginBottom: 6 }}>
                  <span>{r.paid} of {r.people.length} paid</span>
                  <span style={{ fontWeight: 600, color: r.settled ? '#0B7A5C' : '#0A1F1C' }}>{r.settled ? 'Settled' : `${ms(r.toCollect)} to collect`}</span>
                </div>
                <div className="sp-track" role="img" aria-label={`${r.paid} of ${r.people.length} people paid`}><span style={{ width: `${pct}%`, background: '#0D9488' }} /></div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                {r.people.map((p, i) => (
                  <div key={`${p.name}-${i}`} style={{ minHeight: 56, display: 'flex', alignItems: 'center', gap: 10, borderTop: '1px solid #EEF4F2' }}>
                    <span aria-hidden="true" style={{ flex: 'none', width: 34, height: 34, borderRadius: 999, background: AVATAR[i % AVATAR.length], color: '#FFFFFF', fontSize: 13, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{String(p.name || '?').slice(0, 1).toUpperCase()}</span>
                    <span style={{ flex: 1, minWidth: 0, fontSize: 14, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</span>
                    <span style={{ fontSize: 14, fontWeight: 600, whiteSpace: 'nowrap' }}>{ms(p.amount)}</span>
                    {p.paid
                      ? <span className="sp-badge" style={{ minWidth: 96, justifyContent: 'center', height: 40, background: '#E2F5F0', color: '#075E46' }}><Ico d={P.check} size={13} stroke={3} />Paid</span>
                      : <button type="button" className="sp-btn sp-btn-ghost sp-btn-sm" disabled={busy === `${r.id}-${i}`} onClick={() => settle(r, i)} aria-label={`Mark ${p.name} paid for ${r.description}`} style={{ minWidth: 96, height: 40, padding: '0 14px' }}>{busy === `${r.id}-${i}` ? 'Saving…' : 'Mark paid'}</button>}
                  </div>
                ))}
              </div>
              {r.settled && (
                <div style={{ minHeight: 44, padding: '0 14px', borderRadius: 16, background: '#E2F5F0', color: '#075E46', display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600 }}>
                  <Ico d={P.check} size={16} stroke={2.8} />Everyone has paid
                </div>
              )}
              <button type="button" onClick={() => setConfirm(r.id)} style={{ alignSelf: 'flex-end', minHeight: 40, padding: '0 6px', fontSize: 12, fontWeight: 600, color: '#526663', display: 'flex', alignItems: 'center', gap: 6 }} aria-label={`Delete ${r.description}`}>
                <Ico d={P.trash} size={14} stroke={2.2} />Delete split
              </button>
              {confirm === r.id && (
                <div className="sp-pop" role="alertdialog" aria-label={`Delete ${r.description}?`} style={{ position: 'absolute', inset: 0, padding: 20, background: 'rgba(4,31,27,.95)', color: '#FFFFFF', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 12 }}>
                  <strong style={{ fontSize: 16 }}>Delete {r.description}?</strong>
                  <span style={{ fontSize: 13, color: '#C6EEE4' }}>The split and who has paid are removed. Your entries aren't affected. This can't be undone.</span>
                  <span style={{ display: 'flex', gap: 8 }}>
                    <button type="button" className="sp-btn" autoFocus onClick={() => setConfirm(null)} style={{ flex: 1, background: '#FFFFFF', color: '#0A1F1C' }}>Keep</button>
                    <button type="button" className="sp-btn" disabled={busy === r.id} onClick={() => remove(r)} style={{ flex: 1, background: '#C2410C', color: '#FFFFFF' }}>{busy === r.id ? 'Deleting…' : 'Delete'}</button>
                  </span>
                </div>
              )}
            </article>
          );
        })}
      </section>
      <div className="sp-spacer" />
      {toast && <Toast key={toast.at} title={toast.title} detail={toast.detail} action={toast.undo ? 'Undo' : undefined} onAction={toast.undo} />}
    </>
  );
}
