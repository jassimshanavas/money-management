import React, { useEffect, useRef, useState } from 'react';
import { format } from 'date-fns';
import { useApp } from '../../hooks/useAppContext';
import { BackLink, Ico, Note, Toast } from '../ui/kit';
import { P } from '../ui/icons';
import { Link } from '../router';
import { money } from '../lib/finance';
import { csvText, downloadText } from '../lib/report';
import { clearDeviceCopy } from '../lib/account';

// App settings, as in the classic Settings screen: currency, categories (on
// their own screen), dark mode, CSV export and clearing the copy of your data
// kept in this browser. The currency is now saved to your account; the classic
// screen's save never went through, so it reset on every visit.

const CURRENCIES = [
  { code: 'INR', symbol: '₹', name: 'Indian rupee' },
  { code: 'USD', symbol: '$', name: 'US dollar' },
  { code: 'EUR', symbol: '€', name: 'Euro' },
  { code: 'GBP', symbol: '£', name: 'British pound' },
  { code: 'JPY', symbol: '¥', name: 'Japanese yen' },
  { code: 'CAD', symbol: 'C$', name: 'Canadian dollar' },
  { code: 'AUD', symbol: 'A$', name: 'Australian dollar' },
];

function Row({ icon, tint = '#E2F5F0', ink = '#0F766E', title, sub, children, last }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 72, padding: '10px 0', borderBottom: last ? 0 : '1px solid #EDF3F1' }}>
      <span className="sp-ic" style={{ width: 42, height: 42, background: tint, color: ink }}><Ico d={icon} size={19} /></span>
      <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
        <strong style={{ fontSize: 14, fontWeight: 600 }}>{title}</strong>
        {sub && <span style={{ fontSize: 12, color: '#526663', lineHeight: 1.4 }}>{sub}</span>}
      </span>
      {children}
    </div>
  );
}

