import React, { useMemo, useState } from 'react';
import { format, startOfMonth, addMonths } from 'date-fns';
import { useApp } from '../../hooks/useAppContext';
import { BackLink, Ico, Note, Seg, WAVE } from '../ui/kit';
import { P } from '../ui/icons';
import { money, moneyShort, toDate } from '../lib/finance';
import { isIncome, isSpend } from '../lib/report';

// A simple yearly tax estimate, as in the classic Tax estimator: yearly income,
// less a share of healthcare and education spending, times one flat rate.
// The classic screen only scaled up this month; you can also base it on the
// last 3 or 12 months. Rates are kept on this device.

const KEY = 'spentro-tax';
const DEFAULTS = { income: 20, healthcare: 10, education: 15 };
const LIMITS = { income: 50, healthcare: 30, education: 30 };
const BASES = [
  { id: '3m', label: '3 months' },
  { id: '12m', label: '12 months' },
  { id: 'month', label: 'This month' },
];

function loadSaved() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (!v || typeof v !== 'object') return null;
    const rates = {};
    Object.keys(DEFAULTS).forEach((k) => {
      const n = Number(v.rates && v.rates[k]);
      rates[k] = Number.isFinite(n) && n >= 0 && n <= LIMITS[k] ? n : DEFAULTS[k];
    });
    return { rates, basis: BASES.some((b) => b.id === v.basis) ? v.basis : null };
  } catch { return null; }
}
const save = (value) => { try { localStorage.setItem(KEY, JSON.stringify(value)); } catch { /* storage may be blocked */ } };
const pct = (n) => `${Number.isInteger(n) ? n : n.toFixed(1)}%`;

// Income and deductible spending in a period, scaled to a year.
function period(transactions, basis) {
  const now = new Date();
  const thisMonth = startOfMonth(now);
  const span = basis === 'month' ? { from: thisMonth, to: now, scale: 12, months: 1 }
    : basis === '12m' ? { from: addMonths(thisMonth, -12), to: thisMonth, scale: 1, months: 12 }
      : { from: addMonths(thisMonth, -3), to: thisMonth, scale: 4, months: 3 };
  let income = 0; let healthcare = 0; let education = 0;
  const seen = new Set();
  (transactions || []).forEach((t) => {
    const d = toDate(t && t.date);
    if (!d || d < span.from || (basis === 'month' ? d > span.to : d >= span.to)) return;
    seen.add(format(d, 'yyyy-MM'));
    const amount = Number(t.amount) || 0;
    if (isIncome(t)) income += amount;
    else if (isSpend(t)) {
      const cat = String(t.category || '').trim().toLowerCase();
      if (cat === 'healthcare') healthcare += amount;
      if (cat === 'education') education += amount;
    }
  });
  const last = basis === 'month' ? now : addMonths(span.to, -1);
  const label = basis === 'month'
    ? `${format(now, 'MMMM')} so far, times 12`
    : basis === '12m'
      ? `${format(span.from, 'MMM yyyy')} to ${format(last, 'MMM yyyy')}`
      : `${format(span.from, 'MMM')} to ${format(last, 'MMM')}, times 4`;
  return { ...span, label, income, healthcare, education, monthsWithEntries: seen.size };
}

function estimate(p, rates) {
  const yearly = p.income * p.scale;
  const hcSpend = p.healthcare * p.scale;
  const edSpend = p.education * p.scale;
  const hc = hcSpend * (rates.healthcare / 100);
  const ed = edSpend * (rates.education / 100);
  const deductions = hc + ed;
  const taxable = Math.max(0, yearly - deductions);
  const tax = taxable * (rates.income / 100);
  return { yearly, hcSpend, edSpend, hc, ed, deductions, taxable, tax, takeHome: Math.max(0, yearly - tax), effective: yearly > 0 ? (tax / yearly) * 100 : 0 };
}

