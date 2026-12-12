import React, { useEffect, useMemo, useRef, useState } from 'react';
import { format, isSameMonth } from 'date-fns';
import { useApp } from '../../hooks/useAppContext';
import { generateAIInsights } from '../../utils/intelligence';
import { BackLink, FullSheet, Ico, Note, Seg, Toast, WAVE } from '../ui/kit';
import { P } from '../ui/icons';
import { Link } from '../router';
import { catLook } from '../lib/look';
import { money, moneyShort } from '../lib/finance';
import { entriesInMonth, summarize, spendByCategory, monthsWithEntries, reportHtml, csvText, downloadText } from '../lib/report';

// Monthly reports, as in the classic Reports screen: the month's totals, a
// printable report (print or save as PDF) and a CSV export. You can pick any
// month with entries, and preview the report before printing.

export default function Reports() {
  const { transactions = [], budgets = {}, categories = [], wallets = [], currency, user, userData } = useApp();
  const m = (v) => money(v, currency);
  const ms = (v) => moneyShort(v, currency);
  const months = useMemo(() => monthsWithEntries(transactions), [transactions]);
  const [month, setMonth] = useState(() => months[0]);
  const entries = useMemo(() => entriesInMonth(transactions, month), [transactions, month]);
  const sum = summarize(entries);
  const byCat = spendByCategory(entries);
  const current = isSameMonth(month, new Date());
  const label = format(month, 'MMMM yyyy');
  const expenseCats = categories.filter((c) => c && (c.type || 'expense') === 'expense');

  // The classic report includes the built-in insights, which describe this month.
  const insights = useMemo(() => (current ? generateAIInsights(transactions, budgets, expenseCats, currency).slice(0, 4) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [current, transactions, budgets, categories, currency]);

  const limits = Object.entries(budgets || {}).filter(([, v]) => Number(v) > 0);
  const over = limits.filter(([cat, v]) => ((byCat.find((c) => c.name === cat) || {}).amount || 0) > Number(v)).length;

  const [preview, setPreview] = useState(false);
  const [printError, setPrintError] = useState('');
  const frame = useRef(null);
  const html = useMemo(() => (preview ? reportHtml({
    month, entries, budgets, categories, wallets, currency, insights,
    name: (user?.displayName || userData?.name || '').trim(),
  }) : ''), [preview, month, entries, budgets, categories, wallets, currency, insights, user, userData]);
  const print = () => {
    setPrintError('');
    try {
      const w = frame.current && frame.current.contentWindow;
      if (!w || typeof w.print !== 'function') throw new Error('Printing is not available');
      w.focus();
      w.print();
    } catch (err) {
      console.error('Spentro: report print failed', err);
      setPrintError("This browser can't print from here. Try a desktop browser, or use the CSV export.");
    }
  };

  const [scope, setScope] = useState('month');
  const csvCount = scope === 'month' ? entries.length : transactions.length;
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);
  useEffect(() => () => clearTimeout(toastTimer.current), []);
  const exportCsv = () => {
    const list = scope === 'month' ? entries : transactions;
    if (!list.length) return;
    downloadText(scope === 'month' ? `spentro-${format(month, 'yyyy-MM')}.csv` : `spentro-all-entries-${format(new Date(), 'yyyy-MM-dd')}.csv`, csvText(list, { currency, wallets }));
    clearTimeout(toastTimer.current);
    setToast({ title: 'CSV downloaded', detail: `${list.length} ${list.length === 1 ? 'entry' : 'entries'}${scope === 'month' ? ` from ${label}` : ''}`, at: Date.now() });
    toastTimer.current = setTimeout(() => setToast(null), 5000);
  };

  const sections = [
    'Income, spending and net for the month',
    'Spending by category',
    ...(limits.length ? ['Budget vs actual'] : []),
    ...(insights.length ? [`${insights.length} insight${insights.length === 1 ? '' : 's'} about this month`] : []),
    `All ${entries.length} ${entries.length === 1 ? 'entry' : 'entries'}`,
  ];
  const top = byCat.slice(0, 5);

  return (
    <>
      <div className="sp-topbar">
        <BackLink to="/menu" label="Back to all features" />
      </div>
      <header className="sp-rise" style={{ padding: '10px 24px 0', fontFamily: 'var(--sp-display)', letterSpacing: '-0.025em' }}>
        <h1 style={{ margin: 0, fontSize: 34, fontWeight: 600 }}>Reports</h1>
        <p style={{ margin: 0, fontSize: 20, color: '#6B807C' }}>{label}</p>
      </header>

      <div className="sp-hscroll sp-rise sp-d1" role="group" aria-label="Month" style={{ display: 'flex', gap: 8, padding: '16px 16px 2px', overflowX: 'auto' }}>
        {months.map((d) => (
          <button key={d.getTime()} type="button" className="sp-chip" aria-pressed={isSameMonth(d, month)} onClick={() => setMonth(d)}>
            {isSameMonth(d, new Date()) ? 'This month' : format(d, d.getFullYear() === new Date().getFullYear() ? 'MMMM' : 'MMM yyyy')}
          </button>
        ))}
      </div>

      <section className="sp-hero sp-rise sp-d1" aria-label={`${label} summary`} style={{ marginTop: 14 }}>
        <img className="sp-wave" src={WAVE} alt="" />
        <div style={{ padding: '0 12px' }}>
          <div style={{ fontSize: 12, color: '#C6EEE4' }}>{sum.net >= 0 ? 'Kept' : 'Overspent'} in {format(month, 'MMMM')}</div>
          <div style={{ fontFamily: 'var(--sp-display)', fontSize: 46, lineHeight: 1.1, fontWeight: 600, letterSpacing: '-0.04em', whiteSpace: 'nowrap' }}>{sum.net < 0 ? '−' : ''}{ms(Math.abs(sum.net))}</div>
          <div style={{ fontSize: 12, color: '#C6EEE4' }}>{sum.income > 0 ? `${Math.round((sum.spent / sum.income) * 100)}% of income spent` : sum.count ? 'No income recorded this month' : 'No entries this month'}</div>
        </div>
        <div className="sp-tiles" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
          <div className="sp-tile"><div className="sp-k">Income</div><strong style={{ fontSize: 15, whiteSpace: 'nowrap', color: '#0B7A5C' }}>{ms(sum.income)}</strong></div>
          <div className="sp-tile"><div className="sp-k">Spent</div><strong style={{ fontSize: 15, whiteSpace: 'nowrap' }}>{ms(sum.spent)}</strong></div>
          <div className="sp-tile"><div className="sp-k">Entries</div><strong style={{ fontSize: 15 }}>{sum.count}</strong></div>
        </div>
      </section>

      {top.length > 0 && (
        <section className="sp-card sp-rise sp-d1" aria-label="Where it went">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10 }}>
            <h2 className="sp-h2">Where it went</h2>
            {limits.length > 0 && <Link to="/budget" style={{ fontSize: 12, fontWeight: 600, color: over ? '#9F3412' : '#0F766E' }}>{over ? `${over} over budget` : 'All within budget'}</Link>}
          </div>
          <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 12 }}>
            {top.map((c) => {
              const look = catLook(c.name, categories);
              const share = sum.spent ? (c.amount / sum.spent) * 100 : 0;
              return (
                <div key={c.name} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <span className="sp-ic" style={{ width: 38, height: 38, fontSize: 17, background: look.tint, color: look.ink }}>{look.emoji || <Ico d={look.d} size={17} />}</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 14 }}>
                      <span style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.name}</span>
                      <span style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{ms(c.amount)} <span style={{ fontWeight: 400, color: '#526663' }}>· {share.toFixed(0)}%</span></span>
                    </div>
                    <div className="sp-track" aria-hidden="true" style={{ marginTop: 6 }}><span style={{ width: `${Math.max(2, share)}%`, background: look.ink }} /></div>
                  </div>
                </div>
              );
            })}
          </div>
          {byCat.length > top.length && <p className="sp-help" style={{ margin: '12px 0 0' }}>{byCat.length - top.length} more {byCat.length - top.length === 1 ? 'category' : 'categories'} in the report.</p>}
        </section>
      )}

      <section className="sp-card sp-rise sp-d1" aria-label="Monthly report" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
          <span className="sp-ic" style={{ width: 48, height: 48, background: '#E2F5F0', color: '#0F766E' }}><Ico d={P.report} size={22} /></span>
          <div style={{ minWidth: 0 }}>
            <h2 className="sp-h2">{label} report</h2>
            <span className="sp-help">Print it or save it as a PDF for your records.</span>
          </div>
        </div>
        <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 8 }}>
          {sections.map((s) => (
            <li key={s} style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13 }}>
              <span style={{ flex: 'none', width: 22, height: 22, borderRadius: 999, background: '#E2F5F0', color: '#0F766E', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Ico d={P.check} size={12} stroke={3} /></span>
              {s}
            </li>
          ))}
        </ul>
        {!current && limits.length > 0 && <p className="sp-help" style={{ margin: 0 }}>Budgets are compared with your current monthly limits.</p>}
        <button type="button" className="sp-btn sp-btn-dark" disabled={!entries.length} onClick={() => { setPrintError(''); setPreview(true); }}>
          {entries.length ? 'Preview report' : 'No entries this month'}
        </button>
      </section>

      <section className="sp-card sp-rise sp-d1" aria-label="Export entries" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
          <span className="sp-ic" style={{ width: 48, height: 48, background: '#EEF2FF', color: '#3730A3' }}><Ico d={P.history} size={22} /></span>
          <div style={{ minWidth: 0 }}>
            <h2 className="sp-h2">Export entries</h2>
            <span className="sp-help">A CSV file for Excel, Sheets or Numbers.</span>
          </div>
        </div>
        <Seg label="Entries to export" value={scope} onChange={setScope} options={[{ id: 'month', label: format(month, 'MMMM') }, { id: 'all', label: 'All entries' }]} />
        <button type="button" className="sp-btn sp-btn-soft" disabled={!csvCount} onClick={exportCsv}>
          {csvCount ? `Download CSV · ${csvCount} ${csvCount === 1 ? 'entry' : 'entries'}` : 'Nothing to export'}
        </button>
      </section>
      <div className="sp-spacer" />

      {preview && (
        <FullSheet title={`${label} report`} sub="Check it, then print or save as PDF" onClose={() => setPreview(false)}>
          <iframe ref={frame} title={`${label} report`} srcDoc={html} sandbox="allow-modals allow-same-origin" style={{ width: '100%', height: '62vh', minHeight: 360, border: '1px solid #DCE8E5', borderRadius: 24, background: '#FFFFFF' }} />
          {printError && <Note tone="error">{printError}</Note>}
          <button type="button" className="sp-btn sp-btn-dark" onClick={print}>
            <Ico d={P.report} size={18} />Print or save as PDF
          </button>
          <p className="sp-help" style={{ margin: 0, textAlign: 'center' }}>In the print window, choose “Save as PDF” to keep a copy.</p>
        </FullSheet>
      )}
      {toast && <Toast key={toast.at} title={toast.title} detail={toast.detail} />}
    </>
  );
}
