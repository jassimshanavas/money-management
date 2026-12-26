import React, { useMemo, useRef, useState } from 'react';
import { Ico } from './kit';
import { P } from './icons';
import { navigate } from '../router';
import { matchTags, tagKey, cleanTag } from '../lib/tags';

// Choose tags as chips. Typing shows the tags already used that fit (so the
// same tag is picked rather than typed again a new way); a new tag that looks
// like one already used offers that one instead. Enter or a comma adds what
// is typed. `suggested` are tags that fit the description.
export default function TagPicker({ tags, onChange, book, suggested = [], autoFocus = false, label = 'Tags', onEnter, tidy = false }) {
  const [text, setText] = useState('');
  const inputRef = useRef(null);
  const keys = new Set(tags.map((t) => { const e = book.find(t); return e ? e.key : tagKey(t); }));
  const has = (name) => { const e = book.find(name); return keys.has(e ? e.key : tagKey(name)); };
  const addTag = (name) => {
    const clean = cleanTag(name);
    if (!clean) return;
    const shown = book.canon(clean);
    if (!has(shown)) onChange([...tags, shown]);
    setText('');
    if (inputRef.current) inputRef.current.focus();
  };
  const remove = (name) => onChange(tags.filter((t) => t !== name));
  const typed = text.replace(/,/g, '').trim();
  const found = useMemo(() => (typed ? matchTags(typed, book, tags, 6) : { list: [], exact: null, close: null }), [typed, book, tags]);
  const top = useMemo(() => book.list.filter((e) => !e.hidden && e.count > 0).slice(0, 14), [book]);
  const ideas = suggested.filter((s) => !has(s.name)).slice(0, 6);
  const popular = top.filter((e) => !has(e.name) && !ideas.some((s) => tagKey(s.name) === e.key)).slice(0, ideas.length ? 6 : 10);

  const onKey = (e) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      if (typed) addTag(found.exact ? found.exact.name : typed);
      else if (e.key === 'Enter' && onEnter) onEnter();
    } else if (e.key === 'Backspace' && !text && tags.length) {
      remove(tags[tags.length - 1]);
    }
  };
  const chip = (name, onClick, tone = 'plain', extra) => (
    <button key={`${tone}-${name}`} type="button" onClick={onClick} aria-label={tone === 'on' ? `Remove #${name}` : `Add #${name}`}
      style={{ flex: 'none', height: 38, padding: tone === 'on' ? '0 8px 0 13px' : '0 13px', borderRadius: 999, border: `1px solid ${tone === 'on' ? '#0B3F38' : tone === 'idea' ? '#BFE6DC' : '#DCE8E5'}`, background: tone === 'on' ? '#0B3F38' : tone === 'idea' ? '#E2F5F0' : '#FFFFFF', color: tone === 'on' ? '#FFFFFF' : '#0A1F1C', display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap' }}>
      {tone !== 'on' && <Ico d={P.plus} size={12} stroke={2.6} color={tone === 'idea' ? '#0F766E' : '#6B807C'} />}
      #{name}
      {extra && <span style={{ fontSize: 11, fontWeight: 500, color: tone === 'on' ? '#9FC9BF' : '#6B807C' }}>{extra}</span>}
      {tone === 'on' && <span aria-hidden="true" style={{ width: 22, height: 22, borderRadius: 999, background: 'rgba(255,255,255,.14)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}><Ico d={P.close} size={11} stroke={2.8} /></span>}
    </button>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div onClick={() => inputRef.current && inputRef.current.focus()} style={{ minHeight: 54, padding: 7, borderRadius: 16, border: '1px solid #CFE0DC', background: '#F7FAF9', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, cursor: 'text' }}>
        {tags.map((t) => chip(t, (e) => { e.stopPropagation(); remove(t); }, 'on'))}
        <input
          ref={inputRef}
          type="text"
          aria-label={label}
          value={text}
          autoFocus={autoFocus}
          onChange={(e) => {
            const v = e.target.value.replace(/^#/, '');
            if (v.includes(',')) { v.split(',').slice(0, -1).forEach((p) => p.trim() && addTag(p)); setText(v.split(',').pop()); } else setText(v);
          }}
          onKeyDown={onKey}
          placeholder={tags.length ? 'Add another' : 'Type a tag, e.g. vi, lulu'}
          autoCapitalize="none"
          autoComplete="off"
          style={{ flex: '1 1 120px', minWidth: 90, height: 38, padding: '0 8px', border: 'none', background: 'transparent', fontSize: 15, outline: 'none', color: '#0A1F1C' }}
        />
      </div>

      {typed ? (
        <div role="group" aria-label="Matching tags" style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {found.exact && !has(found.exact.name) && chip(found.exact.name, () => addTag(found.exact.name), 'idea', `${found.exact.count}×`)}
          {found.list.filter((e) => !found.exact || e.key !== found.exact.key).map((e) => chip(e.name, () => addTag(e.name), 'plain', `${e.count}×`))}
          {found.close && !found.exact && (
            <span style={{ width: '100%', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, fontSize: 12, color: '#7A4700' }}>
              Did you mean {chip(found.close.name, () => addTag(found.close.name), 'idea', `${found.close.count}×`)}?
            </span>
          )}
          {!found.exact && (
            <button type="button" onClick={() => addTag(typed)} style={{ flex: 'none', height: 38, padding: '0 13px', borderRadius: 999, border: '1px dashed #9FC9BF', background: '#FFFFFF', color: '#0B4F46', fontSize: 13, fontWeight: 600 }}>
              New tag #{cleanTag(typed)}
            </button>
          )}
        </div>
      ) : (
        <>
          {ideas.length > 0 && (
            <div role="group" aria-label="Suggested tags" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span style={{ fontSize: 11.5, fontWeight: 600, color: '#37524E' }}>Fits this entry</span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>{ideas.map((s) => chip(s.name, () => addTag(s.name), 'idea'))}</div>
            </div>
          )}
          {popular.length > 0 && (
            <div role="group" aria-label="Your tags" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span style={{ fontSize: 11.5, fontWeight: 600, color: '#37524E' }}>Used most</span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>{popular.map((e) => chip(e.name, () => addTag(e.name)))}</div>
            </div>
          )}
        </>
      )}
      {tidy && <button type="button" onClick={() => navigate('/tags')} style={{ alignSelf: 'flex-start', display: 'inline-flex', alignItems: 'center', gap: 6, height: 32, padding: 0, background: 'none', color: '#0F766E', fontSize: 12, fontWeight: 600 }}>
        <Ico d={P.sliders} size={14} stroke={2.2} />Tidy your tags
      </button>}
    </div>
  );
}