export default function Settings() {
  const { currency, setCurrency, darkMode, toggleDarkMode, categories = [], transactions = [], wallets = [] } = useApp();
  const [saving, setSaving] = useState(null);
  const [error, setError] = useState('');
  const [askRefresh, setAskRefresh] = useState(false);
  const [toast, setToast] = useState(null);
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  const say = (title, detail) => { clearTimeout(timer.current); setToast({ title, detail, at: Date.now() }); timer.current = setTimeout(() => setToast(null), 4500); };

  const spendCount = categories.filter((c) => c && (c.type || 'expense') === 'expense').length;
  const incomeCount = categories.filter((c) => c && c.type === 'income').length;
  const options = CURRENCIES.some((c) => c.code === currency) ? CURRENCIES : [...CURRENCIES, { code: currency, symbol: currency, name: 'Current currency' }];

  const pick = async (code) => {
    if (code === currency || saving) return;
    setSaving(code); setError('');
    try {
      await setCurrency(code);
      say(`Currency set to ${code}`, `Amounts now show as ${money(1234.5, code)}`);
    } catch (err) {
      console.error('Spentro: currency save failed', err);
      setError("Couldn't save the currency to your account, so it may change back next time. Check your connection and try again.");
    } finally { setSaving(null); }
  };

  const exportAll = () => {
    if (!transactions.length) return;
    downloadText(`spentro-all-entries-${format(new Date(), 'yyyy-MM-dd')}.csv`, csvText(transactions, { currency, wallets }));
    say('CSV downloaded', `${transactions.length} ${transactions.length === 1 ? 'entry' : 'entries'}`);
  };

  const refresh = () => {
    clearDeviceCopy();
    window.location.reload();
  };

  return (
    <>
      <div className="sp-topbar">
        <BackLink to="/menu" label="Back to all features" />
        <Link to="/profile" className="sp-round" aria-label="Profile"><Ico d={P.user} size={18} stroke={2.2} /></Link>
      </div>
      <header className="sp-rise" style={{ padding: '10px 24px 0', fontFamily: 'var(--sp-display)', letterSpacing: '-0.025em' }}>
        <h1 style={{ margin: 0, fontSize: 34, fontWeight: 600 }}>Settings</h1>
        <p style={{ margin: 0, fontSize: 20, color: '#6B807C' }}>Currency, categories and data</p>
      </header>

      <section className="sp-card sp-rise sp-d1" aria-label="Currency" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10 }}>
          <h2 className="sp-h2">Currency</h2>
          <span className="sp-money" style={{ fontSize: 15, color: '#526663' }}>{money(1234.5, currency)}</span>
        </div>
        <div role="group" aria-label="Choose a currency" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
          {options.map((c) => {
            const on = c.code === currency;
            return (
              <button key={c.code} type="button" aria-pressed={on} disabled={!!saving} onClick={() => pick(c.code)} aria-label={`${c.name}, ${c.code}`}
                style={{ minHeight: 64, padding: '10px 14px', borderRadius: 20, border: `1px solid ${on ? '#0B3F38' : '#DCE8E5'}`, background: on ? '#0B3F38' : '#FFFFFF', color: on ? '#FFFFFF' : '#0A1F1C', display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left', transition: 'background-color .2s, border-color .2s' }}>
                <span aria-hidden="true" style={{ flex: 'none', width: 36, height: 36, borderRadius: 12, background: on ? 'rgba(140,243,218,.16)' : '#F3F7F6', color: on ? '#8CF3DA' : '#0F766E', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: c.symbol.length > 1 ? 13 : 18, fontWeight: 700 }}>{c.symbol}</span>
                <span style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}>
                  <strong style={{ fontSize: 14, fontWeight: 600 }}>{saving === c.code ? 'Saving…' : c.code}</strong>
                  <span style={{ fontSize: 11, lineHeight: 1.3, color: on ? '#BDEBE0' : '#526663' }}>{c.name}</span>
                </span>
              </button>
            );
          })}
        </div>
        <p className="sp-help" style={{ margin: 0 }}>Changes how amounts are shown. Amounts aren’t converted between currencies.</p>
        {error && <Note tone="error">{error}</Note>}
      </section>

      <section className="sp-card sp-rise sp-d1" aria-label="Preferences" style={{ paddingTop: 8, paddingBottom: 8 }}>
        <Link to="/settings/categories" style={{ color: 'inherit', display: 'block' }} aria-label={`Manage categories, ${spendCount} spending and ${incomeCount} income`}>
          <Row icon={P.pie} title="Categories" sub={`${spendCount} spending · ${incomeCount} income · add, rename, recolour`}>
            <Ico d={P.chevron} size={16} stroke={2.2} color="#526663" />
          </Row>
        </Link>
        <Row icon={P.moon} tint="#EEF2FF" ink="#3730A3" title="Dark mode in classic layout" sub="The new design is light for now." last>
          <button type="button" role="switch" aria-checked={!!darkMode} aria-label="Dark mode in classic layout" className={`sp-toggle${darkMode ? ' on' : ''}`} onClick={() => toggleDarkMode()}><span /></button>
        </Row>
      </section>

      <section className="sp-card sp-rise sp-d1" aria-label="Your data" style={{ paddingTop: 12, paddingBottom: 8 }}>
        <h2 className="sp-h2">Your data</h2>
        <Row icon={P.history} title="Export all entries" sub={transactions.length ? `${transactions.length.toLocaleString('en-US')} entries as a CSV file. Monthly exports are in Reports.` : 'Nothing to export yet.'}>
          <button type="button" className="sp-btn sp-btn-ghost sp-btn-sm" disabled={!transactions.length} onClick={exportAll} style={{ height: 44 }}>CSV</button>
        </Row>
        <Row icon={P.repeat} tint="#FDF3DC" ink="#8A4F00" title="Refresh data on this device" sub="Reload everything from your account if something looks out of date." last>
          <button type="button" className="sp-btn sp-btn-ghost sp-btn-sm" onClick={() => setAskRefresh(true)} aria-expanded={askRefresh} style={{ height: 44 }}>Refresh</button>
        </Row>
        {askRefresh && (
          <div className="sp-pop" role="alertdialog" aria-label="Refresh data on this device?" style={{ margin: '4px 0 12px', padding: 18, borderRadius: 24, background: '#0A1F1C', color: '#FFFFFF', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <strong style={{ fontSize: 16, fontWeight: 600 }}>Refresh data on this device?</strong>
            <span style={{ fontSize: 13, color: '#9FC9BF', lineHeight: 1.5 }}>This clears the copy kept in this browser and loads everything again from your account. Nothing in your account is deleted.</span>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="sp-btn" autoFocus onClick={() => setAskRefresh(false)} style={{ flex: 1, background: '#FFFFFF', color: '#0A1F1C' }}>Cancel</button>
              <button type="button" className="sp-btn" onClick={refresh} style={{ flex: 1, background: '#14B8A6', color: '#04211D' }}>Refresh</button>
            </div>
          </div>
        )}
      </section>

      <section className="sp-card sp-rise sp-d1" aria-label="About" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <h2 className="sp-h2">About Spentro</h2>
        <p style={{ margin: 0, fontSize: 13, color: '#526663', lineHeight: 1.55 }}>Spend like a pro. Your entries are saved to your account, and a copy is kept in this browser so the app opens quickly.</p>
        <a href="/classic" style={{ alignSelf: 'flex-start', minHeight: 44, display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 600 }}>
          Open the classic layout<Ico d={P.arrowUpRight} size={14} stroke={2.4} />
        </a>
      </section>
      <div className="sp-spacer" />
      {toast && <Toast key={toast.at} title={toast.title} detail={toast.detail} />}
    </>
  );
}
