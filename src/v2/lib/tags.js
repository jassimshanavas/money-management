import { parseISO, differenceInCalendarDays } from 'date-fns';

// Tags. An entry keeps its tags as one text field, `tag` ("Mine, vi"), the
// way the classic screens save and show it, so that field never changes
// shape: several tags are written as a comma list. Spentro reads it as a set
// of tags, one per comma, and treats spellings that differ only in capitals
// or spaces (Vi, VI, vi) as one tag.
//
// The person can tidy tags without any entry being rewritten: rules kept in
// the account's settings as tagRules, a list saved whole through the existing
// updateSettings, say that one tag is another (merge "mine" into "me"), that
// a tag is hidden (not shown or suggested), or that two that look alike are
// different. The classic app doesn't read them.
//
// Some tags are markers the app itself sets (transfer, bill-payment, emi-…).
// Those stay as they are and are never shown or suggested as the person's.

export const SYSTEM_TAG = /^(transfer|bill-payment)$|^emi-/i;
export const tagKey = (s) => String(s == null ? '' : s).replace(/^[#\s]+/, '').replace(/\s+/g, ' ').trim().toLowerCase();
export const cleanTag = (s) => String(s == null ? '' : s).replace(/^[#\s]+/, '').replace(/\s+/g, ' ').trim();
export const splitTags = (s) => String(s == null ? '' : s).split(/[,;#\n]+/).map(cleanTag).filter(Boolean);
// The tags written on an entry, as keys, leaving out the app's own markers.
export const plainTags = (t) => [...new Set(splitTags(t && t.tag).map(tagKey).filter((k) => k && !SYSTEM_TAG.test(k)))];
export const tagsText = (list) => [...new Set((list || []).map(cleanTag).filter(Boolean))].join(', ');
// Spaces, dashes and dots taken out: "Wi-Fi", "wifi" and "wi fi" are one.
const squash = (k) => k.replace(/[\s\-_.'’]+/g, '');

const whenOf = (t) => {
  if (!t || !t.date) return null;
  const d = typeof t.date === 'string' ? parseISO(t.date) : t.date.toDate ? t.date.toDate() : new Date(t.date);
  return d && !Number.isNaN(d.getTime()) ? d : null;
};

// Rules from settings, checked so a bad one can't break anything.
export function readRules(raw) {
  const list = Array.isArray(raw) ? raw : [];
  const merges = new Map();
  const names = new Map();
  const hidden = new Set();
  const apart = new Set();
  list.forEach((r) => {
    if (!r || typeof r !== 'object') return;
    if (typeof r.merge === 'string' && typeof r.into === 'string') {
      const a = tagKey(r.merge);
      const b = tagKey(r.into);
      if (a && b && a !== b) merges.set(a, b);
      if (b) names.set(b, cleanTag(r.into));
    } else if (typeof r.name === 'string' && typeof r.key === 'string' && tagKey(r.key) === tagKey(r.name)) {
      names.set(tagKey(r.key), cleanTag(r.name));
    } else if (typeof r.hide === 'string' && tagKey(r.hide)) hidden.add(tagKey(r.hide));
    else if (Array.isArray(r.apart) && r.apart.length === 2) apart.add(pairKey(r.apart[0], r.apart[1]));
  });
  return { list, merges, names, hidden, apart };
}
const pairKey = (a, b) => [tagKey(a), tagKey(b)].sort().join('|');

// Every tag in the entries, with the rules applied: how often and when it
// was used, how it is spelt, and which other spellings were merged into it.
export function tagBook(transactions, rawRules) {
  const rules = readRules(rawRules);
  const root = (k) => {
    let x = k;
    for (let n = 0; n < 8 && rules.merges.has(x); n++) x = rules.merges.get(x);
    return x;
  };
  // Spellings that differ only in spaces or dashes are one tag, kept under
  // the spelling used most.
  const uses = new Map();
  (transactions || []).forEach((t) => {
    if (!t || !t.tag) return;
    splitTags(t.tag).forEach((raw) => { const k0 = tagKey(raw); if (k0 && !SYSTEM_TAG.test(k0)) { const k = root(k0); uses.set(k, (uses.get(k) || 0) + 1); } });
  });
  const main = new Map();
  [...uses.entries()].sort((a, b) => b[1] - a[1] || (/[\s-]/.test(b[0]) ? 1 : 0) - (/[\s-]/.test(a[0]) ? 1 : 0)).forEach(([k]) => { const q = squash(k); if (q && !main.has(q)) main.set(q, k); });
  rules.merges.forEach((to) => { const k = root(to); const q = squash(k); if (q) main.set(q, k); });
  const keyOf = (k0) => { const k = root(k0); return main.get(squash(k)) || k; };
  const byKey = new Map();
  (transactions || []).forEach((t) => {
    if (!t || !t.tag) return;
    const when = whenOf(t);
    splitTags(t.tag).forEach((raw) => {
      const k0 = tagKey(raw);
      if (!k0 || SYSTEM_TAG.test(k0)) return;
      const k = keyOf(k0);
      let e = byKey.get(k);
      if (!e) { e = { key: k, count: 0, spell: {}, keys: {}, cats: {}, types: {}, first: null, last: null }; byKey.set(k, e); }
      e.count += 1;
      e.spell[raw] = (e.spell[raw] || 0) + 1;
      e.keys[k0] = (e.keys[k0] || 0) + 1;
      if (t.category) e.cats[t.category] = (e.cats[t.category] || 0) + 1;
      e.types[t.type] = (e.types[t.type] || 0) + 1;
      if (when) {
        if (!e.first || when < e.first) e.first = when;
        if (!e.last || when > e.last) e.last = when;
      }
    });
  });
  // A merge target nobody has used yet still exists once something is merged into it.
  rules.merges.forEach((to) => {
    const k = keyOf(to);
    if (!byKey.has(k)) byKey.set(k, { key: k, count: 0, spell: {}, keys: {}, cats: {}, types: {}, first: null, last: null });
  });
  const list = [...byKey.values()].map((e) => {
    const spellings = Object.entries(e.spell).sort((a, b) => b[1] - a[1] || (/^\p{Lu}/u.test(b[0]) ? 1 : 0) - (/^\p{Lu}/u.test(a[0]) ? 1 : 0));
    const name = rules.names.get(e.key) || (spellings[0] && spellings[0][0]) || e.key;
    return { ...e, name, hidden: rules.hidden.has(e.key), merged: Object.keys(e.keys).filter((k) => k !== e.key && squash(k) !== squash(e.key)), spellings: spellings.map(([sp]) => sp) };
  }).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  const index = new Map(list.map((e) => [e.key, e]));
  // The tag a typed or saved spelling stands for, or null if it is new.
  const find = (raw) => {
    const k = tagKey(raw);
    return k ? index.get(keyOf(k)) || null : null;
  };
  return {
    list, rules, root: keyOf, find,
    get: (raw) => find(raw),
    // The name to show and save for a spelling: the tag's own name if it is known.
    canon: (raw) => { const e = find(raw); return e ? e.name : cleanTag(raw); },
    isHidden: (raw) => { const e = find(raw); return !!(e && e.hidden); },
  };
}

// An entry's tags as the book names them, in order, each once.
export function tagsOf(t, book, { withHidden = false } = {}) {
  const out = [];
  const seen = new Set();
  splitTags(t && t.tag).forEach((raw) => {
    const k0 = tagKey(raw);
    if (!k0 || SYSTEM_TAG.test(k0)) return;
    const e = book ? book.find(raw) : null;
    const key = e ? e.key : k0;
    if (seen.has(key) || (!withHidden && e && e.hidden)) return;
    seen.add(key);
    out.push(e ? e.name : cleanTag(raw));
  });
  return out;
}
// Keys for matching (merged spellings count as one).
export const tagKeysOf = (t, book) => {
  const out = new Set();
  splitTags(t && t.tag).forEach((raw) => {
    const k0 = tagKey(raw);
    if (!k0 || SYSTEM_TAG.test(k0)) return;
    const e = book ? book.find(raw) : null;
    out.add(e ? e.key : k0);
  });
  return [...out];
};
// What to save for a list of typed tags: each in the book's spelling, once,
// keeping any app marker the entry already had.
export function saveText(list, book, previous = '') {
  const keep = splitTags(previous).filter((x) => SYSTEM_TAG.test(tagKey(x)));
  const seen = new Set();
  const out = [];
  (list || []).forEach((raw) => {
    const name = book ? book.canon(raw) : cleanTag(raw);
    const k = tagKey(name);
    if (!k || seen.has(k)) return;
    seen.add(k);
    out.push(name);
  });
  return tagsText([...keep, ...out]);
}

// Letters apart (2 meaning two or more): a typo is one.
export const lev = (a, b) => {
  if (Math.abs(a.length - b.length) > 1) return 2;
  const m = a.length;
  const n = b.length;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
};
// Why two tag keys look like one: the same but for spaces or dashes, one the
// plural of the other, or one letter apart (a typo). Names with numbers in
// them (kzh, kzh2) are left alone.
export function lookAlike(a, b) {
  if (!a || !b || a === b) return null;
  const sa = squash(a);
  const sb = squash(b);
  if (!sa || !sb) return null;
  if (sa === sb) return 'space';
  if (/\d/.test(sa + sb)) return null;
  if (sa + 's' === sb || sb + 's' === sa || sa + 'es' === sb || sb + 'es' === sa) return 'plural';
  if ((sa.endsWith('ies') && sa.slice(0, -3) + 'y' === sb) || (sb.endsWith('ies') && sb.slice(0, -3) + 'y' === sa)) return 'plural';
  if (Math.min(sa.length, sb.length) >= 5 && lev(sa, sb) === 1) return 'typo';
  return null;
}
export const WHY = { space: 'Same but for a space or dash', plural: 'One is the plural', typo: 'One letter apart' };

// Groups of tags that look like one tag, each to be merged into the one used
// most. Pairs the person said are different are left out.
export function lookalikes(book) {
  const items = book.list.filter((e) => e.count > 0);
  const parent = new Map(items.map((e) => [e.key, e.key]));
  const top = (k) => { let x = k; while (parent.get(x) !== x) x = parent.get(x); return x; };
  const why = new Map();
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i];
      const b = items[j];
      if (book.rules.apart.has(pairKey(a.key, b.key))) continue;
      const w = lookAlike(a.key, b.key);
      if (!w) continue;
      const ra = top(a.key);
      const rb = top(b.key);
      if (ra !== rb) parent.set(rb, ra);
      why.set(b.key, w);
      if (!why.has(a.key)) why.set(a.key, w);
    }
  }
  const groups = new Map();
  items.forEach((e) => { if (!why.has(e.key)) return; const r = top(e.key); (groups.get(r) || groups.set(r, []).get(r)).push(e); });
  return [...groups.values()].filter((g) => g.length >= 2).map((g) => {
    // The one used most; on a tie the longer spelling, since a typo usually drops a letter.
    const sorted = [...g].sort((a, b) => b.count - a.count || b.key.length - a.key.length);
    const into = sorted[0];
    return { into, from: sorted.slice(1), why: WHY[why.get(sorted[1].key)] || WHY.typo, count: g.reduce((s, e) => s + e.count, 0) };
  }).sort((a, b) => b.count - a.count);
}

// Tags that add little: ones that only repeat the entry's category (#petrol
// on Petrol), ones that are just a number, and ones used once a while ago.
export function quietTags(book, categories = [], now = new Date()) {
  const cats = new Set((categories || []).map((c) => tagKey(c && c.name)).filter(Boolean));
  const sameAsCategory = [];
  const numbers = [];
  const once = [];
  book.list.forEach((e) => {
    if (e.hidden || e.count === 0) return;
    const onlyCat = Object.keys(e.cats);
    if (cats.has(e.key) && onlyCat.length && onlyCat.every((c) => tagKey(c) === e.key)) sameAsCategory.push(e);
    else if (/^[\d.,\s₹$]+$/.test(e.key)) numbers.push(e);
    else if (e.count === 1 && e.last && differenceInCalendarDays(now, e.last) > 60) once.push(e);
  });
  return { sameAsCategory, numbers, once };
}

// Words of a description, for matching what is typed against past entries.
const STOP = new Set(['the', 'for', 'and', 'to', 'of', 'a', 'an', 'in', 'on', 'at', 'with', 'from', 'by']);
export const wordsOf = (s) => String(s || '').toLowerCase().replace(/(\p{L})-(\p{L})/gu, '$1$2').split(/[^\p{L}\p{N}]+/u).filter((w) => w && !STOP.has(w));

// Past entries indexed once for the suggestions below.
export function entryIndex(transactions, book) {
  const out = [];
  const df = new Map();
  (transactions || []).forEach((t) => {
    if (!t || t.isTransfer || !(t.type === 'expense' || t.type === 'income') || /^(transfer|bill-payment|emi-)/i.test(String(t.tag || '').trim())) return;
    const desc = String(t.description || '').replace(/\s+/g, ' ').trim();
    const when = whenOf(t);
    const words = wordsOf(desc);
    new Set(words).forEach((w) => df.set(w, (df.get(w) || 0) + 1));
    out.push({ t, desc, key: desc.toLowerCase(), words, tags: tagsOf(t, book), when });
  });
  // How rare each word is: "mine" says more than "recharge".
  out.idf = (w) => Math.log(1 + out.length / (df.get(w) || 1));
  return out;
}

const weight = (when, now) => (when ? 1 / (1 + Math.max(0, differenceInCalendarDays(now, when)) / 90) : 0.2);
// Each typed word must start a word of the name (the last one may be half typed).
const fits = (typed, words) => typed.every((w) => words.some((x) => x.startsWith(w)));

// Past descriptions that fit what is typed, most used and most recent first,
// with the category, tags and amount they were last saved with.
export function suggestNames({ text, type, index, now = new Date(), limit = 5 }) {
  const typed = wordsOf(text);
  if (!typed.length) return [];
  const exact = String(text || '').trim().toLowerCase();
  const groups = new Map();
  index.forEach((x) => {
    if (!x.desc || (type && x.t.type !== type) || !fits(typed, x.words)) return;
    let g = groups.get(x.key);
    if (!g) { g = { key: x.key, score: 0, count: 0, latest: null, cats: {} }; groups.set(x.key, g); }
    g.count += 1;
    g.score += weight(x.when, now);
    if (x.t.category) g.cats[x.t.category] = (g.cats[x.t.category] || 0) + 1;
    if (!g.latest || (x.when && (!g.latest.when || x.when > g.latest.when))) g.latest = x;
  });
  return [...groups.values()]
    .filter((g) => g.key !== exact || g.count > 1)
    .map((g) => {
      const first = g.latest.words[0] || '';
      const lead = first.startsWith(typed[0]) ? 0.5 : 0;
      const category = Object.entries(g.cats).sort((a, b) => b[1] - a[1])[0];
      return { description: g.latest.desc, category: category ? category[0] : g.latest.t.category, tags: g.latest.tags, amount: Number(g.latest.t.amount) || 0, walletId: g.latest.t.walletId, count: g.count, last: g.latest.when, score: g.score + lead };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

// Tags that fit a description: tags whose name is in it (#lulu for "Lulu
// grocery"), then tags used on past entries with the same words, then tags
// often used in the category. Hidden tags and ones already chosen are left out.
export function suggestTags({ text, category, type, index, book, have = [], now = new Date(), limit = 6 }) {
  const typed = wordsOf(text);
  const chosen = new Set((have || []).map((h) => { const e = book && book.find(h); return e ? e.key : tagKey(h); }));
  const score = new Map();
  const add = (name, v, why) => {
    const e = book ? book.find(name) : null;
    const key = e ? e.key : tagKey(name);
    if (!key || chosen.has(key) || (e && e.hidden) || SYSTEM_TAG.test(key) || (category && key === tagKey(category))) return;
    const s = score.get(key) || { name: e ? e.name : cleanTag(name), v: 0, why };
    s.v += v;
    if (why === 'name') s.why = 'name';
    score.set(key, s);
  };
  if (typed.length && book) {
    const joined = ` ${typed.join(' ')} `;
    const flat = typed.join('');
    book.list.forEach((e) => {
      if (e.hidden || e.count === 0) return;
      const kw = wordsOf(e.key);
      if (!kw.length) return;
      const inText = kw.length === 1 ? typed.includes(kw[0]) : joined.includes(` ${kw.join(' ')} `) || flat.includes(kw.join(''));
      if (inText) add(e.name, 6 + Math.min(4, e.count / 10), 'name');
    });
  }
  if (typed.length) {
    // Past entries that share words, rare words counting most; their tags.
    const idf = typeof index.idf === 'function' ? index.idf : () => 1;
    const whole = typed.slice(0, -1);
    const last = typed[typed.length - 1];
    const want = typed.reduce((a, w) => a + idf(w), 0);
    index.forEach((x) => {
      if ((type && x.t.type !== type) || !x.tags.length) return;
      let hits = 0;
      whole.forEach((w) => { if (x.words.includes(w)) hits += idf(w); });
      const tail = x.words.find((w) => (last.length >= 3 ? w.startsWith(last) : w === last));
      if (tail) hits += idf(tail);
      if (!hits) return;
      const has = x.words.reduce((a, w) => a + idf(w), 0);
      const v = (hits / Math.max(want, has, 1e-6)) * weight(x.when, now) * (category && x.t.category === category ? 1.5 : 1);
      x.tags.forEach((g) => add(g, v * 3, 'like'));
    });
  }
  if (category) {
    index.forEach((x) => {
      if (x.t.category !== category || (type && x.t.type !== type)) return;
      x.tags.forEach((g) => add(g, 0.25 * weight(x.when, now), 'category'));
    });
  }
  return [...score.values()].filter((s) => s.v >= 0.12).sort((a, b) => b.v - a.v).slice(0, limit).map((s) => ({ name: s.name, why: s.why }));
}

// The known tags that start with what is typed (or have a word that does),
// most used first; and, when the typed tag is new but looks like one already
// used, that one.
export function matchTags(text, book, have = [], limit = 8) {
  const k = tagKey(text);
  const chosen = new Set((have || []).map((h) => { const e = book.find(h); return e ? e.key : tagKey(h); }));
  if (!k) return { list: [], exact: null, close: null };
  const exact = book.find(k);
  const list = book.list.filter((e) => e.count > 0 && !e.hidden && !chosen.has(e.key) && (e.key.startsWith(k) || e.key.split(' ').some((w) => w.startsWith(k)) || e.merged.some((m) => m.startsWith(k))))
    .sort((a, b) => (b.key.startsWith(k) ? 1 : 0) - (a.key.startsWith(k) ? 1 : 0) || b.count - a.count)
    .slice(0, limit);
  // A typo while typing: one letter off a tag, or off how one starts ("snak" for snacks).
  let close = null;
  if (!exact && k.length >= 4) {
    close = book.list.find((e) => e.count > 0 && !e.hidden && !chosen.has(e.key) && (lookAlike(e.key, k) || (!list.includes(e) && e.key[0] === k[0] && !/\d/.test(k) && [k.length - 1, k.length, k.length + 1].some((n) => n >= 4 && lev(k, e.key.slice(0, n)) === 1)))) || null;
  }
  return { list, exact, close };
}
