import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../../hooks/useAppContext';
import { DEFAULT_CATEGORY_NAMES } from '../../context/AppContextFirebase';
import { BackLink, Ico, Note, Seg, Toast } from '../ui/kit';
import { P } from '../ui/icons';
import { catLook, isBuiltInCategory } from '../lib/look';

// Add, edit and delete categories, as in the classic Settings category manager,
// with the classic add/update/deleteCategory calls. Built-in categories are
// always added back when the app loads, so edits to them never stuck; here they
// are shown as fixed. A category can only be deleted when no entry uses it.

const ICONS = ['🍔', '✈️', '💳', '🛍️', '🎬', '🏥', '📚', '📦', '☕', '🍕', '🚗', '🏠', '💊', '🎮', '🎵', '🏋️', '🍽️', '👕', '💻', '📱', '🎨', '🎪', '🌴', '💼', '💰', '📈', '🎁', '⛽'];
const COLORS = ['#f59e0b', '#3b82f6', '#ef4444', '#8b5cf6', '#ec4899', '#10b981', '#06b6d4', '#6b7280', '#f97316', '#84cc16', '#eab308', '#6366f1'];
const BUILT_IN = new Set(DEFAULT_CATEGORY_NAMES.map((n) => n.toLowerCase()));
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

function Chip({ name, icon, color }) {
  const look = catLook(name, [{ name, icon, color }]);
  return <span className="sp-ic" style={{ width: 44, height: 44, fontSize: 20, background: look.tint, color: look.ink }}>{look.emoji || <Ico d={look.d} size={20} />}</span>;
}

