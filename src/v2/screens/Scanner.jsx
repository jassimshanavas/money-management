import React, { useEffect, useMemo, useRef, useState } from 'react';
import { format, subYears } from 'date-fns';
import { useApp } from '../../hooks/useAppContext';
import { BackLink, Ico, Note, Sheet, Toast } from '../ui/kit';
import { P } from '../ui/icons';
import { catLook } from '../lib/look';
import { money, moneyShort, toDate, isoFromDay, sameId } from '../lib/finance';
import { readReceiptWithGemini, receiptReaderReady } from '../lib/receiptReader';

// Add an expense from a receipt photo. Gemini reads the shop, total, date and
// category to fill the form; the person checks them before adding. The entry
// is saved with the same addTransaction call (source 'receipt') and the photo
// with addReceipt, as in the classic Receipt Scanner. (The classic screen
// filled the form with a made-up sample receipt instead of reading the photo.)

const CAMERA = 'M4 8h3l2-3h6l2 3h3v11H4zM12 10.500a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7z';
const IMAGE = 'M4 5h16v14H4zM4 15l5-5 4 4 3-3 4 4M15 9h.01';
const REFRESH = 'M20 11a8 8 0 1 0-2.300 5.700M20 4v7h-7';
const clean = (v) => v.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1').replace(/^(\d*\.\d{0,2}).*$/, '$1');
const todayKey = () => format(new Date(), 'yyyy-MM-dd');
const showable = (src) => typeof src === 'string' && /^(data:image\/|https:\/\/)/.test(src);
const FIELDS = ['description', 'amount', 'date', 'category'];

