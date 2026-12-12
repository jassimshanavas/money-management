import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '../../hooks/useAppContext';
import { generateAIInsights } from '../../utils/intelligence';
import { generateAIInsightsWithGemini } from '../../lib/gemini.service';
import { Link } from '../router';
import { BackLink, Ico, Note } from '../ui/kit';
import { P } from '../ui/icons';

// Insights about this month's spending. As in the classic AI Insights screen,
// Gemini is asked first; when it is not set up or gives nothing back, the
// built-in rules (generateAIInsights) write them instead.

const LOOK = {
  error: { label: 'Needs attention', bg: '#FDE4DD', fg: '#9F3412', icon: P.alert },
  warning: { label: 'Heads up', bg: '#FDF0D5', fg: '#7A4700', icon: P.warn },
  success: { label: 'Going well', bg: '#DDF3EC', fg: '#075E46', icon: P.check },
  info: { label: 'Good to know', bg: '#E3ECFB', fg: '#1E4DA1', icon: P.info },
};
const REFRESH = 'M20 11a8 8 0 1 0-2.300 5.700M20 4v7h-7';
const HOW = [
  [P.sparkle, 'Spending analysis', 'Compares this month with last month, category by category.'],
  [P.trend, 'Trend detection', 'Spots categories that moved more than 10%, and overall changes.'],
  [P.target, 'Budget alerts', 'Flags any category at 90% or more of its monthly limit.'],
];

