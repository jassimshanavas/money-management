import React, { useMemo, useState } from 'react';
import { format } from 'date-fns';
import { useApp } from '../../hooks/useAppContext';
import { FullSheet, Ico, Note, Seg, SuccessMark } from '../ui/kit';
import { catLook, walletArt, displayCategory } from '../lib/look';
import { money, sameId, isoFromDay, localDay } from '../lib/finance';
import { P } from '../ui/icons';
import { FREQS, freqOf, repeatOf, repeatFromEntry } from '../lib/plan';
import { entryIndex, suggestTags, saveText, tagsOf } from '../lib/tags';
import { useTags } from '../lib/useTags';
import TagPicker from '../ui/TagPicker';

// Edit one entry. Saves the same fields as the classic EditTransactionModal.
// One deliberate difference: when the day is left unchanged the original
// timestamp is kept, so entries keep their order within the day.
// "Repeats" marks the entry as a bill or income that comes back (saved as a
// recurring item, which the forecast counts); it is applied on Save.

const cleanAmount = (v) => v.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1').replace(/^(\d*\.\d{0,2}).*$/, '$1');

export default function EditEntry({ entry, onClose }) {
  const { categories = [], currency, wallets = [], selectedWallet, updateTransaction, recurringTransactions = [], addRecurringTransaction, updateRecurringTransaction, deleteRecurringTransaction, transactions = [] } = useApp();
  const { book } = useTags();
  // Tags as chips. The tag field is only rewritten if they are changed here,
  // so an entry keeps its tag text exactly as it was otherwise.
  const [tags, setTagList] = useState(() => tagsOf(entry, book, { withHidden: true }));
  const [tagsTouched, setTagsTouched] = useState(false);
  const setTags = (list) => { setTagList(list); setTagsTouched(true); };
  const linked = repeatOf(entry, recurringTransactions);
  const canRepeat = (entry.type === 'expense' || entry.type === 'income') && !entry.isTransfer && !entry.paymentId && !/^(bill-payment|emi-)/.test(entry.tag || '');
  const [repeat, setRepeat] = useState(linked ? freqOf(linked.frequency).id : 'none');
  const origDay = format(new Date(entry.date), 'yyyy-MM-dd');
  const firstOf = (type) => (categories.find((c) => (c.type || 'expense') === type) || {}).name || '';
  const [f, setF] = useState(() => ({
    type: entry.type || 'expense',
    category: entry.category || firstOf(entry.type || 'expense'),
    tag: entry.tag || '',
    amount: entry.amount != null ? String(entry.amount) : '',
    description: entry.description || '',
    walletId: entry.walletId || selectedWallet,
    date: origDay,
  }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const set = (patch) => setF((p) => ({ ...p, ...patch }));
  const m = (v) => money(v, currency);
  const symbol = money(0, currency).replace(/[\d.,\s]/g, '');

  const num = parseFloat(f.amount) || 0;
  const wallet = wallets.find((w) => sameId(w.id, f.walletId));
  const typed = f.type === 'expense' || f.type === 'income';
  const index = useMemo(() => entryIndex(transactions.filter((t) => t.id !== entry.id), book), [transactions, entry.id, book]);
  const ideas = useMemo(() => (typed ? suggestTags({ text: f.description, category: f.category, type: f.type, index, book, have: tags }) : []), [typed, f.description, f.category, f.type, index, book, tags]);
  const cats = categories.filter((c) => (c.type || 'expense') === f.type);
  // Keep a category that isn't in the list (Transfer, Bill Payment, a deleted one) visible and selected.
  const chips = cats.some((c) => c.name === f.category) || !f.category ? cats : [{ name: f.category }, ...cats];
  const today = format(new Date(), 'yyyy-MM-dd');
  const day = localDay(f.date);

  const setType = (type) => {
    if (type === f.type) return;
    set({ type, category: firstOf(type) });
  };

  const save = async () => {
    if (!(num > 0) || busy) return;
    setBusy(true);
    setError('');
    try {
      await updateTransaction(entry.id, {
        type: f.type,
        category: f.category,
        tag: tagsTouched ? saveText(tags, book, entry.tag) : f.tag,
        amount: parseFloat(f.amount),
        description: f.description,
        walletId: String(f.walletId || selectedWallet),
        date: f.date === origDay ? entry.date : isoFromDay(f.date),
      });
    } catch (err) {
      console.error('Spentro: edit failed', err);
      setError("Couldn't save your changes. Check your connection and try again.");
      setBusy(false);
      return;
    }
    try {
      const was = linked ? freqOf(linked.frequency).id : 'none';
      const item = repeat === 'none' ? null : repeatFromEntry({ type: f.type, description: f.description, category: f.category, amount: num, date: f.date, frequency: repeat, walletId: f.walletId, sourceId: entry.id });
      if (repeat === 'none' && linked) await deleteRecurringTransaction(linked.id);
      else if (item && !linked) await addRecurringTransaction(item);
      else if (item && linked && repeat !== was) await updateRecurringTransaction(linked.id, { frequency: item.frequency, nextDue: item.nextDue, ...(linked.everyDays != null ? { everyDays: null, gapRule: null } : {}) });
      setSaved(true);
    } catch (err) {
      console.error('Spentro: repeat save failed', err);
      setError("Saved the entry, but couldn't update how it repeats. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const notes = [];
  if (entry.paymentId) notes.push('This is one half of a card bill payment. Changing it here does not change the matching entry or the payment saved on the card.');
  else if (entry.isTransfer) notes.push('This is one side of a transfer. The other side is not changed.');
  if (entry.isEmiConverted) notes.push('This purchase was converted to EMI. Changing it here does not change the EMI loan.');

  const inputStyle = { background: '#FFFFFF' };

  return (
    <FullSheet title="Edit entry" sub={`${entry.description || displayCategory(entry)} · added ${format(new Date(entry.date), 'd MMM yyyy')}`} onClose={onClose}>
      {typed ? (
        <Seg label="Entry type" value={f.type} onChange={setType} options={[{ id: 'expense', label: 'Expense' }, { id: 'income', label: 'Income' }]} />
      ) : (
        <div style={{ alignSelf: 'center', padding: '8px 16px', borderRadius: 999, background: '#E7F5F1', color: '#0B5A4F', fontSize: 12, fontWeight: 700 }}>{displayCategory(entry)} entry</div>
      )}

      <label style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, padding: '8px 0 4px' }}>
        <span className="sp-sr">Amount</span>
        <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, fontFamily: 'var(--sp-display)', fontWeight: 700, letterSpacing: '-0.045em' }}>
          <span style={{ fontSize: 36, fontWeight: 500, color: '#6F8581' }}>{symbol}</span>
          <input
            type="text"
            inputMode="decimal"
            value={f.amount}
            onChange={(e) => set({ amount: cleanAmount(e.target.value) })}
            placeholder="0"
            style={{ width: `${Math.max(1, f.amount.length) * 0.62 + 0.3}em`, minWidth: '1.2ch', maxWidth: 260, border: 0, outline: 0, padding: 0, background: 'transparent', color: '#0A1F1C', font: 'inherit', fontSize: 56, textAlign: 'center' }}
          />
        </span>
        <span style={{ fontSize: 12, fontWeight: num > 0 ? 500 : 600, color: num > 0 ? '#526663' : '#9F3412' }}>
          {num <= 0 ? 'Enter an amount above zero' : num !== Number(entry.amount) ? `Was ${m(entry.amount)}` : 'Tap the amount to change it'}
        </span>
      </label>

      <label style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 12, height: 60, padding: '0 14px 0 12px', borderRadius: 20, background: '#FFFFFF', border: '1px solid #E3EEEB' }}>
        <span style={{ flex: 'none', width: 42, height: 28, borderRadius: 7, background: walletArt(wallet), boxShadow: 'inset 0 1px 0 rgba(255,255,255,.55)' }} />
        <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}>
          <span style={{ fontSize: 11, color: '#526663' }}>Wallet</span>
          <strong style={{ fontSize: 14, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{wallet ? wallet.name : 'Choose a wallet'}</strong>
        </span>
        <Ico d={P.down} size={16} stroke={2.4} color="#526663" />
        <select aria-label="Wallet" value={String(f.walletId || '')} onChange={(e) => set({ walletId: (wallets.find((w) => sameId(w.id, e.target.value)) || {}).id ?? e.target.value })} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0, cursor: 'pointer' }}>
          {!wallet && <option value={String(f.walletId || '')}>Choose a wallet</option>}
          {wallets.map((w) => <option key={w.id} value={String(w.id)}>{w.name}</option>)}
        </select>
      </label>

      <div className="sp-field">
        Category
        {chips.length === 0 ? (
          <Note tone="warn">No {f.type} categories yet. Add them in Settings.</Note>
        ) : (
          <div role="group" aria-label="Category" style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {chips.map((c) => {
              const on = f.category === c.name;
              const look = catLook(c.name, categories);
              return (
                <button key={c.name} type="button" onClick={() => set({ category: c.name })} aria-pressed={on} style={{ flex: 'none', height: 48, padding: '0 16px 0 6px', borderRadius: 999, border: `1px solid ${on ? '#0B3F38' : '#E3EEEB'}`, background: on ? '#0B3F38' : '#FFFFFF', color: on ? '#FFFFFF' : '#0A1F1C', display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap' }}>
                  <span style={{ width: 36, height: 36, borderRadius: 999, background: on ? 'rgba(255,255,255,.14)' : look.tint, color: on ? '#8CF3DA' : look.ink, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 17, lineHeight: 1 }}>{look.emoji || <Ico d={look.d} size={17} />}</span>
                  {c.name}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="sp-field">
        Date
        <div style={{ display: 'flex', gap: 8 }}>
          <input className="sp-input" type="date" aria-label="Date" value={f.date} onChange={(e) => e.target.value && set({ date: e.target.value })} style={{ ...inputStyle, flex: 1 }} />
          <button type="button" className="sp-chip" onClick={() => set({ date: today })} aria-pressed={f.date === today} style={{ height: 52, borderRadius: 16 }}>Today</button>
        </div>
        <span className="sp-help">{day ? format(day, 'EEEE, d MMMM yyyy') : ''}</span>
      </div>

      <label className="sp-field">Description<input className="sp-input" type="text" placeholder="What was this for?" value={f.description} onChange={(e) => set({ description: e.target.value })} style={inputStyle} /></label>
      {typed ? (
        <div className="sp-field">
          Tags
          <TagPicker tags={tags} onChange={setTags} book={book} suggested={ideas} label="Tags" />
        </div>
      ) : (
        <label className="sp-field">Tag<input className="sp-input" type="text" value={f.tag} onChange={(e) => set({ tag: e.target.value.replace(/^#/, '') })} style={inputStyle} /></label>
      )}

      {canRepeat && (
        <div className="sp-field">
          Repeats
          <div role="group" aria-label="Repeats" style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {[{ id: 'none', label: 'No' }, ...FREQS].map((x) => (
              <button key={x.id} type="button" className="sp-chip" aria-pressed={repeat === x.id} onClick={() => setRepeat(x.id)} style={{ height: 40 }}>
                {x.id !== 'none' && repeat === x.id && <Ico d={P.repeat} size={13} stroke={2.6} />}{x.label}
              </button>
            ))}
          </div>
          <span className="sp-help">
            {repeat === 'none'
              ? (linked ? 'Stops repeating: it leaves Recurring and the forecast. This entry stays.' : 'Mark bills and income that come back, so the forecast can count them.')
              : `${f.type === 'income' ? 'Income' : 'Spending'} ${freqOf(repeat).every}, next on ${format(new Date(`${repeatFromEntry({ type: f.type, category: f.category, amount: num, date: f.date, frequency: repeat }).nextDue}T00:00`), 'd MMM yyyy')}`}
          </span>
        </div>
      )}

      {notes.map((n) => <Note key={n} tone="warn">{n}</Note>)}
      {error && <Note tone="error">{error}</Note>}

      <div style={{ marginTop: 'auto', display: 'flex', gap: 8, paddingTop: 6 }}>
        <button type="button" className="sp-btn sp-btn-ghost" onClick={onClose} style={{ height: 56 }}>Cancel</button>
        <button type="button" className="sp-btn sp-btn-dark" onClick={save} disabled={!(num > 0) || busy} style={{ flex: 1, height: 56 }}>{busy ? 'Saving…' : 'Save changes'}</button>
      </div>

      {saved && (
        <div className="sp-fade" role="status" style={{ position: 'absolute', inset: 0, zIndex: 5, borderRadius: '36px 36px 0 0', background: 'rgba(247,250,249,.97)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, textAlign: 'center', padding: 24 }}>
          <SuccessMark size={96} />
          <strong className="sp-rise sp-d2" style={{ marginTop: 8, fontFamily: 'var(--sp-display)', fontSize: 28, fontWeight: 600 }}>Entry updated</strong>
          <span className="sp-rise sp-d3" style={{ fontSize: 14, color: '#526663' }}>{[f.description || f.category, m(num), wallet && wallet.name].filter(Boolean).join(' · ')}</span>
          <button type="button" className="sp-btn sp-btn-dark sp-rise sp-d4" onClick={onClose} style={{ marginTop: 14, minWidth: 220 }}>Back to history</button>
        </div>
      )}
    </FullSheet>
  );
}
