// Visual identity for categories and wallets in the Spentro interface.
// Built-in category names get line icons; anything else keeps the emoji and
// colour the person chose, so existing custom categories still look like theirs.

const PATHS = {
  food: 'M6 3v7a3 3 0 0 0 6 0V3M9 3v18M17 3c-2 2-3 5-3 8h4v10',
  travel: 'M6 16V6a3 3 0 0 1 3-3h6a3 3 0 0 1 3 3v10H6zm0-5h12M8.500 20l1-4M15.500 20l-1-4',
  bills: 'M13 3 5 14h6l-1 7 8-11h-6z',
  shopping: 'M6 8h12l-1 12H7zM9 8a3 3 0 0 1 6 0',
  fun: 'M4 6h16v12H4zM9 6v12M15 6v12',
  health: 'M12 5v14M5 12h14',
  education: 'M3 9l9-5 9 5-9 5zM7 12v5c3 2 7 2 10 0v-5',
  interest: 'M4 7l6 6 4-4 6 7M15 16h5v-5',
  other: 'M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8',
  transfer: 'M4 8h15l-4-4M20 16H5l4 4',
  salary: 'M3 8h18v12H3zM9 8V5h6v3',
  freelance: 'M4 6h16v10H4zM2 20h20',
  income: 'M12 4v16M6 14l6 6 6-6',
  card: 'M3 7h18v11H3zM3 11h18M7 15h3',
  home: 'M4 11l8-7 8 7v9H4z',
  gift: 'M4 10h16v10H4zM2 7h20v3H2zM12 7v13',
};

const BUILT_IN = {
  food: ['food', '#9A5B00', '#FDF0D5'],
  groceries: ['food', '#9A5B00', '#FDF0D5'],
  travel: ['travel', '#1D4ED8', '#E4ECFD'],
  bills: ['bills', '#B91C1C', '#FCE6E4'],
  'bill payment': ['card', '#0B5A4F', '#E2F5F0'],
  shopping: ['shopping', '#6D28D9', '#EEE7FC'],
  entertainment: ['fun', '#BE185D', '#FCE7F1'],
  healthcare: ['health', '#047857', '#DDF3EC'],
  education: ['education', '#0E7490', '#DDF2F6'],
  interest: ['interest', '#BE123C', '#FDE4E8'],
  transfer: ['transfer', '#0F766E', '#DDF3EC'],
  other: ['other', '#4B5563', '#ECEFF1'],
  salary: ['salary', '#047857', '#DDF3EC'],
  freelance: ['freelance', '#0E7490', '#DDF2F6'],
  rent: ['home', '#7C2D12', '#FDEDE7'],
  gift: ['gift', '#BE185D', '#FCE7F1'],
  gifts: ['gift', '#BE185D', '#FCE7F1'],
};

export const isBuiltInCategory = (name) => Object.prototype.hasOwnProperty.call(BUILT_IN, String(name || '').toLowerCase());

// Returns { d } for a line icon or { emoji } for a custom category, plus ink and tint colours.
export function catLook(name, categories = []) {
  const key = String(name || '').toLowerCase();
  const hit = BUILT_IN[key];
  if (hit) return { d: PATHS[hit[0]], ink: hit[1], tint: hit[2] };
  const cat = categories.find((c) => c.name === name);
  const color = (cat && cat.color) || '#6B7280';
  return { emoji: (cat && cat.icon) || null, d: cat && cat.icon ? null : PATHS.other, ink: color, tint: color + '22' };
}

// The look for a transaction row, honouring transfers and income.
export function txLook(t, categories = []) {
  if (t.isTransfer || t.type === 'transfer') {
    return t.transferType === 'interest' ? catLook('Interest') : catLook('Transfer');
  }
  if (t.tag === 'bill-payment' || t.category === 'Bill Payment') return catLook('Bill Payment');
  const look = catLook(t.category, categories);
  if (t.type === 'income' && !isBuiltInCategory(t.category) && !look.emoji) return { d: PATHS.income, ink: '#0B7A5C', tint: '#DDF3EC' };
  return look;
}

export function displayCategory(t) {
  if (t.isTransfer || t.type === 'transfer') return t.transferType === 'interest' ? 'Interest' : 'Transfer';
  return t.category;
}

// Card art for wallets. Credit cards look metallic; cash wallets take a tint
// from the colour the person picked for the wallet.
const ARTS = {
  credit: 'linear-gradient(135deg,#EDF1F2 0%,#B4C3C5 38%,#EBF0F1 55%,#93A7AA 100%)',
  teal: 'linear-gradient(135deg,#B8F7E8 0%,#4FD8C0 40%,#9CEFDD 58%,#2BB6A0 100%)',
  gold: 'linear-gradient(135deg,#FFF0BC 0%,#E8BE55 40%,#FCE9A8 56%,#C8952A 100%)',
  violet: 'linear-gradient(135deg,#E9E1FF 0%,#A78BFA 40%,#DDD1FE 58%,#7C5CDB 100%)',
  rose: 'linear-gradient(135deg,#FFE1EC 0%,#F472B6 40%,#FCD3E4 58%,#D6457A 100%)',
  blue: 'linear-gradient(135deg,#DCEBFF 0%,#60A5FA 40%,#CFE3FE 58%,#2563EB 100%)',
  green: 'linear-gradient(135deg,#D8F8E8 0%,#34D399 40%,#C9F3DE 58%,#059669 100%)',
};
const COLOR_TO_ART = { '#14b8a6': 'teal', '#f59e0b': 'gold', '#8b5cf6': 'violet', '#ec4899': 'rose', '#3b82f6': 'blue', '#10b981': 'green' };

export function walletArt(wallet) {
  if (!wallet) return ARTS.teal;
  if (wallet.type === 'credit') return ARTS.credit;
  return ARTS[COLOR_TO_ART[String(wallet.color || '').toLowerCase()] || 'teal'];
}

// Coloured shadow that matches the card art.
export function walletGlow(wallet) {
  if (!wallet || wallet.type === 'credit') return 'rgba(60,85,88,.8)';
  const art = COLOR_TO_ART[String(wallet.color || '').toLowerCase()] || 'teal';
  return { teal: 'rgba(13,120,105,.75)', gold: 'rgba(160,115,20,.75)', violet: 'rgba(91,33,182,.6)', rose: 'rgba(190,24,93,.55)', blue: 'rgba(37,99,235,.55)', green: 'rgba(5,150,105,.6)' }[art];
}

export function walletInk(wallet) {
  if (!wallet) return '#04221E';
  if (wallet.type === 'credit') return '#0A1F1C';
  const art = COLOR_TO_ART[String(wallet.color || '').toLowerCase()] || 'teal';
  return { gold: '#2C1D00', violet: '#1E1035', rose: '#3B0A1E', blue: '#0B1E3F', green: '#032B1C', teal: '#04221E' }[art];
}
