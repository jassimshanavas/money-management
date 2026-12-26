import React, { useEffect, useMemo, useRef, useState } from 'react';
import { format } from 'date-fns';
import { useApp } from '../../hooks/useAppContext';
import { navigate } from '../router';
import { BackLink, Ico, Note, Sheet, Toast } from '../ui/kit';
import { P } from '../ui/icons';
import { useTags } from '../lib/useTags';
import { lookalikes, quietTags, tagKey, cleanTag } from '../lib/tags';

// Tidy the tags already used: merge ones that are one tag spelt different
// ways, hide ones that add little, rename. All of it is kept as rules in
// settings (useTags); no entry is rewritten, so nothing saved is lost, and
// every change can be undone.

const SHOW = 40;

export default function Tags() {
  const { categories = [], setSearchQuery, dataLoading } = useApp();
  const tagsApi = useTags();
  const { book, rules } = tagsApi;
  const [toast, setToast] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(null);
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(SHOW);
  const [onceOpen, setOnceOpen] = useState(false);
  const [barsOn, setBarsOn] = useState(false);
  const timer = useRef(null);
  useEffect(() => { const t = setTimeout(() => setBarsOn(true), 120); return () => { clearTimeout(t); clearTimeout(timer.current); }; }, []);

  const used = useMemo(() => book.list.filter((e) => e.count > 0), [book]);
  const groups = useMemo(() => lookalikes(book), [book]);
  const quiet = useMemo(() => quietTags(book, categories), [book, categories]);
  const tagged = used.reduce((s, e) => s + e.count, 0);
  const hidden = used.filter((e) => e.hidden);
  const top = used.filter((e) => !e.hidden).slice(0, 6);
  const max = top.length ? top[0].count : 1;

  const say = (title, detail, before) => {
    clearTimeout(timer.current);
    setToast({ title, detail, undo: before, at: Date.now() });
    timer.current = setTimeout(() => setToast(null), 6000);
  };
  // Every change saves the whole rule list; Undo puts the one before back.
  const act = async (fn, title, detail) => {
    const before = rules;
    setBusy(true); setError('');
    try { await fn(); say(title, detail, before); } catch (err) { console.error('Spentro: saving tag rules failed', err); setError("Couldn't save that. Check your connection and try again."); } finally { setBusy(false); }
  };
  const undo = async () => {
    const before = toast && toast.undo;
    setToast(null);
    if (!before) return;
    try { await tagsApi.restore(before); say('Undone', 'Your tags are as they were'); } catch (err) { console.error('Spentro: undo failed', err); setError("Couldn't undo. Check your connection and try again."); }
  };

  const mergeGroup = (g) => act(() => tagsApi.mergeMany(g.from.map((e) => [e.key, g.into.name])), `Merged into #${g.into.name}`, `${g.from.map((e) => `#${e.name}`).join(', ')} now show as #${g.into.name}`);
  const mergeAll = () => act(() => tagsApi.mergeMany(groups.flatMap((g) => g.from.map((e) => [e.key, g.into.name]))), `${groups.length} merged`, `${groups.reduce((s, g) => s + g.from.length, 0)} tags now show under the one used most`);
  const apart = (g) => act(() => tagsApi.apart(g.from.map((e) => [g.into.key, e.key])), 'Kept apart', `#${g.into.name} and ${g.from.map((e) => `#${e.name}`).join(', ')} won't be suggested again`);
  const hideMany = (list, title) => act(() => tagsApi.hide(list.map((e) => e.key)), title, 'Not shown or suggested. Entries keep them.');

  const q = tagKey(query);
  const all = useMemo(() => used.filter((e) => !q || e.key.includes(q) || e.merged.some((m) => m.includes(q))), [used, q]);
  const openTag = open ? book.find(open) : null;

  if (dataLoading) return <div style={{ padding: 40, textAlign: 'center', color: '#526663' }} role="status">Loading your tags</div>;

  return (
    <>
      <div className="sp-topbar">
        <BackLink to="/menu" label="Back to all features" />
      </div>
      <header className="sp-rise" style={{ padding: '10px 24px 0', fontFamily: 'var(--sp-display)', letterSpacing: '-0.025em' }}>
        <h1 style={{ margin: 0, fontSize: 34, fontWeight: 600 }}>Tags</h1>
        <p style={{ margin: 0, fontSize: 20, color: '#6B807C' }}>{used.length ? `${used.length} tags on ${tagged.toLocaleString('en-IN')} uses` : 'Find and group entries'}</p>
      </header>
      {error && <Note tone="error" style={{ margin: '14px 16px 0' }}>{error}</Note>}

      {used.length === 0 ? (
        <div style={{ margin: '24px 16px', padding: 20, borderRadius: 24, background: '#F3F8F7', fontSize: 13, lineHeight: 1.5, color: '#37524E' }}>
          No tags yet. Add one when you record an entry (#work, #trip, a person or a shop) and they show here.
        </div>
      ) : (
        <>
          <section className="sp-hero sp-rise sp-d1" aria-label="Tags summary">
            <div style={{ padding: '0 12px 14px', display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6 }}>
                {[
                  { k: 'Look alike', v: groups.reduce((s, g) => s + g.from.length, 0), sub: groups.length ? 'to merge' : 'none left' },
                  { k: 'Used once', v: quiet.once.length, sub: 'over 2 months ago' },
                  { k: 'Hidden', v: hidden.length, sub: 'kept on entries' },
                ].map((t) => (
                  <div key={t.k} style={{ padding: '10px 10px 9px', borderRadius: 18, background: 'rgba(255,255,255,.1)', minWidth: 0 }}>
                    <div style={{ fontSize: 11, color: '#C6EEE4' }}>{t.k}</div>
                    <strong style={{ display: 'block', fontFamily: 'var(--sp-display)', fontSize: 26, fontWeight: 600, letterSpacing: '-0.03em' }}>{t.v}</strong>
                    <div style={{ fontSize: 11, color: '#9FC9BF' }}>{t.sub}</div>
                  </div>
                ))}
              </div>
              <div role="list" aria-label="Most used tags" style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                <span style={{ fontSize: 12, color: '#C6EEE4' }}>Most used</span>
                {top.map((e, i) => (
                  <button key={e.key} type="button" role="listitem" onClick={() => setOpen(e.key)} aria-label={`#${e.name}, ${e.count} ${e.count === 1 ? 'use' : 'uses'}. Open`} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 44px', alignItems: 'center', gap: 8, height: 26, padding: 0, background: 'none', color: '#FFFFFF', textAlign: 'left' }}>
                    <span style={{ position: 'relative', height: 26, borderRadius: 8, overflow: 'hidden', background: 'rgba(255,255,255,.07)' }}>
                      <span style={{ position: 'absolute', inset: 0, width: `${Math.max(8, (e.count / max) * 100)}%`, background: 'rgba(140,243,218,.32)', borderRadius: 8, transform: barsOn ? 'scaleX(1)' : 'scaleX(0)', transformOrigin: 'left', transition: `transform .7s var(--sp-out) ${i * 60}ms` }} />
                      <span style={{ position: 'relative', padding: '0 10px', lineHeight: '26px', fontSize: 12.5, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', display: 'block' }}>#{e.name}</span>
                    </span>
                    <span className="sp-money" style={{ fontSize: 12.5, fontWeight: 600, textAlign: 'right' }}>{e.count}</span>
                  </button>
                ))}
              </div>
            </div>
          </section>

          {groups.length > 0 && (
            <section aria-label="Look alike" style={{ padding: '24px 16px 0', display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 10 }}>
                <div style={{ minWidth: 0 }}>
                  <h2 style={{ margin: 0, fontFamily: 'var(--sp-display)', fontSize: 20, fontWeight: 600 }}>Look like one tag</h2>
                  <span style={{ fontSize: 12, color: '#526663' }}>Plurals and typos. Merge them so each is spelt one way.</span>
                </div>
                {groups.length > 1 && <button type="button" className="sp-btn sp-btn-dark sp-btn-sm" disabled={busy} onClick={mergeAll} style={{ flex: 'none', height: 40 }}>Merge all {groups.length}</button>}
              </div>
              <div role="list" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {groups.map((g) => (
                  <article key={g.into.key} role="listitem" aria-label={`#${g.into.name} and ${g.from.map((e) => `#${e.name}`).join(', ')}`} className="sp-rise" style={{ padding: 12, borderRadius: 20, border: '1px solid #E4EEEB', background: '#FFFFFF', display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                      <span className="sp-badge" style={{ height: 30, fontSize: 13, background: '#0B3F38', color: '#FFFFFF' }}>#{g.into.name}<span style={{ fontWeight: 500, color: '#9FC9BF' }}>{g.into.count}</span></span>
                      {g.from.map((e) => (
                        <span key={e.key} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <Ico d={P.back} size={13} stroke={2.4} color="#6B807C" />
                          <span className="sp-badge" style={{ height: 30, fontSize: 13, background: '#F3F8F7', color: '#0A1F1C', border: '1px dashed #B9D3CD' }}>#{e.name}<span style={{ fontWeight: 500, color: '#6B807C' }}>{e.count}</span></span>
                        </span>
                      ))}
                      <span style={{ fontSize: 11.5, color: '#526663' }}>{g.why}</span>
                    </div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button type="button" className="sp-btn sp-btn-dark sp-btn-sm" disabled={busy} onClick={() => mergeGroup(g)} style={{ flex: 1, height: 42 }}>Merge into #{g.into.name}</button>
                      <button type="button" className="sp-btn sp-btn-ghost sp-btn-sm" disabled={busy} onClick={() => apart(g)} style={{ flex: 'none', height: 42 }}>Different</button>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )}

          {(quiet.sameAsCategory.length > 0 || quiet.numbers.length > 0 || quiet.once.length > 0) && (
            <section aria-label="Tags that add little" style={{ padding: '24px 16px 0', display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div>
                <h2 style={{ margin: 0, fontFamily: 'var(--sp-display)', fontSize: 20, fontWeight: 600 }}>Add little</h2>
                <span style={{ fontSize: 12, color: '#526663' }}>Hide them from suggestions and lists. Your entries keep them, and you can show them again.</span>
              </div>
              {[
                { key: 'cat', title: 'Only repeat the category', sub: 'Like #petrol on Petrol entries', list: quiet.sameAsCategory },
                { key: 'num', title: 'Just a number', sub: 'An amount or a count', list: quiet.numbers },
                { key: 'once', title: 'Used once, a while ago', sub: 'More than two months back', list: quiet.once, fold: true },
              ].filter((x) => x.list.length).map((x) => {
                const shown = x.fold && !onceOpen ? x.list.slice(0, 12) : x.list;
                return (
                  <div key={x.key} style={{ padding: 12, borderRadius: 20, background: '#F7FAF9', border: '1px solid #E4EEEB', display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <strong style={{ display: 'block', fontSize: 14, fontWeight: 600 }}>{x.title} · {x.list.length}</strong>
                        <span style={{ fontSize: 11.5, color: '#526663' }}>{x.sub}</span>
                      </div>
                      <button type="button" className="sp-btn sp-btn-ghost sp-btn-sm" disabled={busy} onClick={() => hideMany(x.list, `${x.list.length} hidden`)} style={{ flex: 'none', height: 40 }}>
                        <Ico d={P.eyeOff} size={14} stroke={2.2} />Hide {x.list.length > 1 ? 'all' : ''}
                      </button>
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {shown.map((e) => (
                        <button key={e.key} type="button" onClick={() => setOpen(e.key)} aria-label={`#${e.name}, ${e.count} ${e.count === 1 ? 'use' : 'uses'}. Open`} style={{ height: 32, padding: '0 11px', borderRadius: 999, background: '#FFFFFF', border: '1px solid #DCE8E5', fontSize: 12.5, fontWeight: 600, color: '#0A1F1C' }}>
                          #{e.name} <span style={{ fontWeight: 500, color: '#6B807C' }}>{e.count}</span>
                        </button>
                      ))}
                      {x.fold && x.list.length > 12 && (
                        <button type="button" onClick={() => setOnceOpen(!onceOpen)} aria-expanded={onceOpen} style={{ height: 32, padding: '0 11px', borderRadius: 999, background: 'none', fontSize: 12.5, fontWeight: 600, color: '#0F766E' }}>
                          {onceOpen ? 'Show fewer' : `+${x.list.length - 12} more`}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </section>
          )}

          <section aria-label="All tags" style={{ padding: '24px 16px 120px', display: 'flex', flexDirection: 'column', gap: 10 }}>
            <h2 style={{ margin: 0, fontFamily: 'var(--sp-display)', fontSize: 20, fontWeight: 600 }}>All tags</h2>
            <label style={{ height: 50, borderRadius: 999, background: '#FFFFFF', border: `1px solid ${query ? '#0F766E' : '#DCE8E5'}`, display: 'flex', alignItems: 'center', gap: 8, padding: '0 8px 0 16px' }}>
              <Ico d={P.search} size={17} stroke={2.2} color="#526663" />
              <input type="search" aria-label="Search tags" placeholder="Search tags" value={query} onChange={(e) => { setQuery(e.target.value.replace(/^#/, '')); setLimit(SHOW); }} style={{ flex: 1, minWidth: 0, height: 44, border: 'none', background: 'transparent', fontSize: 15, outline: 'none' }} />
            </label>
            <div role="list" aria-label="Tags" style={{ display: 'flex', flexDirection: 'column' }}>
              {all.slice(0, limit).map((e) => (
                <button key={e.key} type="button" role="listitem" onClick={() => setOpen(e.key)} aria-label={`#${e.name}, ${e.count} ${e.count === 1 ? 'use' : 'uses'}${e.hidden ? ', hidden' : ''}. Open`} style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 56, padding: '8px 4px', borderBottom: '1px solid #EAF1EF', background: 'none', textAlign: 'left', color: '#0A1F1C' }}>
                  <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                      <strong style={{ fontSize: 14.5, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: e.hidden ? '#6B807C' : '#0A1F1C' }}>#{e.name}</strong>
                      {e.hidden && <span className="sp-badge" style={{ background: '#EEF2F1', color: '#526663' }}><Ico d={P.eyeOff} size={10} stroke={2.6} />Hidden</span>}
                    </span>
                    <span style={{ fontSize: 11.5, color: '#526663', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {e.last ? `Last ${format(e.last, 'd MMM yyyy')}` : 'Not used yet'}{e.merged.length ? ` · also ${e.merged.map((m) => `#${m}`).join(', ')}` : ''}
                    </span>
                  </span>
                  <span style={{ flex: 'none', width: 56, height: 6, borderRadius: 3, background: '#EAF1EF', overflow: 'hidden' }} aria-hidden="true">
                    <span style={{ display: 'block', height: '100%', width: `${Math.max(6, (e.count / (used[0] ? used[0].count : 1)) * 100)}%`, background: '#0D9488', borderRadius: 3 }} />
                  </span>
                  <span className="sp-money" style={{ flex: 'none', minWidth: 34, textAlign: 'right', fontSize: 13, fontWeight: 600 }}>{e.count}</span>
                </button>
              ))}
              {all.length === 0 && <span style={{ padding: '16px 4px', fontSize: 13, color: '#526663' }}>No tag has "{query}" in it.</span>}
            </div>
            {all.length > limit && <button type="button" className="sp-btn sp-btn-ghost sp-btn-sm" onClick={() => setLimit(limit + 80)} style={{ alignSelf: 'center', height: 40 }}>Show {Math.min(80, all.length - limit)} more of {all.length}</button>}
            <p style={{ margin: '6px 0 0', fontSize: 12, lineHeight: 1.5, color: '#526663' }}>
              Merging, renaming and hiding change how tags show, match and are suggested in Spentro. Each entry keeps the tag text it was saved with, and the classic layout still shows that text. Tags that differ only in capitals or a space (Vi, VI) are already one.
            </p>
          </section>
        </>
      )}

      {openTag && <TagSheet e={openTag} book={book} api={tagsApi} busy={busy} act={act} onClose={() => setOpen(null)} onEntries={() => { if (typeof setSearchQuery === 'function') setSearchQuery(`#${openTag.name}`); navigate('/history'); }} />}
      {toast && <Toast key={toast.at} title={toast.title} detail={toast.detail} action={toast.undo ? 'Undo' : undefined} onAction={undo} />}
    </>
  );
}

function TagSheet({ e, book, api, busy, act, onClose, onEntries }) {
  const [mode, setMode] = useState(null);
  const [text, setText] = useState(e.name);
  const [pick, setPick] = useState('');
  const cats = Object.entries(e.cats).sort((a, b) => b[1] - a[1]).slice(0, 3);
  const merges = book.rules.list.filter((r) => r.merge && book.find(r.merge) === e && tagKey(r.merge) !== e.key);
  const pk = tagKey(pick);
  const targets = book.list.filter((x) => x.key !== e.key && x.count > 0 && (!pk || x.key.includes(pk))).slice(0, 8);
  const done = (p) => p.then(onClose);
  const rename = () => {
    const name = cleanTag(text);
    if (!name || name === e.name) { setMode(null); return; }
    const other = book.find(name);
    if (tagKey(name) === e.key) done(act(() => api.rename(e.key, name), `Shown as #${name}`, 'Same tag, new spelling'));
    else if (other && other !== e) done(act(() => api.merge(e.key, other.name), `Merged into #${other.name}`, `#${e.name} now shows as #${other.name}`));
    else done(act(() => api.merge(e.key, name), `Renamed to #${name}`, `${e.count} uses now show as #${name}`));
  };
  return (
    <Sheet title={`#${e.name}`} sub={`${e.count} ${e.count === 1 ? 'use' : 'uses'}${e.first && e.last ? ` · ${format(e.first, 'MMM yyyy')} to ${format(e.last, 'MMM yyyy')}` : ''}`} onClose={onClose}>
      {cats.length > 0 && <span style={{ fontSize: 12.5, color: '#37524E' }}>Mostly on {cats.map(([c, n]) => `${c} (${n})`).join(', ')}</span>}
      {(e.spellings.length > 1 || e.merged.length > 0) && (
        <span style={{ fontSize: 12, color: '#526663' }}>Saved as {e.spellings.slice(0, 6).map((sp) => `"${sp}"`).join(', ')}{e.spellings.length > 6 ? ` and ${e.spellings.length - 6} more` : ''}</span>
      )}
      {mode === 'rename' && (
        <div style={{ display: 'flex', gap: 8 }}>
          <input className="sp-input" aria-label="New name" value={text} autoFocus onChange={(ev) => setText(ev.target.value.replace(/^#/, ''))} onKeyDown={(ev) => { if (ev.key === 'Enter') rename(); }} style={{ flex: 1 }} />
          <button type="button" className="sp-btn sp-btn-dark sp-btn-sm" disabled={busy} onClick={rename} style={{ height: 52 }}>Save</button>
        </div>
      )}
      {mode === 'merge' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <input className="sp-input" aria-label="Merge into" placeholder="Find the tag to merge into" value={pick} autoFocus onChange={(ev) => setPick(ev.target.value.replace(/^#/, ''))} />
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {targets.map((x) => (
              <button key={x.key} type="button" disabled={busy} onClick={() => done(act(() => api.merge(e.key, x.name), `Merged into #${x.name}`, `#${e.name} now shows as #${x.name}`))} aria-label={`Merge into #${x.name}`} style={{ height: 38, padding: '0 13px', borderRadius: 999, border: '1px solid #DCE8E5', background: '#FFFFFF', fontSize: 13, fontWeight: 600, color: '#0A1F1C' }}>
                #{x.name} <span style={{ fontWeight: 500, color: '#6B807C' }}>{x.count}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {merges.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span style={{ fontSize: 12, fontWeight: 600, color: '#37524E' }}>Merged into this</span>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {merges.map((r) => (
              <button key={r.merge} type="button" disabled={busy} onClick={() => done(act(() => api.unmerge(r.merge), `#${r.merge} is its own tag again`, 'Its entries show it as before'))} aria-label={`Unmerge #${r.merge}`} style={{ height: 36, padding: '0 12px', borderRadius: 999, background: '#F3F8F7', border: '1px solid #DCE8E5', fontSize: 12.5, fontWeight: 600, color: '#0A1F1C', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                #{r.merge}<span style={{ color: '#9F3412' }}>Unmerge</span>
              </button>
            ))}
          </div>
        </div>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 6 }}>
        {[
          { k: 'rename', label: 'Rename', d: P.pencil, on: () => setMode(mode === 'rename' ? null : 'rename') },
          { k: 'merge', label: 'Merge into', d: P.transfer, on: () => setMode(mode === 'merge' ? null : 'merge') },
          { k: 'hide', label: e.hidden ? 'Show' : 'Hide', d: e.hidden ? P.eye : P.eyeOff, on: () => done(act(() => (e.hidden ? api.show(e.key) : api.hide(e.key)), e.hidden ? `#${e.name} shown again` : `#${e.name} hidden`, e.hidden ? 'Shown and suggested again' : 'Not shown or suggested. Entries keep it.')) },
          { k: 'entries', label: 'Entries', d: P.history, on: onEntries },
        ].map((t) => (
          <button key={t.k} type="button" disabled={busy && t.k === 'hide'} onClick={t.on} aria-pressed={mode === t.k ? true : undefined} style={{ height: 62, borderRadius: 18, border: `1px solid ${mode === t.k ? '#0B3F38' : '#E3EEEB'}`, background: mode === t.k ? '#E2F5F0' : '#F7FAF9', color: '#0A1F1C', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 4, fontSize: 11.5, fontWeight: 600 }}>
            <Ico d={t.d} size={18} stroke={2.1} />{t.label}
          </button>
        ))}
      </div>
    </Sheet>
  );
}
