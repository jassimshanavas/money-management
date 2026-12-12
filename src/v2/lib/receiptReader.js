import { GoogleGenerativeAI, SchemaType } from '@google/generative-ai';
import { generateWithFallback, parseJsonReply } from '../../lib/geminiModels';

// Reads a receipt photo with Gemini: the shop, the total, the date and the
// closest spending category. It only suggests; nothing is saved here. Uses
// the same VITE_GEMINI_API_KEY as AI insights.

const API_KEY = import.meta.env.VITE_GEMINI_API_KEY;
export const receiptReaderReady = Boolean(API_KEY && String(API_KEY).startsWith('AIza'));
const genAI = receiptReaderReady ? new GoogleGenerativeAI(API_KEY) : null;

const schemaFor = (names) => ({
  type: SchemaType.OBJECT,
  properties: {
    isReceipt: { type: SchemaType.BOOLEAN, description: 'False if the image is not a receipt, bill or invoice.' },
    merchant: { type: SchemaType.STRING, description: 'Shop or business name as printed. Empty if unreadable.' },
    total: { type: SchemaType.NUMBER, description: 'Final amount paid, after tax and discounts. 0 if unreadable.' },
    date: { type: SchemaType.STRING, description: 'Purchase date as YYYY-MM-DD. Empty if unreadable.' },
    currency: { type: SchemaType.STRING, description: 'ISO 4217 code of the amounts, e.g. INR. Empty if unclear.' },
    category: names.length
      ? { type: SchemaType.STRING, format: 'enum', enum: names, description: 'The closest spending category.' }
      : { type: SchemaType.STRING, description: 'A short spending category.' },
    confidence: { type: SchemaType.NUMBER, description: 'How sure you are of the total and date, from 0 to 1.' },
  },
  required: ['isReceipt', 'merchant', 'total', 'date', 'currency', 'category', 'confidence'],
});

const prompt = (names, currency) => `Read this receipt photo and fill in the JSON fields.
- total: the grand total actually paid (after tax, discounts and round-off), as a plain number with no currency symbol or thousands separators. Not a subtotal.
- merchant: the shop or business name as printed at the top of the receipt.
- date: the purchase date as YYYY-MM-DD. Receipts often print dates day-first (DD/MM/YYYY); the person usually uses ${currency || 'their local currency'}.
- category: ${names.length ? `exactly one of: ${names.join(', ')}.` : 'a short spending category.'}
- If something can't be read, leave text fields empty and use 0 for total.
- If the image isn't a receipt, bill or invoice, set isReceipt to false.`;

// Keeps only values the form can use.
export function tidyReading(raw, names = []) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const total = typeof r.total === 'number' ? r.total : parseFloat(String(r.total || '').replace(/[^0-9.]/g, ''));
  const date = typeof r.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.date.trim()) ? r.date.trim() : '';
  const category = names.find((n) => n.toLowerCase() === String(r.category || '').trim().toLowerCase()) || '';
  const confidence = Number(r.confidence);
  return {
    isReceipt: r.isReceipt !== false,
    merchant: String(r.merchant || '').replace(/\s+/g, ' ').trim().slice(0, 80),
    total: total > 0 && Number.isFinite(total) ? Math.round(total * 100) / 100 : null,
    date,
    currency: /^[A-Za-z]{3}$/.test(String(r.currency || '').trim()) ? String(r.currency).trim().toUpperCase() : '',
    category,
    confidence: Number.isFinite(confidence) ? Math.max(0, Math.min(1, confidence)) : null,
  };
}

// Returns null when Gemini isn't set up; throws when the photo can't be read.
export async function readReceiptWithGemini(dataUrl, { categories = [], currency = '' } = {}) {
  if (!genAI) return null;
  const match = /^data:(image\/[a-z0-9.+-]+);base64,(.+)$/i.exec(dataUrl || '');
  if (!match) throw new Error('Not an image');
  const names = [...new Set(categories.map((c) => (typeof c === 'string' ? c : c && c.name)).filter(Boolean))];
  // A Flash model is quick and cheap for reading a photo; see geminiModels.js for the order.
  const { text } = await generateWithFallback(genAI, [
    { inlineData: { mimeType: match[1], data: match[2] } },
    { text: prompt(names, currency) },
  ], {
    generationConfig: { responseMimeType: 'application/json', responseSchema: schemaFor(names), temperature: 0 },
    timeoutMs: 25000,
    timeoutMessage: 'Timed out reading the receipt',
  });
  return tidyReading(parseJsonReply(text), names);
}