export default function Insights() {
  const app = useApp();
  const { transactions = [], budgets = {}, categories = [], currency, wallets = [] } = app;
  // Sample data in development swaps in its own generator so nothing is sent to Gemini.
  const ask = app.generateAIInsightsWithGemini || generateAIInsightsWithGemini;
  const [insights, setInsights] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [usingAI, setUsingAI] = useState(false);

  const latest = useRef(null);
  latest.current = { transactions, budgets, categories, currency, wallets, ask };
  const run = useRef(0);
  useEffect(() => () => { run.current += 1; }, []);

  // The built-in rules look at spending categories only, so income never reads as "spent more".
  const rules = (d) => generateAIInsights(d.transactions, d.budgets, d.categories.filter((c) => c && (c.type || 'expense') === 'expense'), d.currency);

  const load = async () => {
    const id = ++run.current;
    const d = latest.current;
    setLoading(true);
    setError(null);
    try {
      const ai = await d.ask(d.transactions, d.budgets, d.categories, d.currency, d.wallets);
      if (id !== run.current) return;
      if (ai && ai.length > 0) { setInsights(ai); setUsingAI(true); }
      else { setInsights(rules(d)); setUsingAI(false); }
    } catch (err) {
      if (id !== run.current) return;
      console.error('Error loading insights:', err);
      setInsights(rules(d));
      setUsingAI(false);
      setError("AI insights aren't available right now, so these come from the built-in rules.");
    } finally {
      if (id === run.current) setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transactions.length, JSON.stringify(budgets), categories.length, currency, wallets.length]);

  const actionFor = (insight) => {
    const name = insight.category;
    const cat = categories.find((c) => c && c.name === name);
    if (/budget/i.test(insight.message || '')) return { label: 'Open budget', to: '/budget' };
    if (cat && (cat.type || 'expense') === 'expense') return { label: `See ${name} this month`, to: `/categories?open=${encodeURIComponent(name)}` };
    if (!cat) return { label: 'See this month by category', to: '/categories' };
    return null;
  };

  let subline = 'Reading your month';
  if (!loading) subline = insights.length ? `${insights.length} thing${insights.length === 1 ? '' : 's'} worth knowing` : 'Nothing to flag yet';

  return (
    <>
      <div className="sp-topbar">
        <BackLink to="/menu" label="Back" />
        <button type="button" className="sp-btn sp-btn-ghost sp-btn-sm" onClick={load} disabled={loading} style={{ height: 46, padding: '0 16px' }}>
          <Ico d={REFRESH} size={16} stroke={2.2} className={loading ? 'sp-spinning' : undefined} />{loading ? 'Refreshing' : 'Refresh'}
        </button>
      </div>
      <header className="sp-rise" style={{ padding: '10px 24px 0', fontFamily: 'var(--sp-display)', letterSpacing: '-0.025em' }}>
        <h1 style={{ margin: 0, fontSize: 34, fontWeight: 600 }}>AI insights</h1>
        <p aria-live="polite" style={{ margin: 0, fontSize: 20, color: '#6B807C' }}>{subline}</p>
      </header>
      {!loading && (
        <div className="sp-rise" style={{ padding: '12px 24px 0' }}>
          <span className="sp-badge" style={{ background: usingAI ? '#E7F5F1' : '#EEF4F2', color: usingAI ? '#0B5A4F' : '#37524E' }}>
            <Ico d={usingAI ? P.sparkle : P.bars} size={12} stroke={2.6} />{usingAI ? 'Powered by Gemini' : 'Built-in analysis'}
          </span>
        </div>
      )}
      {error && !usingAI && <div style={{ padding: '12px 16px 0' }}><Note tone="info">{error}</Note></div>}

      {loading ? (
        <section aria-label="Loading insights" style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '16px 16px 0' }}>
          <p style={{ margin: '0 8px', fontSize: 13, color: '#526663' }}>Analysing your financial data…</p>
          {[0, 1, 2].map((i) => (
            <div key={i} className="sp-card" style={{ margin: 0, display: 'flex', gap: 14, padding: 18 }}>
              <span className="sp-skel" style={{ width: 44, height: 44, borderRadius: 999, flex: 'none' }} />
              <span style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <span className="sp-skel" style={{ width: '40%', height: 12, borderRadius: 6 }} />
                <span className="sp-skel" style={{ width: '92%', height: 14, borderRadius: 6 }} />
                <span className="sp-skel" style={{ width: '70%', height: 14, borderRadius: 6 }} />
              </span>
            </div>
          ))}
        </section>
      ) : insights.length === 0 ? (
        <div className="sp-card sp-empty sp-rise sp-d1">
          <span className="sp-ic" style={{ width: 64, height: 64, background: '#EEF5F3', color: '#0F766E' }}><Ico d={P.sparkle} size={26} /></span>
          <strong style={{ fontSize: 16, fontWeight: 600 }}>Not enough data yet for insights</strong>
          <span style={{ fontSize: 13, color: '#526663', lineHeight: 1.5 }}>Insights compare this month with last month and with your budgets. Add more entries to see them.</span>
          <Link to="/add" className="sp-btn sp-btn-dark" style={{ marginTop: 6 }}>Add an entry</Link>
        </div>
      ) : (
        <section className="sp-stagger" aria-label="Insights" style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '14px 16px 0' }}>
          {insights.map((insight, i) => {
            const L = LOOK[insight.type] || LOOK.info;
            const action = actionFor(insight);
            return (
              // eslint-disable-next-line react/no-array-index-key
              <article key={i} style={{ padding: 18, borderRadius: 26, background: '#FFFFFF', border: '1px solid #DCE8E5', display: 'flex', gap: 14, alignItems: 'flex-start' }}>
                <span className="sp-ic" style={{ width: 44, height: 44, flex: 'none', background: L.bg, color: L.fg }}><Ico d={L.icon} size={20} stroke={2.2} /></span>
                <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ fontSize: 12, display: 'flex', flexWrap: 'wrap', gap: '0 6px', alignItems: 'baseline' }}>
                    <strong style={{ fontWeight: 600, color: L.fg }}>{L.label}</strong>
                    <span style={{ color: '#526663' }}>· {insight.icon ? `${insight.icon} ` : ''}{insight.category}</span>
                  </div>
                  <p style={{ margin: 0, fontSize: 16, lineHeight: 1.45, color: '#0A1F1C', overflowWrap: 'anywhere' }}>{insight.message}</p>
                  {action && (
                    <Link to={action.to} style={{ alignSelf: 'flex-start', minHeight: 40, display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 13, fontWeight: 600, color: '#0F766E' }}>
                      {action.label}<Ico d={P.chevron} size={14} stroke={2.4} />
                    </Link>
                  )}
                </div>
              </article>
            );
          })}
        </section>
      )}

      <div className="sp-label">How it works</div>
      <div className="sp-hscroll" style={{ display: 'flex', gap: 10, overflowX: 'auto', padding: '0 16px 4px', scrollSnapType: 'x mandatory' }}>
        {HOW.map(([d, title, text]) => (
          <div key={title} style={{ flex: '0 0 72%', maxWidth: 260, scrollSnapAlign: 'start', padding: 16, borderRadius: 22, background: '#FFFFFF', border: '1px solid #DCE8E5', display: 'flex', flexDirection: 'column', gap: 6 }}>
            <Ico d={d} size={20} color="#0F766E" />
            <strong style={{ fontSize: 14, fontWeight: 600 }}>{title}</strong>
            <span style={{ fontSize: 12, lineHeight: 1.5, color: '#526663' }}>{text}</span>
          </div>
        ))}
      </div>
      <p style={{ margin: '16px 28px 0', fontSize: 12, lineHeight: 1.5, color: '#526663', textAlign: 'center' }}>
        {usingAI
          ? 'Gemini receives only monthly totals, category totals, budgets and counts. Descriptions, tags and wallet names are never sent.'
          : 'These insights were worked out on your device from your entries and budgets.'}
      </p>
      <div className="sp-spacer" />
    </>
  );
}
