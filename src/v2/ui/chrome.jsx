import React from 'react';
import { Link, usePath } from '../router';
import { Mark } from './kit';

const item = (active) => ({
  width: 52, height: 52, borderRadius: 999, display: 'flex', alignItems: 'center', justifyContent: 'center',
  color: '#D8F6EE', background: active ? 'rgba(255,255,255,.16)' : 'transparent',
});

export function NavBar() {
  const path = usePath();
  const on = (p) => (p === '/' ? path === '/' : path.startsWith(p));
  const menuPaths = ['/menu', '/categories', '/budget', '/smart-budget', '/insights', '/forecast', '/goals', '/recurring', '/shared', '/scanner', '/tax', '/reports', '/notifications', '/profile', '/settings'];
  return (
    <div style={{ height: 104, padding: '12px 24px 20px', display: 'flex', alignItems: 'center' }}>
      <nav aria-label="Main" style={{ width: '100%', height: 72, padding: '0 10px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderRadius: 999, background: 'linear-gradient(180deg,#0C463E 0%,#052A25 100%)', boxShadow: 'inset 0 1px 0 rgba(255,255,255,.16), 0 24px 36px -18px rgba(5,42,37,.7)' }}>
        <Link to="/" aria-label="Home" aria-current={on('/') ? 'page' : undefined} style={item(on('/'))}>
          <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><path d="M10.600 3.300a2.200 2.200 0 0 1 2.800 0l6.200 5.100c.5.4.9 1.100.9 1.800V19a2 2 0 0 1-2 2h-3.200v-5a1.500 1.500 0 0 0-1.500-1.500h-3.600A1.500 1.500 0 0 0 8.700 16v5H5.500a2 2 0 0 1-2-2v-8.800c0-.7.3-1.400.9-1.800z" /></svg>
        </Link>
        <Link to="/trends" aria-label="Trends" aria-current={on('/trends') ? 'page' : undefined} style={item(on('/trends'))}>
          <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"><path d="M5 20v-7M12 20V5M19 20v-10" /></svg>
        </Link>
        <Link to="/add" aria-label="Add transaction" style={{ width: 62, height: 62, borderRadius: 999, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'linear-gradient(180deg,#FFFFFF,#E4F6F1)', boxShadow: '0 0 0 6px rgba(94,234,212,.18), 0 10px 20px -8px rgba(0,0,0,.45)' }}>
          <svg aria-hidden="true" width="30" height="30" viewBox="0 0 30 30"><rect x="6" y="6" width="18" height="18" rx="5" transform="rotate(45 15 15)" fill="#0B3F38" /><path d="M15 10.500v9M10.500 15h9" stroke="#8CF3DA" strokeWidth="2.2" strokeLinecap="round" /></svg>
        </Link>
        <Link to="/wallets" aria-label="Wallets" aria-current={on('/wallets') || on('/emi') ? 'page' : undefined} style={item(on('/wallets') || on('/emi'))}>
          <svg aria-hidden="true" width="23" height="23" viewBox="0 0 24 24" fill="currentColor"><path d="M5.500 4.500h11a2.500 2.500 0 0 1 2.450 2H5.500a1 1 0 0 0 0 2h13.500A2.500 2.500 0 0 1 21.500 11v6a2.500 2.500 0 0 1-2.500 2.500H5.500A3 3 0 0 1 2.500 16.500v-9a3 3 0 0 1 3-3zm11.300 8.300a1.300 1.300 0 1 0 0 2.600 1.300 1.300 0 0 0 0-2.600z" /></svg>
        </Link>
        <Link to="/menu" aria-label="All features" aria-current={menuPaths.some(on) ? 'page' : undefined} style={item(menuPaths.some(on))}>
          <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><rect x="3.500" y="3.500" width="7.500" height="7.500" rx="2.500" /><rect x="13" y="3.500" width="7.500" height="7.500" rx="2.500" /><rect x="3.500" y="13" width="7.500" height="7.500" rx="2.500" /><rect x="13" y="13" width="7.500" height="7.500" rx="3.750" /></svg>
        </Link>
      </nav>
    </div>
  );
}

export function Splash({ label = 'Loading your money' }) {
  return (
    <div className="sp-app" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 18 }}>
      <span className="sp-breathe" style={{ width: 56, height: 56, borderRadius: 16, background: 'linear-gradient(145deg,#2DD4BF,#0B3F38)', boxShadow: '0 18px 30px -14px rgba(5,46,41,.6)', transform: 'rotate(45deg)' }} />
      <span role="status" style={{ fontSize: 14, color: '#526663' }}>{label}</span>
    </div>
  );
}

export function Brand({ light = false }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10, color: light ? '#FFFFFF' : '#0A1F1C' }}>
      <Mark light={light} />
      <span style={{ fontFamily: "'Inter Tight', Inter, sans-serif", fontSize: 21, fontWeight: 700, letterSpacing: '-0.02em' }}>Spentro</span>
    </span>
  );
}
