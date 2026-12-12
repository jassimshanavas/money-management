import React, { useState } from 'react';
import { signUp, signIn, signInWithGoogle, resetPassword } from '../../lib/firebase.auth';
import { initializeUserData, getUserData } from '../../lib/firebase.userData';
import { Brand } from '../ui/chrome';
import { Ico, Seg, WAVE } from '../ui/kit';
import { InstallEntry } from '../ui/install';
import { P } from '../ui/icons';

const FEATURES = [
  ['Smart dashboard', 'Visual insights at a glance'], ['Budget tracking', 'Set limits, watch spending'],
  ['AI insights', 'Spending recommendations'], ['Multi-wallet', 'Every account together'],
  ['Card bills and EMI', 'Statements, dues and instalments'], ['Shared expenses', 'Split bills with friends'],
  ['Forecasting', 'See next month early'], ['Reports', 'Detailed monthly PDFs'],
];
const BENEFITS = ['Track income and expenses easily', 'Set and reach savings goals', 'Budget suggestions from your spending', 'Sync across devices', 'Secure cloud backup', 'Export to PDF and CSV'];

function friendly(err) {
  const code = (err && err.code) || '';
  if (/invalid-credential|wrong-password|user-not-found/.test(code)) return "That email and password don't match. Check them and try again.";
  if (/email-already-in-use/.test(code)) return 'An account already uses this email. Choose Sign in instead.';
  if (/weak-password/.test(code)) return 'Use a password with at least 6 characters.';
  if (/invalid-email/.test(code)) return 'Enter a valid email address.';
  if (/too-many-requests/.test(code)) return 'Too many attempts. Wait a minute, then try again.';
  if (/network-request-failed/.test(code)) return "You're offline. Check your connection and try again.";
  if (/popup-closed-by-user|cancelled-popup-request/.test(code)) return '';
  return (err && err.message) || 'Something went wrong. Try again.';
}