export default function ManageCategories() {
  const { categories = [], transactions = [], addCategory, updateCategory, deleteCategory } = useApp();
  const [type, setType] = useState('expense');
  const usage = useMemo(() => {
    const counts = new Map();
    transactions.forEach((t) => { if (t && t.category) counts.set(t.category, (counts.get(t.category) || 0) + 1); });
    return counts;
  }, [transactions]);
  const list = categories.filter((c) => c && c.name && (c.type || 'expense') === type);
  const spendCount = categories.filter((c) => c && (c.type || 'expense') === 'expense').length;
  const incomeCount = categories.filter((c) => c && c.type === 'income').length;

  const [form, setForm] = useState(null); // { original?, name, icon, color }
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(null);
  const [toast, setToast] = useState(null);
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  const say = (title, detail) => { clearTimeout(timer.current); setToast({ title, detail, at: Date.now() }); timer.current = setTimeout(() => setToast(null), 4500); };

  const openNew = () => { setForm({ name: '', icon: type === 'income' ? '💼' : '📦', color: '#6b7280' }); setError(''); setConfirm(null); };
  const openEdit = (c) => { setForm({ original: c, name: c.name, icon: c.icon || '📦', color: c.color || '#6b7280' }); setError(''); setConfirm(null); window.scrollTo({ top: 0, behavior: 'smooth' }); };

  const name = form ? form.name.replace(/\s+/g, ' ').trim() : '';
  const renamed = form && form.original && name !== form.original.name;
  const usedByOriginal = form && form.original ? usage.get(form.original.name) || 0 : 0;
  let problem = '';
  if (form) {
    if (!name) problem = 'Give it a name.';
    else if (name.toLowerCase() === 'all') problem = '“All” is used by filters, so pick another name.';
    else if (categories.some((c) => c && c.name && c.name.toLowerCase() === name.toLowerCase() && !(form.original && c.name === form.original.name))) problem = `There’s already a category called ${name}.`;
  }

  const submit = async (e) => {
    e.preventDefault();
    if (!form || problem || busy) return;
    setBusy('form'); setError('');
    try {
      if (form.original) {
        await updateCategory(form.original.name, { name, icon: form.icon, color: form.color, type: form.original.type || type }, form.original.type || type);
        say('Category saved', renamed ? `${form.original.name} is now ${name}` : name);
      } else {
        await addCategory({ name, icon: form.icon, color: form.color, type });
        say('Category added', `${name} · ${type === 'income' ? 'income' : 'spending'}`);
      }
      setForm(null);
    } catch (err) {
      console.error('Spentro: category save failed', err);
      setError(err && err.message && /already exists/i.test(err.message) ? `There’s already a category called ${name}.` : "Couldn't save the category. Check your connection and try again.");
    } finally { setBusy(null); }
  };

  const remove = async (c) => {
    setBusy(c.name); setError('');
    try {
      await deleteCategory(c.name, c.type || type);
      setConfirm(null);
      say('Category deleted', c.name);
    } catch (err) {
      console.error('Spentro: category delete failed', err);
      setError(err && err.message && /used in transactions/i.test(err.message) ? `${c.name} is used by entries, so it can't be deleted.` : "Couldn't delete the category. Check your connection and try again.");
    } finally { setBusy(null); }
  };

  return (
    <>
      <div className="sp-topbar">
        <BackLink to="/settings" label="Back to settings" />
        <button type="button" className="sp-btn sp-btn-dark sp-btn-sm" onClick={() => (form ? setForm(null) : openNew())} aria-expanded={!!form} style={{ height: 46 }}>
          {form ? 'Close' : <><Ico d={P.plus} size={16} stroke={2.4} />New category</>}
        </button>
      </div>
      <header className="sp-rise" style={{ padding: '10px 24px 0', fontFamily: 'var(--sp-display)', letterSpacing: '-0.025em' }}>
        <h1 style={{ margin: 0, fontSize: 34, fontWeight: 600 }}>Categories</h1>
        <p style={{ margin: 0, fontSize: 20, color: '#6B807C' }}>{spendCount} spending · {incomeCount} income</p>
      </header>

      <div style={{ padding: '16px 16px 0' }}>
        <Seg label="Category type" value={type} onChange={(v) => { setType(v); setForm(null); setConfirm(null); setError(''); }} options={[{ id: 'expense', label: 'Spending' }, { id: 'income', label: 'Income' }]} />
      </div>

      {form && (
        <form className="sp-card sp-rise" aria-label={form.original ? `Edit ${form.original.name}` : 'New category'} onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <Chip name={name || 'New'} icon={form.icon} color={form.color} />
            <div style={{ minWidth: 0 }}>
              <h2 className="sp-h2" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name || (form.original ? form.original.name : 'New category')}</h2>
              <span className="sp-help">{form.original ? 'Edit category' : `New ${type === 'income' ? 'income' : 'spending'} category`}</span>
            </div>
          </div>
          <label className="sp-field">Name
            <input className="sp-input" type="text" autoFocus maxLength={20} placeholder={type === 'income' ? 'Salary, Rent received' : 'Groceries, Fuel, Gym'} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </label>
          <div className="sp-field" role="group" aria-label="Icon">Icon
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 6 }}>
              {ICONS.map((ic) => (
                <button key={ic} type="button" aria-pressed={form.icon === ic} aria-label={`Icon ${ic}`} onClick={() => setForm({ ...form, icon: ic })}
                  style={{ height: 44, borderRadius: 14, fontSize: 21, background: form.icon === ic ? '#E2F5F0' : '#F7FAF9', border: `2px solid ${form.icon === ic ? '#0F766E' : 'transparent'}` }}>{ic}</button>
              ))}
            </div>
          </div>
          <div className="sp-field" role="group" aria-label="Colour">Colour
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, minmax(0, 1fr))', gap: 8 }}>
              {COLORS.map((col) => (
                <button key={col} type="button" aria-pressed={form.color === col} aria-label={`Colour ${col}`} onClick={() => setForm({ ...form, color: col })}
                  style={{ height: 44, borderRadius: 14, background: col, boxShadow: form.color === col ? '0 0 0 3px #FFFFFF, 0 0 0 5px #0A1F1C' : 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#FFFFFF' }}>
                  {form.color === col && <Ico d={P.check} size={16} stroke={3} />}
                </button>
              ))}
            </div>
          </div>
          {name && isBuiltInCategory(name) && <p className="sp-help" style={{ margin: 0 }}>Spentro shows its own icon for {name}, so the icon and colour above are only used in the classic layout.</p>}
          {renamed && usedByOriginal > 0 && (
            <Note tone="warn">{plural(usedByOriginal, 'entry is', 'entries are')} filed under {form.original.name}. They keep that name, and so does its budget; only new entries use {name}.</Note>
          )}
          {problem && name && <p className="sp-help" style={{ margin: 0, color: '#9F3412' }}>{problem}</p>}
          {error && <Note tone="error">{error}</Note>}
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="sp-btn sp-btn-ghost" onClick={() => { setForm(null); setError(''); }}>Cancel</button>
            <button type="submit" className="sp-btn sp-btn-dark" disabled={!!problem || busy === 'form'} style={{ flex: 1 }}>{busy === 'form' ? 'Saving…' : form.original ? 'Save changes' : 'Add category'}</button>
          </div>
        </form>
      )}
      {!form && error && <Note tone="error" style={{ margin: '14px 16px 0' }}>{error}</Note>}

      <section className="sp-card sp-rise sp-d1" aria-label={`${type === 'income' ? 'Income' : 'Spending'} categories`} style={{ padding: '6px 16px' }}>
        {list.length === 0 && (
          <div className="sp-empty" style={{ padding: '24px 4px' }}>
            <strong style={{ fontSize: 16, fontWeight: 600 }}>No {type === 'income' ? 'income' : 'spending'} categories yet</strong>
            <span style={{ fontSize: 13, color: '#526663', lineHeight: 1.5 }}>{type === 'income' ? 'Add one such as Salary or Freelance to sort what comes in.' : 'Add your first category to sort your spending.'}</span>
            <button type="button" className="sp-btn sp-btn-dark" onClick={openNew} style={{ marginTop: 6 }}>New category</button>
          </div>
        )}
        {list.map((c, i) => {
          const used = usage.get(c.name) || 0;
          const fixed = BUILT_IN.has(c.name.toLowerCase());
          return (
            <div key={c.name} style={{ position: 'relative', borderBottom: i === list.length - 1 ? 0 : '1px solid #EDF3F1' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 68, padding: '8px 0' }}>
                <Chip name={c.name} icon={c.icon} color={c.color} />
                <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <strong style={{ fontSize: 15, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.name}</strong>
                  <span style={{ fontSize: 12, color: '#526663' }}>{used ? plural(used, 'entry', 'entries') : 'Not used yet'}</span>
                </span>
                {fixed ? (
                  <span className="sp-badge" style={{ height: 30, background: '#F3F7F6', color: '#526663' }}>Built in</span>
                ) : (
                  <span style={{ display: 'flex', gap: 6 }}>
                    <button type="button" onClick={() => openEdit(c)} aria-label={`Edit ${c.name}`} style={{ width: 44, height: 44, borderRadius: 999, background: '#F3F7F6', color: '#0A1F1C', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Ico d={P.pencil} size={16} stroke={2.2} /></button>
                    {used === 0 && (
                      <button type="button" onClick={() => { setConfirm(c.name); setForm(null); }} aria-label={`Delete ${c.name}`} style={{ width: 44, height: 44, borderRadius: 999, background: '#FDEDE7', color: '#9F3412', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Ico d={P.trash} size={16} stroke={2.2} /></button>
                    )}
                  </span>
                )}
              </div>
              {confirm === c.name && (
                <div className="sp-pop" role="alertdialog" aria-label={`Delete ${c.name}?`} style={{ margin: '0 0 12px', padding: 16, borderRadius: 22, background: '#0A1F1C', color: '#FFFFFF', display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <strong style={{ fontSize: 15 }}>Delete {c.name}?</strong>
                  <span style={{ fontSize: 13, color: '#9FC9BF' }}>No entries use it. This can’t be undone.</span>
                  <span style={{ display: 'flex', gap: 8 }}>
                    <button type="button" className="sp-btn" autoFocus onClick={() => setConfirm(null)} style={{ flex: 1, background: '#FFFFFF', color: '#0A1F1C' }}>Keep</button>
                    <button type="button" className="sp-btn" disabled={busy === c.name} onClick={() => remove(c)} style={{ flex: 1, background: '#C2410C', color: '#FFFFFF' }}>{busy === c.name ? 'Deleting…' : 'Delete'}</button>
                  </span>
                </div>
              )}
            </div>
          );
        })}
      </section>
      <p className="sp-help" style={{ margin: '12px 24px 0', lineHeight: 1.5 }}>
        Built-in categories come with Spentro and can’t be changed. A category can be deleted once no entries use it.
      </p>
      <div className="sp-spacer" />
      {toast && <Toast key={toast.at} title={toast.title} detail={toast.detail} />}
    </>
  );
}
