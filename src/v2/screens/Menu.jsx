import React, { useState } from 'react';
import { format } from 'date-fns';
import { useApp } from '../../hooks/useAppContext';
import { logOut } from '../../lib/firebase.auth';
import { Link } from '../router';
import { Ico, WAVE } from '../ui/kit';
import { P } from '../ui/icons';
import { toDate } from '../lib/finance';
import { InstallEntry } from '../ui/install';

// Every feature of the app, grouped the way the classic sidebar groups them.

const CORE = [
  ['Home', '/', P.home],
  ['Add', '/add', P.plus],
  ['History', '/history', P.history],
  ['Categories', '/categories', P.pie],
  ['Trends', '/trends', P.trend],
  ['Budget', '/budget', P.target],
];
const SMART = [
  ['AI insights', '/insights', P.sparkle, 'Powered by Gemini'],
  ['Smart budget', '/smart-budget', P.bars, 'Suggested limits'],
  ['Forecast', '/forecast', P.forecast, 'Savings and month outlook'],
  ['After card bills', '/payday', P.card, 'What your pay leaves'],
  ['Goals', '/goals', P.flag, 'Savings targets'],
];
const TOOLS = [
  ['Wallets and cards', '/wallets', P.wallet, 'Balances, limits and bills'],
  ['EMI loans', '/emi', P.emi, 'Schedules and charges'],
  ['Receipts', '/scanner', P.scan, 'Add from a photo'],
  ['Recurring', '/recurring', P.repeat, 'Bills, subscriptions and income'],
  ['Tags', '/tags', P.tag, 'Merge, rename and tidy'],
  ['Shared expenses', '/shared', P.people, 'Split and settle'],
  ['Tax estimator', '/tax', P.tax, 'Yearly estimate'],
  ['Reports', '/reports', P.report, 'Monthly PDF and CSV'],
];