export default function Welcome() {
  const [mode, setMode] = useState('welcome');
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const up = mode === 'signup';
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setError(''); setNote(''); setBusy(true);
    try {
      if (up) {
        const user = await signUp(form.email, form.password, form.name);
        try { await initializeUserData(user.uid, { email: user.email, name: form.name, displayName: form.name }); } catch { /* the data provider retries */ }
      } else {
        await signIn(form.email, form.password);
      }
    } catch (err) {
      setError(friendly(err));
    } finally {
      setBusy(false);
    }
  };

  const google = async () => {
    setError(''); setNote(''); setBusy(true);
    try {
      const user = await signInWithGoogle();
      try {
        const existing = await getUserData(user.uid);
        if (!existing) await initializeUserData(user.uid, { email: user.email || '', name: user.displayName || '', displayName: user.displayName || '' });
      } catch { /* the data provider retries */ }
    } catch (err) {
      setError(friendly(err));
    } finally {
      setBusy(false);
    }
  };

  const forgot = async () => {
    setError(''); setNote('');
    if (!form.email) { setError('Enter your email above, then choose Forgot password.'); return; }
    try { await resetPassword(form.email); setNote('Check your email for a link to reset your password.'); }
    catch (err) { setError(friendly(err)); }
  };

  if (mode === 'welcome') {
    return (
      <div className="sp-app">
        <div className="sp-screen" style={{ paddingBottom: 24 }}>
          <section style={{ margin: 8, minHeight: 560, position: 'relative', overflow: 'hidden', borderRadius: 40, background: 'radial-gradient(130% 80% at 90% 0%,#6FF0D8 0%,#128F7E 30%,#0A4A42 60%,#031B17 100%)', color: '#FFFFFF' }}>
            <img className="sp-wave" src={WAVE} alt="" style={{ inset: 'auto', left: 0, top: 40, height: 320, opacity: 1 }} />
            <div style={{ position: 'absolute', left: 24, top: 24 }}><Brand light /></div>
            <div className="sp-stagger" style={{ position: 'absolute', left: 26, right: 26, bottom: 26, display: 'flex', flexDirection: 'column', gap: 14 }}>
              <h1 style={{ margin: 0, fontFamily: 'var(--sp-display)', fontSize: 52, lineHeight: 1.02, fontWeight: 600, letterSpacing: '-0.04em' }}>Spend like<br />a pro.</h1>
              <p style={{ margin: 0, fontSize: 15, lineHeight: 1.55, color: '#D2F3EB' }}>Track expenses, set budgets, reach goals and understand every card bill and EMI in one place.</p>
              <button type="button" onClick={() => setMode('signup')} style={{ height: 60, padding: '0 8px 0 24px', borderRadius: 999, background: '#FFFFFF', color: '#0A1F1C', fontSize: 16, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                Get started free
                <span style={{ width: 46, height: 46, borderRadius: 999, background: '#0B3F38', color: '#8CF3DA', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Ico d={P.arrow} size={20} stroke={2.4} /></span>
              </button>
              <button type="button" onClick={() => setMode('signin')} style={{ height: 46, border: '1px solid rgba(255,255,255,.3)', borderRadius: 999, background: 'rgba(255,255,255,.08)', color: '#FFFFFF', fontSize: 14, fontWeight: 500 }}>I already have an account</button>
            </div>
          </section>
          <div style={{ display: 'flex', justifyContent: 'center', gap: 16, padding: '14px 12px 0', fontSize: 12, fontWeight: 500, color: '#37524E', flexWrap: 'wrap' }}><span>Secure and encrypted</span><span>Syncs across devices</span><span>Free to use</span></div>
          <div style={{ display: 'flex', justifyContent: 'center', paddingTop: 14 }}><InstallEntry variant="link" /></div>
          <section style={{ padding: '32px 16px 0' }}>
            <h2 style={{ margin: '0 8px 14px', fontFamily: 'var(--sp-display)', fontSize: 26, fontWeight: 600, letterSpacing: '-0.025em' }}>What you get</h2>
            <div className="sp-stagger" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
              {FEATURES.map(([t, d]) => (
                <div key={t} style={{ padding: 16, borderRadius: 24, background: '#FFFFFF', border: '1px solid #DCE8E5', display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <span style={{ width: 10, height: 10, borderRadius: 3, transform: 'rotate(45deg)', background: '#14B8A6', marginBottom: 4 }} />
                  <strong style={{ fontSize: 14, fontWeight: 600 }}>{t}</strong>
                  <span style={{ fontSize: 12, lineHeight: 1.45, color: '#526663' }}>{d}</span>
                </div>
              ))}
            </div>
          </section>
          <section className="sp-card" style={{ marginTop: 24 }}>
            <h2 className="sp-h2" style={{ fontSize: 20, marginBottom: 12 }}>Why Spentro</h2>
            {BENEFITS.map((b) => (
              <div key={b} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '7px 0', fontSize: 13 }}><Ico d={P.check} size={18} stroke={2.6} color="#0F766E" />{b}</div>
            ))}
            <button type="button" className="sp-btn sp-btn-dark" onClick={() => setMode('signup')} style={{ marginTop: 14, width: '100%', height: 54 }}>Get started now</button>
            <p style={{ margin: '12px 0 0', textAlign: 'center', fontSize: 12, color: '#526663' }}>Free to use. No card needed.</p>
          </section>
        </div>
      </div>
    );
  }

  return (
    <div className="sp-app">
      <div className="sp-screen" style={{ paddingBottom: 24 }}>
        <section style={{ margin: '8px 8px 0', height: 300, position: 'relative', overflow: 'hidden', borderRadius: 40, background: 'radial-gradient(130% 90% at 90% 0%,#6FF0D8 0%,#128F7E 32%,#0A4A42 62%,#031B17 100%)', color: '#FFFFFF' }}>
          <img className="sp-wave" src={WAVE} alt="" style={{ opacity: .85 }} />
          <button type="button" onClick={() => { setMode('welcome'); setError(''); }} style={{ position: 'absolute', left: 18, top: 18, height: 44, padding: '0 16px', borderRadius: 999, border: '1px solid rgba(255,255,255,.3)', background: 'rgba(255,255,255,.14)', color: '#FFFFFF', fontSize: 13, fontWeight: 600 }}>Back to home</button>
          <div style={{ position: 'absolute', left: 26, bottom: 58, fontFamily: 'var(--sp-display)', letterSpacing: '-0.03em' }}>
            <div style={{ fontSize: 36, fontWeight: 600 }}>{up ? 'Create account' : 'Welcome back'}</div>
            <div style={{ fontSize: 20, color: '#BDEBE0' }}>{up ? 'Start spending smarter' : 'Pick up where you left off'}</div>
          </div>
        </section>
        <form onSubmit={submit} className="sp-rise sp-d1" style={{ position: 'relative', margin: '-34px 16px 0', padding: 22, borderRadius: 34, background: '#FFFFFF', boxShadow: '0 30px 44px -30px rgba(5,46,41,.6)', display: 'flex', flexDirection: 'column', gap: 14 }}>
          <Seg label="Sign in or sign up" value={mode} onChange={(m) => { setMode(m); setError(''); setNote(''); }} options={[{ id: 'signin', label: 'Sign in' }, { id: 'signup', label: 'Sign up' }]} style={{ background: '#EEF5F3', border: 0 }} />
          {up && <label className="sp-field sp-rise">Full name<input className="sp-input" type="text" autoComplete="name" required value={form.name} onChange={set('name')} placeholder="Your name" /></label>}
          <label className="sp-field">Email<input className="sp-input" type="email" autoComplete="email" required value={form.email} onChange={set('email')} placeholder="you@example.com" /></label>
          <label className="sp-field">Password<input className="sp-input" type="password" autoComplete={up ? 'new-password' : 'current-password'} required minLength={6} value={form.password} onChange={set('password')} placeholder="At least 6 characters" /></label>
          {!up && <button type="button" onClick={forgot} style={{ alignSelf: 'flex-end', minHeight: 36, fontSize: 13, fontWeight: 600, color: '#0F766E', marginTop: -6 }}>Forgot password?</button>}
          {error && <div className="sp-pop" role="alert" style={{ padding: '12px 14px', borderRadius: 16, background: '#FDEDE7', color: '#9F3412', fontSize: 13, fontWeight: 600 }}>{error}</div>}
          {note && <div className="sp-pop" role="status" style={{ padding: '12px 14px', borderRadius: 16, background: '#DDF3EC', color: '#075E46', fontSize: 13, fontWeight: 600 }}>{note}</div>}
          <button type="submit" disabled={busy} className="sp-btn" style={{ height: 58, background: 'linear-gradient(180deg,#0F5C51,#072F29)', color: '#FFFFFF', fontSize: 16, boxShadow: 'inset 0 1px 0 rgba(255,255,255,.2)' }}>
            {busy ? <Ico d="M12 3a9 9 0 1 0 9 9" size={18} stroke={2.6} className="sp-spinning" /> : null}{up ? 'Create account' : 'Sign in'}
          </button>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, fontSize: 11, fontWeight: 600, color: '#526663' }}><span style={{ flex: 1, height: 1, background: '#DCE8E5' }} />OR<span style={{ flex: 1, height: 1, background: '#DCE8E5' }} /></div>
          <button type="button" onClick={google} disabled={busy} className="sp-btn sp-btn-ghost" style={{ height: 54 }}>Continue with Google</button>
          <p style={{ margin: 0, textAlign: 'center', fontSize: 12, color: '#526663' }}>{up ? 'Already have an account? Choose Sign in above.' : 'New here? Choose Sign up to get started.'}</p>
        </form>
        <p style={{ margin: '18px 24px 0', textAlign: 'center', fontSize: 12, color: '#526663' }}>Prefer the original look? <a href="/classic">Open the classic layout</a></p>
      </div>
    </div>
  );
}