// Firestore keeps a document under 1 MB, and the photo is stored inside the
// receipt document, so it is resized and compressed first. The same smaller
// photo is what Gemini reads.
async function shrink(file, max = 1280) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = reject; i.src = url; });
    const scale = Math.min(1, max / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    let quality = 0.72;
    let data = canvas.toDataURL('image/jpeg', quality);
    while (data.length > 650000 && quality > 0.3) { quality -= 0.12; data = canvas.toDataURL('image/jpeg', quality); }
    return data;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export default function Scanner() {
  const app = useApp();
  const { categories = [], currency, wallets = [], receipts = [], selectedWallet, addTransaction, addReceipt } = app;
  // Sample data in development swaps in its own reader so nothing is sent to Gemini.
  const read = app.readReceiptWithGemini || readReceiptWithGemini;
  const aiReady = typeof app.receiptReaderReady === 'boolean' ? app.receiptReaderReady : receiptReaderReady;
  const m = (v) => money(v, currency);
  const ms = (v) => moneyShort(v, currency);
  const expenseCats = categories.filter((c) => c && c.name && (c.type || 'expense') === 'expense');
  const startWallet = (wallets.find((w) => sameId(w.id, selectedWallet)) || wallets[0] || {}).id;
  const blank = () => ({ description: '', amount: '', category: expenseCats[0]?.name || categories[0]?.name || 'Other', date: todayKey(), walletId: startWallet ? String(startWallet) : '' });

  const [photo, setPhoto] = useState(null);
  const [opening, setOpening] = useState(false);
  const [draft, setDraft] = useState(null);
  const draftRef = useRef(null);
  draftRef.current = draft;
  const [ai, setAi] = useState({ state: 'idle' });
  const [filled, setFilled] = useState([]);
  const filledRef = useRef(new Set());
  const readRun = useRef(0);
  useEffect(() => () => { readRun.current += 1; }, []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [warn, setWarn] = useState('');
  const [view, setView] = useState(null);
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);
  useEffect(() => () => clearTimeout(toastTimer.current), []);
  const say = (title, detail) => {
    clearTimeout(toastTimer.current);
    setToast({ title, detail, at: Date.now() });
    toastTimer.current = setTimeout(() => setToast(null), 5000);
  };
  const markFilled = (set) => { filledRef.current = set; setFilled([...set]); };

  // Something the person typed always wins over what was read.
  const setField = (key, value) => {
    if (filledRef.current.has(key)) { const next = new Set(filledRef.current); next.delete(key); markFilled(next); }
    setDraft((d) => ({ ...(d || blank()), [key]: value }));
  };

  const readPhoto = async (data) => {
    if (!aiReady) { setAi({ state: 'off' }); return; }
    const id = ++readRun.current;
    setAi({ state: 'reading' });
    try {
      const r = await read(data, { categories: expenseCats, currency });
      if (id !== readRun.current) return;
      if (!r) { setAi({ state: 'off' }); return; }
      if (!r.isReceipt) { setAi({ state: 'notReceipt' }); return; }
      const start = blank();
      let date = r.date || '';
      const oldest = format(subYears(new Date(), 2), 'yyyy-MM-dd');
      const dateOff = !!date && (date > start.date || date < oldest);
      if (dateOff) date = '';
      const found = { description: r.merchant, amount: r.total ? String(r.total) : '', date, category: r.category };
      // Fill only what is still empty (or was filled from an earlier photo).
      const base = draftRef.current || start;
      const out = { ...base };
      const next = new Set();
      FIELDS.forEach((k) => {
        if (!found[k]) return;
        if (base[k] === start[k] || filledRef.current.has(k)) { out[k] = found[k]; next.add(k); }
      });
      setDraft(out);
      markFilled(next);
      setAi({ state: 'done', currency: r.currency, confidence: r.confidence, dateOff, got: { shop: !!r.merchant, total: !!r.total, date: !!date } });
    } catch (err) {
      if (id !== readRun.current) return;
      console.error('Spentro: reading the receipt failed', err);
      setAi({ state: 'failed' });
    }
  };

  const pick = async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    setError(''); setWarn(''); setOpening(true);
    let data;
    try {
      data = await shrink(file);
    } catch (err) {
      console.error('Spentro: receipt image could not be opened', err);
      setError("That image couldn't be opened. Try a JPG or PNG photo.");
      setOpening(false);
      return;
    }
    setOpening(false);
    setPhoto(data);
    const start = draftRef.current || blank();
    draftRef.current = start;
    setDraft(start);
    readPhoto(data);
  };

  const reset = () => { readRun.current += 1; setPhoto(null); setDraft(null); setError(''); setAi({ state: 'idle' }); markFilled(new Set()); };
  const reading = ai.state === 'reading';
  const amountNum = parseFloat(draft?.amount);
  const valid = !!draft && draft.description.trim() !== '' && amountNum > 0 && !!draft.walletId;

  const save = async (e) => {
    e.preventDefault();
    if (!valid || busy || reading) return;
    setBusy(true); setError(''); setWarn('');
    const date = isoFromDay(draft.date);
    const details = { type: 'expense', amount: amountNum, category: draft.category, description: draft.description.trim(), date, source: 'receipt' };
    // As in the classic scanner, a read receipt keeps how sure the reading was.
    if (ai.state === 'done' && ai.confidence != null && filled.length) details.confidence = ai.confidence;
    try {
      await addTransaction({ ...details, walletId: String(draft.walletId) });
    } catch (err) {
      console.error('Spentro: receipt entry failed', err);
      setError("Couldn't add the entry. Check your connection and try again.");
      setBusy(false);
      return;
    }
    try {
      await addReceipt({ file: photo, transactionData: details, scannedAt: new Date().toISOString() });
    } catch (err) {
      console.error('Spentro: receipt photo failed', err);
      setWarn('The entry was added, but the photo could not be saved.');
    }
    const wallet = wallets.find((w) => sameId(w.id, draft.walletId));
    say(`${m(amountNum)} added`, [details.description, wallet?.name].filter(Boolean).join(' · '));
    reset();
    setBusy(false);
  };

  const recent = useMemo(() => (receipts || []).filter(Boolean)
    .map((r) => ({ ...r, at: toDate(r.scannedAt) || toDate(r.uploadedAt), t: r.transactionData || {} }))
    .sort((a, b) => (b.at ? b.at.getTime() : 0) - (a.at ? a.at.getTime() : 0))
    .slice(0, 8), [receipts]);

  const picker = (big) => (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
      <label className={`sp-btn ${big ? '' : 'sp-btn-sm'}`} style={{ position: 'relative', cursor: 'pointer', background: big ? '#FFFFFF' : '#E7F5F1', color: '#0A1F1C' }}>
        <Ico d={CAMERA} size={18} stroke={2.2} />Take photo
        <input type="file" accept="image/*" capture="environment" onChange={pick} disabled={opening || busy} aria-label="Take a photo of a receipt" style={{ position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer' }} />
      </label>
      <label className={`sp-btn ${big ? '' : 'sp-btn-sm'}`} style={{ position: 'relative', cursor: 'pointer', background: big ? 'rgba(255,255,255,.14)' : '#FFFFFF', color: big ? '#FFFFFF' : '#0A1F1C', border: big ? '1px solid rgba(255,255,255,.35)' : '1px solid #CFE0DC' }}>
        <Ico d={IMAGE} size={18} stroke={2.2} />Choose image
        <input type="file" accept="image/*" onChange={pick} disabled={opening || busy} aria-label="Choose a receipt image" style={{ position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer' }} />
      </label>
    </div>
  );
  const fromPhoto = (key) => (filled.includes(key) ? <span style={{ fontWeight: 500, color: '#0F766E' }}> · from photo</span> : null);
  const chip = (label, ok) => (
    <span key={label} className="sp-badge" style={{ height: 32, background: reading ? 'rgba(255,255,255,.12)' : ok ? '#DDF3EC' : 'rgba(255,255,255,.12)', color: reading ? '#C6EEE4' : ok ? '#075E46' : '#C6EEE4' }}>
      {reading ? <span aria-hidden="true" className="sp-spinning" style={{ width: 10, height: 10, borderRadius: 999, border: '2px solid currentColor', borderTopColor: 'transparent' }} /> : <Ico d={ok ? P.check : 'M6 12h12'} size={12} stroke={3} />}
      {label}{!reading && !ok ? ' not found' : ''}
    </span>
  );

  let subline = 'Add an expense from a photo';
  if (reading) subline = 'Reading the receipt…';
  else if (photo) subline = 'Check the details';

  return (
    <>
      <div className="sp-topbar">
        <BackLink to="/menu" label="Back to all features" />
      </div>
      <header className="sp-rise" style={{ padding: '10px 24px 0', fontFamily: 'var(--sp-display)', letterSpacing: '-0.025em' }}>
        <h1 style={{ margin: 0, fontSize: 34, fontWeight: 600 }}>Receipts</h1>
        <p aria-live="polite" style={{ margin: 0, fontSize: 20, color: '#6B807C' }}>{subline}</p>
      </header>

      {!photo && (
        <section className="sp-hero sp-rise sp-d1" aria-label="Add a receipt" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ margin: '0 12px', height: 150, borderRadius: 24, border: '1.5px dashed rgba(198,238,228,.55)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8, color: '#C6EEE4', textAlign: 'center', padding: '0 20px' }}>
            {opening
              ? <><span className="sp-skel" style={{ width: 120, height: 12, borderRadius: 6 }} /><span style={{ fontSize: 13 }}>Opening the photo…</span></>
              : <><Ico d={P.scan} size={34} stroke={1.8} /><span style={{ fontSize: 13, lineHeight: 1.5 }}>{aiReady ? 'Snap the receipt or pick a photo. Gemini reads the shop, total and date for you to check.' : 'Snap the receipt or pick a photo of it, then type in what it says.'}</span></>}
          </div>
          {picker(true)}
        </section>
      )}
      {error && <Note tone="error" style={{ margin: '14px 16px 0' }}>{error}</Note>}
      {warn && <Note tone="warn" style={{ margin: '14px 16px 0' }}>{warn}</Note>}

      {photo && draft && (
        <>
          <section className="sp-card sp-rise" aria-label="Receipt photo" aria-busy={reading} style={{ padding: 12, background: '#0B3F38', display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ position: 'relative', borderRadius: 18, overflow: 'hidden', background: '#082E29' }}>
              <img src={photo} alt="Receipt photo" style={{ display: 'block', width: '100%', maxHeight: 360, objectFit: 'contain', opacity: reading ? 0.85 : 1, transition: 'opacity .3s ease' }} />
              {reading && <span className="sp-scanline" aria-hidden="true" />}
            </div>
            {(reading || ai.state === 'done') && (
              <div role="status" aria-label={reading ? 'Reading the receipt' : 'Receipt read'} style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {chip('Shop', ai.got?.shop)}{chip('Total', ai.got?.total)}{chip('Date', ai.got?.date)}
              </div>
            )}
            {picker(false)}
          </section>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '12px 16px 0' }}>
            {ai.state === 'done' && <Note tone="info">Read from the photo by Gemini. Check the shop, total and date against the receipt before adding.</Note>}
            {ai.state === 'done' && ai.currency && currency && ai.currency !== currency && <Note tone="warn">The receipt looks like it's in {ai.currency}. Spentro saves this expense in {currency}, so convert the total if needed.</Note>}
            {ai.state === 'done' && ai.dateOff && <Note tone="warn">The date on the receipt didn't look right, so today's date is set. Check it.</Note>}
            {ai.state === 'notReceipt' && <Note tone="warn">This doesn't look like a receipt. Try another photo, or type the details below.</Note>}
            {ai.state === 'failed' && (
              <Note tone="warn">
                <span style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <span style={{ flex: '1 1 180px' }}>Couldn't read this receipt. Type the details below, or try again.</span>
                  <button type="button" className="sp-btn sp-btn-sm" onClick={() => readPhoto(photo)} style={{ height: 40, background: '#FFFFFF', color: '#0A1F1C' }}><Ico d={REFRESH} size={14} stroke={2.4} />Read again</button>
                </span>
              </Note>
            )}
          </div>

          <form className="sp-card sp-rise sp-d1" aria-label="Receipt details" onSubmit={save} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <h2 className="sp-h2">What the receipt says</h2>
            <label className="sp-field"><span>Shop or description{fromPhoto('description')}</span><input className="sp-input" type="text" maxLength={80} placeholder={reading ? 'Reading…' : 'SuperMart'} value={draft.description} onChange={(e) => setField('description', e.target.value)} /></label>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
              <label className="sp-field"><span>Total{fromPhoto('amount')}</span><input className="sp-input" type="text" inputMode="decimal" placeholder={reading ? 'Reading…' : '0'} value={draft.amount} onChange={(e) => setField('amount', clean(e.target.value))} /></label>
              <label className="sp-field"><span>Date{fromPhoto('date')}</span><input className="sp-input" type="date" max={todayKey()} value={draft.date} onChange={(e) => setField('date', e.target.value || todayKey())} style={{ paddingRight: 8 }} /></label>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
              <label className="sp-field"><span>Category{fromPhoto('category')}</span>
                <select className="sp-input" value={draft.category} onChange={(e) => setField('category', e.target.value)}>
                  {(expenseCats.length ? expenseCats : categories).map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
                </select>
              </label>
              <label className="sp-field">Paid from
                <select className="sp-input" value={draft.walletId} onChange={(e) => setField('walletId', e.target.value)}>
                  {wallets.map((w) => <option key={w.id} value={String(w.id)}>{w.name}</option>)}
                </select>
              </label>
            </div>
            {!wallets.length && <Note tone="warn">Add a wallet first, so the expense has somewhere to come from.</Note>}
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="sp-btn sp-btn-ghost" onClick={reset} disabled={busy}>Cancel</button>
              <button type="submit" className="sp-btn sp-btn-dark" disabled={!valid || busy || reading} style={{ flex: 1 }}>{busy ? 'Adding…' : reading ? 'Reading…' : valid ? `Add ${m(amountNum)} expense` : 'Add expense'}</button>
            </div>
          </form>
        </>
      )}

      {recent.length > 0 && (
        <>
          <div className="sp-label">Saved receipts</div>
          <section className="sp-stagger" style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '0 16px' }}>
            {recent.map((r, i) => {
              const look = catLook(r.t.category, categories);
              const when = toDate(r.t.date) || r.at;
              return (
                <button type="button" key={r.id || i} onClick={() => setView(r)} aria-label={`Open receipt: ${r.t.description || 'Receipt'}`} style={{ minHeight: 68, padding: 10, borderRadius: 22, background: '#FFFFFF', border: '1px solid #DCE8E5', display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left' }}>
                  {showable(r.file)
                    ? <img src={r.file} alt="" style={{ flex: 'none', width: 48, height: 48, borderRadius: 14, objectFit: 'cover', background: '#EEF4F2' }} />
                    : <span className="sp-ic" style={{ width: 48, height: 48, background: look.tint, color: look.ink }}>{look.emoji || <Ico d={look.d} size={19} />}</span>}
                  <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <strong style={{ fontSize: 14, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.t.description || 'Receipt'}</strong>
                    <span style={{ fontSize: 12, color: '#526663' }}>{[when ? format(when, 'd MMM yyyy') : null, r.t.category].filter(Boolean).join(' · ')}</span>
                  </span>
                  {r.t.amount != null && <strong className="sp-money" style={{ fontSize: 15, fontWeight: 700, whiteSpace: 'nowrap' }}>{ms(r.t.amount)}</strong>}
                </button>
              );
            })}
          </section>
        </>
      )}

      <section className="sp-card sp-rise sp-d2" style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
        <span className="sp-ic" style={{ width: 42, height: 42, flex: 'none', background: '#E7F5F1', color: '#0F766E' }}><Ico d={P.scan} size={19} /></span>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <strong style={{ fontSize: 15, fontWeight: 600 }}>How it works</strong>
          <span style={{ fontSize: 13, lineHeight: 1.5, color: '#526663' }}>
            {aiReady
              ? 'Add a photo and Gemini reads the shop, total, date and a likely category. Check them, then add the expense; nothing is saved until you do. To be read, the photo is sent to Google Gemini. It is also kept, made smaller, with your saved receipts.'
              : 'Add a photo, then type the shop, total and date from it. Nothing is saved until you add the expense. The photo is kept, made smaller, with your saved receipts.'}
          </span>
        </div>
      </section>
      <div className="sp-spacer" />

      {view && (
        <Sheet title={view.t.description || 'Receipt'} sub={[view.t.amount != null ? m(view.t.amount) : null, toDate(view.t.date) ? format(toDate(view.t.date), 'd MMM yyyy') : null, view.t.category].filter(Boolean).join(' · ')} onClose={() => setView(null)}>
          {showable(view.file)
            ? <img src={view.file} alt={`Receipt for ${view.t.description || 'an expense'}`} style={{ display: 'block', width: '100%', maxHeight: '60vh', objectFit: 'contain', borderRadius: 18, background: '#F1F7F5' }} />
            : <Note tone="info">No photo was saved with this receipt.</Note>}
        </Sheet>
      )}
      {toast && <Toast key={toast.at} title={toast.title} detail={toast.detail} />}
    </>
  );
}