function Rate({ id, label, hint, value, max, onChange }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10 }}>
        <label htmlFor={id} style={{ fontSize: 14, fontWeight: 600 }}>{label}</label>
        <strong className="sp-money" style={{ fontSize: 18 }}>{pct(value)}</strong>
      </div>
      <input id={id} className="sp-range" type="range" min="0" max={max} step="0.5" value={value} aria-valuetext={pct(value)}
        onChange={(e) => onChange(parseFloat(e.target.value))} style={{ '--fill': `${(value / max) * 100}%` }} />
      <span className="sp-help">{hint}</span>
    </div>
  );
}

export default function Tax() {
  const { transactions = [], currency } = useApp();
  const m = (v) => money(v, currency);
  const ms = (v) => moneyShort(v, currency);
  const saved = useMemo(loadSaved, []);
  const [rates, setRates] = useState(saved ? saved.rates : DEFAULTS);
  const periods = useMemo(() => Object.fromEntries(BASES.map((b) => [b.id, period(transactions, b.id)])), [transactions]);
  // With no saved choice, use the last 3 months when they have income; a new account starts from this month.
  const [basis, setBasis] = useState(() => (saved && saved.basis) || (periods['3m'].income > 0 || periods.month.income === 0 ? '3m' : 'month'));
  const p = periods[basis];
  const e = estimate(p, rates);

  const changeRates = (next) => { setRates(next); save({ rates: next, basis }); };
  const changeBasis = (next) => { setBasis(next); save({ rates, basis: next }); };
  const isDefault = Object.keys(DEFAULTS).every((k) => rates[k] === DEFAULTS[k]);
  const taxShare = e.yearly > 0 ? (e.tax / e.yearly) * 100 : 0;

  const lines = [
    ['Yearly income', m(e.yearly), null],
    [`Healthcare deduction`, `−${m(e.hc)}`, `${pct(rates.healthcare)} of ${ms(e.hcSpend)} spent`],
    [`Education deduction`, `−${m(e.ed)}`, `${pct(rates.education)} of ${ms(e.edSpend)} spent`],
    ['Taxable income', m(e.taxable), null, true],
    [`Tax at ${pct(rates.income)}`, m(e.tax), null, true],
  ];

  return (
    <>
      <div className="sp-topbar">
        <BackLink to="/menu" label="Back to all features" />
      </div>
      <header className="sp-rise" style={{ padding: '10px 24px 0', fontFamily: 'var(--sp-display)', letterSpacing: '-0.025em' }}>
        <h1 style={{ margin: 0, fontSize: 34, fontWeight: 600 }}>Tax estimate</h1>
        <p style={{ margin: 0, fontSize: 20, color: '#6B807C' }}>{e.yearly > 0 ? `${pct(Math.round(e.effective * 10) / 10)} of your income` : 'Your yearly tax, roughly'}</p>
      </header>

      <section className="sp-hero sp-rise sp-d1" aria-label="Tax estimate">
        <img className="sp-wave" src={WAVE} alt="" />
        <div style={{ padding: '0 12px' }}>
          <div style={{ fontSize: 12, color: '#C6EEE4' }}>Estimated tax for a year</div>
          <div style={{ fontFamily: 'var(--sp-display)', fontSize: 46, lineHeight: 1.1, fontWeight: 600, letterSpacing: '-0.04em', whiteSpace: 'nowrap' }}>{ms(e.tax)}</div>
          <div style={{ fontSize: 12, color: '#C6EEE4' }}>{e.tax > 0 ? `About ${ms(e.tax / 12)} a month to set aside` : 'Add income entries to see an estimate'}</div>
        </div>
        <div className="sp-tiles" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
          <div className="sp-tile"><div className="sp-k">Yearly income</div><strong style={{ fontSize: 15, whiteSpace: 'nowrap' }}>{ms(e.yearly)}</strong></div>
          <div className="sp-tile"><div className="sp-k">Deductions</div><strong style={{ fontSize: 15, whiteSpace: 'nowrap', color: '#0B7A5C' }}>{ms(e.deductions)}</strong></div>
          <div className="sp-tile"><div className="sp-k">Effective rate</div><strong style={{ fontSize: 15 }}>{pct(Math.round(e.effective * 10) / 10)}</strong></div>
        </div>
      </section>

      <section className="sp-card sp-rise sp-d1" aria-label="Based on" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <h2 className="sp-h2">Based on</h2>
        <Seg label="Period the estimate is based on" options={BASES} value={basis} onChange={changeBasis} />
        <p className="sp-help" style={{ margin: 0 }}>{p.label}. {basis === 'month' ? 'Early in the month this can read low.' : 'Uses whole months, so this month isn’t counted yet.'}</p>
        {basis !== 'month' && p.monthsWithEntries > 0 && p.monthsWithEntries < p.months && (
          <Note tone="warn">Only {p.monthsWithEntries} of these {p.months} months have entries, so the estimate may be low.</Note>
        )}
        {p.income === 0 && <Note tone="info">No income in this period yet. {basis !== 'month' && periods.month.income > 0 ? 'Try “This month”.' : 'Add your income to see an estimate.'}</Note>}
      </section>

      <section className="sp-card sp-rise sp-d1" aria-label="How it's worked out">
        <h2 className="sp-h2">How it’s worked out</h2>
        <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column' }}>
          {lines.map(([label, value, hint, strong], i) => (
            <div key={label} style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 52, padding: '8px 0', borderTop: i ? '1px solid #EDF3F1' : 0 }}>
              <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}>
                <span style={{ fontSize: 14, fontWeight: strong ? 600 : 500 }}>{label}</span>
                {hint && <span className="sp-help">{hint}</span>}
              </span>
              <span className="sp-money" style={{ fontSize: strong ? 17 : 15, whiteSpace: 'nowrap', color: value.startsWith('−') ? '#0B7A5C' : '#0A1F1C' }}>{value}</span>
            </div>
          ))}
        </div>
        {e.yearly > 0 && (
          <div style={{ marginTop: 12 }}>
            <div className="sp-k" style={{ marginBottom: 6 }}>Where a year’s income goes</div>
            <div role="img" aria-label={`Tax ${pct(Math.round(taxShare * 10) / 10)}, take-home ${pct(Math.round((100 - taxShare) * 10) / 10)}`} style={{ display: 'flex', gap: 2, height: 14, borderRadius: 999, overflow: 'hidden' }}>
              <span style={{ width: `${taxShare}%`, minWidth: e.tax > 0 ? 4 : 0, background: '#C2410C', borderRadius: '999px 0 0 999px' }} />
              <span style={{ flex: 1, background: '#0D9488', borderRadius: e.tax > 0 ? '0 999px 999px 0' : 999 }} />
            </div>
            <div style={{ marginTop: 8, display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 12 }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: 3, background: '#C2410C' }} />Tax <strong>{ms(e.tax)}</strong></span>
              <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: 3, background: '#0D9488' }} />Take-home <strong>{ms(e.takeHome)}</strong></span>
            </div>
          </div>
        )}
      </section>

      <section className="sp-card sp-rise sp-d1" aria-label="Rates" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <h2 className="sp-h2">Rates</h2>
          {!isDefault && <button type="button" className="sp-btn sp-btn-ghost sp-btn-sm" onClick={() => changeRates(DEFAULTS)} style={{ height: 40 }}>Reset</button>}
        </div>
        <Rate id="rate-income" label="Income tax rate" hint="One flat rate on taxable income." value={rates.income} max={LIMITS.income} onChange={(v) => changeRates({ ...rates, income: v })} />
        <Rate id="rate-health" label="Healthcare deduction" hint="Share of healthcare spending taken off your income." value={rates.healthcare} max={LIMITS.healthcare} onChange={(v) => changeRates({ ...rates, healthcare: v })} />
        <Rate id="rate-edu" label="Education deduction" hint="Share of education spending taken off your income." value={rates.education} max={LIMITS.education} onChange={(v) => changeRates({ ...rates, education: v })} />
        <span className="sp-help" style={{ display: 'flex', alignItems: 'center', gap: 6 }}><Ico d={P.check} size={13} stroke={2.6} />Saved on this device</span>
      </section>

      <Note tone="warn" style={{ margin: '14px 16px 0' }}>
        A simple estimate from your entries with one flat rate. Real tax depends on where you live, tax slabs and allowances, so check with a tax professional before relying on it.
      </Note>
      <div className="sp-spacer" />
    </>
  );
}
