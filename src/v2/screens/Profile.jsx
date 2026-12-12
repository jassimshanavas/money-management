import React, { useEffect, useRef, useState } from 'react';
import { format } from 'date-fns';
import { useApp } from '../../hooks/useAppContext';
import { logOut } from '../../lib/firebase.auth';
import { BackLink, Ico, Note, Toast, WAVE } from '../ui/kit';
import { P } from '../ui/icons';
import { Link } from '../router';
import { toDate } from '../lib/finance';
import { saveProfileName, initialsOf, signInMethod } from '../lib/account';

// Your account, as in the classic Profile screen: name, email, member since,
// account statistics and details, and log out. The name is saved to your
// record and your sign-in profile. Email is shown but not edited: the classic
// screen only changed a stored copy, never the email you sign in with.

export default function Profile() {
  const app = useApp();
  const { user, userData, transactions = [], wallets = [], dispatch } = app;
  // Sample data in development swaps in its own save so nothing reaches Firebase.
  const saveName = app.saveProfileName || saveProfileName;

  const name = (user?.displayName || userData?.name || '').trim();
  const email = user?.email || userData?.email || '';
  const since = toDate(userData?.createdAt || user?.metadata?.creationTime);

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [askOut, setAskOut] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [toast, setToast] = useState(null);
  const timers = useRef([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const later = (fn, ms) => timers.current.push(setTimeout(fn, ms));

  const trimmed = draft.replace(/\s+/g, ' ').trim();
  const save = async (e) => {
    e.preventDefault();
    if (!trimmed || busy || !user) return;
    if (trimmed === name) { setEditing(false); return; }
    setBusy(true); setError('');
    try {
      await saveName(user.uid, trimmed);
      // Show the new name everywhere straight away, without reloading the app.
      if (typeof dispatch === 'function') dispatch({ type: 'SET_USER_DATA', payload: { ...(userData || {}), name: trimmed } });
      setEditing(false);
      setToast({ title: 'Name saved', detail: trimmed, at: Date.now() });
      later(() => setToast(null), 4000);
    } catch (err) {
      console.error('Spentro: profile save failed', err);
      setError("Couldn't save your name. Check your connection and try again.");
    } finally { setBusy(false); }
  };

  const copyId = async () => {
    try {
      await navigator.clipboard.writeText(user.uid);
      setCopied(true);
      later(() => setCopied(false), 2000);
    } catch {
      const el = document.getElementById('sp-user-id');
      if (el) { const r = document.createRange(); r.selectNodeContents(el); const s = window.getSelection(); s.removeAllRanges(); s.addRange(r); }
    }
  };

  const signOut = async () => {
    setLeaving(true); setError('');
    try {
      await logOut();
      window.location.replace('/');
    } catch (err) {
      console.error('Spentro: sign out failed', err);
      setError("Couldn't log out. Check your connection and try again.");
      setLeaving(false);
    }
  };

  if (!user) return null;
  const details = [
    ['Sign-in email', email || 'Not set', P.mail],
    ['Signed in with', signInMethod(user), P.lock],
    ...(since ? [['Account created', format(since, 'd MMM yyyy, h:mm a'), P.calendar]] : []),
  ];

  return (
    <>
      <div className="sp-topbar">
        <BackLink to="/menu" label="Back to all features" />
        <Link to="/settings" className="sp-round" aria-label="Settings"><Ico d={P.sliders} size={18} stroke={2.2} /></Link>
      </div>

      <section className="sp-hero sp-rise" aria-label="Your profile" style={{ marginTop: 14, padding: '26px 12px 12px' }}>
        <img className="sp-wave" src={WAVE} alt="" />
        <div style={{ padding: '0 12px', display: 'flex', alignItems: 'center', gap: 16 }}>
          <span style={{ flex: 'none', width: 84, height: 84, borderRadius: 28, overflow: 'hidden', background: 'linear-gradient(145deg,#2DD4BF,#0B4F46)', border: '2px solid rgba(255,255,255,.35)', color: '#FFFFFF', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 30, fontWeight: 700 }}>
            {user.photoURL ? <img src={user.photoURL} alt="" referrerPolicy="no-referrer" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : initialsOf(name || email)}
          </span>
          <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
            <h1 style={{ margin: 0, fontFamily: 'var(--sp-display)', fontSize: 26, fontWeight: 600, letterSpacing: '-0.02em', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name || 'Add your name'}</h1>
            <span style={{ fontSize: 13, color: '#C6EEE4', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{email}</span>
            {since && <span style={{ fontSize: 12, color: '#9FD9CB' }}>Member since {format(since, 'MMM yyyy')}</span>}
          </div>
        </div>
        <div className="sp-tiles" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
          <div className="sp-tile"><div className="sp-k">Entries</div><strong style={{ fontSize: 17 }}>{transactions.length.toLocaleString('en-US')}</strong></div>
          <div className="sp-tile"><div className="sp-k">Wallets</div><strong style={{ fontSize: 17 }}>{wallets.length}</strong></div>
          <div className="sp-tile"><div className="sp-k">Member since</div><strong style={{ fontSize: 15, whiteSpace: 'nowrap' }}>{since ? format(since, 'MMM yyyy') : 'Recently'}</strong></div>
        </div>
      </section>

      <section className="sp-card sp-rise sp-d1" aria-label="Name" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {editing ? (
          <form onSubmit={save} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <label className="sp-field">Full name
              <input className="sp-input" type="text" autoFocus maxLength={60} autoComplete="name" placeholder="Your name" value={draft} onChange={(e) => setDraft(e.target.value)} />
            </label>
            {error && <Note tone="error">{error}</Note>}
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="sp-btn sp-btn-ghost" disabled={busy} onClick={() => { setEditing(false); setDraft(name); setError(''); }}>Cancel</button>
              <button type="submit" className="sp-btn sp-btn-dark" disabled={!trimmed || busy} style={{ flex: 1 }}>{busy ? 'Saving…' : 'Save name'}</button>
            </div>
          </form>
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span className="sp-ic" style={{ width: 44, height: 44, background: '#E2F5F0', color: '#0F766E' }}><Ico d={P.user} size={20} /></span>
            <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}>
              <span className="sp-k">Full name</span>
              <strong style={{ fontSize: 15, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name || 'Not set'}</strong>
            </span>
            <button type="button" className="sp-btn sp-btn-ghost sp-btn-sm" onClick={() => { setDraft(name); setEditing(true); setError(''); }} style={{ height: 44 }}>
              <Ico d={P.pencil} size={15} stroke={2.2} />Edit
            </button>
          </div>
        )}
      </section>

      <section className="sp-card sp-rise sp-d1" aria-label="Account details">
        <h2 className="sp-h2">Account details</h2>
        <div style={{ marginTop: 6, display: 'flex', flexDirection: 'column' }}>
          {details.map(([label, value, d]) => (
            <div key={label} style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 60, borderBottom: '1px solid #EDF3F1' }}>
              <span style={{ flex: 'none', width: 36, height: 36, borderRadius: 999, background: '#F3F7F6', color: '#526663', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Ico d={d} size={16} /></span>
              <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}>
                <span className="sp-k">{label}</span>
                <span style={{ fontSize: 14, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{value}</span>
              </span>
            </div>
          ))}
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 64 }}>
            <span style={{ flex: 'none', width: 36, height: 36, borderRadius: 999, background: '#F3F7F6', color: '#526663', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Ico d={P.tag} size={16} /></span>
            <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}>
              <span className="sp-k">User ID</span>
              <code id="sp-user-id" style={{ fontSize: 12, color: '#0A1F1C', wordBreak: 'break-all' }}>{user.uid}</code>
            </span>
            <button type="button" className="sp-btn sp-btn-ghost sp-btn-sm" onClick={copyId} aria-label="Copy user ID" style={{ height: 40, minWidth: 84 }}>
              {copied ? <><Ico d={P.check} size={14} stroke={2.8} />Copied</> : 'Copy'}
            </button>
          </div>
        </div>
        <p className="sp-help" style={{ margin: '8px 0 0' }}>Your sign-in email is managed by your {signInMethod(user) === 'Google' ? 'Google account' : 'sign-in'} and can’t be changed here.</p>
      </section>

      <section style={{ padding: '14px 16px 0' }}>
        {!askOut ? (
          <button type="button" className="sp-btn sp-btn-danger" onClick={() => setAskOut(true)} style={{ width: '100%' }}>
            <Ico d={P.logout} size={18} />Log out
          </button>
        ) : (
          <div className="sp-pop" role="alertdialog" aria-label="Log out of Spentro?" style={{ padding: 18, borderRadius: 28, background: '#0A1F1C', color: '#FFFFFF', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <strong style={{ fontSize: 16, fontWeight: 600 }}>Log out of Spentro?</strong>
            <span style={{ fontSize: 13, color: '#9FC9BF' }}>Your data stays saved to your account. Sign in again to pick up where you left off.</span>
            {error && !editing && <span role="alert" style={{ fontSize: 13, fontWeight: 600, color: '#FDBA9C' }}>{error}</span>}
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="sp-btn" autoFocus onClick={() => setAskOut(false)} disabled={leaving} style={{ flex: 1, background: '#FFFFFF', color: '#0A1F1C' }}>Stay</button>
              <button type="button" className="sp-btn" onClick={signOut} disabled={leaving} style={{ flex: 1, background: '#C2410C', color: '#FFFFFF' }}>{leaving ? 'Logging out…' : 'Log out'}</button>
            </div>
          </div>
        )}
      </section>
      <div className="sp-spacer" />
      {toast && <Toast key={toast.at} title={toast.title} detail={toast.detail} />}
    </>
  );
}
