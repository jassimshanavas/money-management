import { useMemo } from 'react';
import { useApp } from '../../hooks/useAppContext';
import { tagBook, readRules, tagKey, cleanTag } from './tags';

// The account's tags (tagBook in tags.js) and the rules that tidy them,
// kept in settings as tagRules through the existing updateSettings, which
// merges it into the user record. The list is always saved whole, so a rule
// taken away is really gone. Entries are never rewritten by these.
const EMPTY = [];
export function useTags() {
  const { transactions = [], settings, userData, updateSettings } = useApp();
  const raw = Array.isArray(settings && settings.tagRules) ? settings.tagRules
    : Array.isArray(userData && userData.settings && userData.settings.tagRules) ? userData.settings.tagRules : EMPTY;
  const book = useMemo(() => tagBook(transactions, raw), [transactions, raw]);
  const save = (next) => {
    if (typeof updateSettings !== 'function') return Promise.resolve();
    return Promise.resolve(updateSettings({ tagRules: next.slice(-600) }));
  };
  const without = (pred) => readRules(raw).list.filter((r) => !pred(r));
  return {
    book,
    rules: raw,
    // Make one tag another: its entries show and match as `into`.
    merge: (from, into) => {
      const a = tagKey(from);
      const b = tagKey(into);
      if (!a || !b || a === b) return Promise.resolve();
      const next = without((r) => (r.merge && tagKey(r.merge) === a) || (r.merge && tagKey(r.merge) === b && tagKey(r.into) === a));
      return save([...next, { merge: a, into: cleanTag(into) }]);
    },
    mergeMany: (pairs) => {
      const keys = new Set(pairs.map(([a]) => tagKey(a)));
      const next = without((r) => r.merge && keys.has(tagKey(r.merge)));
      return save([...next, ...pairs.filter(([a, b]) => tagKey(a) && tagKey(b) && tagKey(a) !== tagKey(b)).map(([a, b]) => ({ merge: tagKey(a), into: cleanTag(b) }))]);
    },
    unmerge: (from) => save(without((r) => r.merge && tagKey(r.merge) === tagKey(from))),
    // Show a tag under another spelling of its own name ("vi" as "Vi").
    rename: (key, name) => save([...without((r) => r.name && tagKey(r.key) === tagKey(key)), { key: tagKey(key), name: cleanTag(name) }]),
    hide: (keys) => { const ks = new Set([].concat(keys).map(tagKey)); return save([...without((r) => r.hide && ks.has(tagKey(r.hide))), ...[...ks].map((k) => ({ hide: k }))]); },
    show: (keys) => { const ks = new Set([].concat(keys).map(tagKey)); return save(without((r) => r.hide && ks.has(tagKey(r.hide)))); },
    apart: (pairs) => save([...raw, ...pairs.map(([a, b]) => ({ apart: [tagKey(a), tagKey(b)] }))]),
    restore: (list) => save(Array.isArray(list) ? list : []),
  };
}