export default function Menu() {
  const { user, userData, notifications = [] } = useApp();
  const [askOut, setAskOut] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState('');

  const name = (user?.displayName || userData?.name || '').trim() || 'Your account';
  const email = user?.email || userData?.email || '';
  const since = toDate(userData?.createdAt || user?.metadata?.creationTime);
  const initial = (name !== 'Your account' ? name : email || 'U')[0].toUpperCase();
  const unread = notifications.filter((n) => !n.read).length;
  const count = CORE.length + SMART.length + TOOLS.length;

  const signOut = async () => {
    setLeaving(true);
    setError('');
    try {
      await logOut();
      window.location.replace('/');
    } catch (err) {
      console.error('Spentro: sign out failed', err);
      setError("Couldn't log out. Check your connection and try again.");
      setLeaving(false);
    }
  };

  return (
    <>
      <header className="sp-rise" style={{ padding: '30px 24px 0', fontFamily: 'var(--sp-display)', letterSpacing: '-0.025em' }}>
        <h1 style={{ margin: 0, fontSize: 34, fontWeight: 600 }}>Everything</h1>
        <p style={{ margin: 0, fontSize: 20, color: '#6B807C' }}>{count} tools{unread ? ` · ${unread} unread alert${unread === 1 ? '' : 's'}` : ''}</p>
      </header>

      <Link to="/profile" className="sp-rise sp-d1" style={{ margin: '20px 16px 0', padding: 14, borderRadius: 30, border: '1px solid #DCE8E5', background: '#FFFFFF', color: '#0A1F1C', display: 'flex', alignItems: 'center', gap: 14, boxShadow: '0 20px 32px -26px rgba(5,46,41,.55)' }}>
        <span style={{ flex: 'none', width: 58, height: 58, borderRadius: 20, overflow: 'hidden', background: 'linear-gradient(145deg,#2DD4BF,#0B4F46)', color: '#FFFFFF', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 22, fontWeight: 700 }}>
          {user?.photoURL ? <img src={user.photoURL} alt="" referrerPolicy="no-referrer" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : initial}
        </span>
        <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
          <strong style={{ fontSize: 17, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</strong>
          <span style={{ fontSize: 12, color: '#526663', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{[email, since && `member since ${format(since, 'MMM yyyy')}`].filter(Boolean).join(' · ')}</span>
        </span>
        <Ico d={P.chevron} size={18} stroke={2.2} />
      </Link>

      <section style={{ padding: '28px 16px 0' }}>
        <h2 style={{ margin: '0 8px 12px', fontSize: 13, fontWeight: 600, color: '#526663' }}>Core</h2>
        <div className="sp-stagger" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
          {CORE.map(([label, to, d]) => (
            <Link key={to} to={to} style={{ height: 104, borderRadius: 26, background: 'linear-gradient(180deg,#FFFFFF,#F1F7F5)', border: '1px solid #DCE8E5', boxShadow: 'inset 0 1px 0 #FFFFFF, 0 18px 26px -22px rgba(5,46,41,.55)', color: '#0A1F1C', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
              <span style={{ width: 40, height: 40, borderRadius: 999, background: '#0B3F38', color: '#8CF3DA', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Ico d={d} size={20} /></span>
              <span style={{ fontSize: 12, fontWeight: 600 }}>{label}</span>
            </Link>
          ))}
        </div>
      </section>

      <section className="sp-rise sp-d3" style={{ margin: '24px 8px 0', position: 'relative', overflow: 'hidden', borderRadius: 36, background: 'radial-gradient(120% 100% at 100% 0%,#4FE0C6 0%,#0F7F70 30%,#08433B 62%,#041F1B 100%)', padding: '22px 12px 12px' }}>
        <img className="sp-wave" src={WAVE} alt="" style={{ opacity: 0.55 }} />
        <h2 style={{ position: 'relative', margin: '0 12px', fontFamily: 'var(--sp-display)', fontSize: 21, fontWeight: 600, color: '#FFFFFF' }}>Intelligence</h2>
        <p style={{ position: 'relative', margin: '3px 12px 16px', fontSize: 13, color: '#C6EEE4' }}>Let your history plan ahead</p>
        <div style={{ position: 'relative', display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
          {SMART.map(([label, to, d, sub]) => (
            <Link key={to} to={to} style={{ minHeight: 112, padding: 16, borderRadius: 24, background: '#FFFFFF', color: '#0A1F1C', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 10 }}>
              <Ico d={d} size={24} color="#0F766E" />
              <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <strong style={{ fontSize: 14, fontWeight: 600 }}>{label}</strong>
                <span style={{ fontSize: 11, color: '#526663' }}>{sub}</span>
              </span>
            </Link>
          ))}
        </div>
      </section>

      <section style={{ padding: '28px 16px 0' }}>
        <h2 style={{ margin: '0 8px 12px', fontSize: 13, fontWeight: 600, color: '#526663' }}>Tools</h2>
        <div style={{ borderRadius: 30, background: '#FFFFFF', border: '1px solid #DCE8E5', padding: '4px 14px' }}>
          {TOOLS.map(([label, to, d, sub], i) => (
            <Link key={to} to={to} style={{ display: 'flex', alignItems: 'center', gap: 14, minHeight: 66, borderBottom: i === TOOLS.length - 1 ? 0 : '1px solid #EDF3F1', color: '#0A1F1C' }}>
              <span style={{ width: 42, height: 42, flex: 'none', borderRadius: 999, background: '#E7F5F1', color: '#0B5A4F', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Ico d={d} size={20} /></span>
              <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                <strong style={{ fontSize: 14, fontWeight: 600 }}>{label}</strong>
                <span style={{ fontSize: 12, color: '#526663' }}>{sub}</span>
              </span>
              <Ico d={P.chevron} size={16} stroke={2.2} color="#526663" />
            </Link>
          ))}
        </div>
      </section>

      <div style={{ padding: '20px 16px 0' }}><InstallEntry /></div>

      <section style={{ padding: '28px 16px 0' }}>
        <h2 style={{ margin: '0 8px 12px', fontSize: 13, fontWeight: 600, color: '#526663' }}>Account</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
          {[['Notifications', '/notifications', P.bell], ['Profile', '/profile', P.user], ['Settings', '/settings', P.sliders]].map(([label, to, d]) => (
            <Link key={to} to={to} aria-label={to === '/notifications' && unread ? `Notifications, ${unread} unread` : label} style={{ position: 'relative', height: 84, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 24, border: '1px solid #DCE8E5', background: '#FFFFFF', color: '#0A1F1C', fontSize: 12, fontWeight: 600 }}>
              <Ico d={d} size={20} color="#0B5A4F" />
              {label}
              {to === '/notifications' && unread > 0 && <span className="sp-pop" style={{ position: 'absolute', top: 10, right: 12, minWidth: 20, height: 20, padding: '0 5px', borderRadius: 10, background: '#C2410C', color: '#FFFFFF', fontSize: 11, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{unread > 9 ? '9+' : unread}</span>}
            </Link>
          ))}
        </div>
        <div style={{ marginTop: 8, display: 'flex', gap: 8 }}>
          <a href="/classic" style={{ flex: 1, minWidth: 0, height: 56, padding: '0 18px', borderRadius: 999, border: '1px solid #DCE8E5', background: '#FFFFFF', color: '#0A1F1C', fontSize: 13, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>Classic layout</span>
            <Ico d={P.arrowUpRight} size={16} stroke={2.2} color="#526663" />
          </a>
          <button type="button" className="sp-btn sp-btn-danger" onClick={() => setAskOut(true)} style={{ height: 56, padding: '0 24px' }}>Log out</button>
        </div>
        {askOut && (
          <div className="sp-pop" role="alertdialog" aria-label="Log out of Spentro?" style={{ marginTop: 10, padding: 18, borderRadius: 28, background: '#0A1F1C', color: '#FFFFFF', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <strong style={{ fontSize: 16, fontWeight: 600 }}>Log out of Spentro?</strong>
            <span style={{ fontSize: 13, color: '#9FC9BF' }}>Your data stays saved to your account. Sign in again to pick up where you left off.</span>
            {error && <span role="alert" style={{ fontSize: 13, fontWeight: 600, color: '#FDBA9C' }}>{error}</span>}
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="sp-btn" onClick={() => setAskOut(false)} disabled={leaving} style={{ flex: 1, background: '#FFFFFF', color: '#0A1F1C' }}>Stay</button>
              <button type="button" className="sp-btn" onClick={signOut} disabled={leaving} style={{ flex: 1, background: '#C2410C', color: '#FFFFFF' }}>{leaving ? 'Logging out…' : 'Log out'}</button>
            </div>
          </div>
        )}
      </section>

      <div className="sp-spacer" />
    </>
  );
}
