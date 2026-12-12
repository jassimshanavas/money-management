// Which Gemini models to ask, in order, and how to fall back between them.
// Google retires model versions (gemini-2.5-pro and 2.5-flash are no longer
// offered to this key) and the newest ones are often overloaded, so a settled
// version goes first, then the "latest" aliases, which keep working after a
// version is retired.
export const GEMINI_MODELS = ['gemini-3.5-flash', 'gemini-flash-latest', 'gemini-flash-lite-latest'];

const withTimeout = (promise, ms, message) => new Promise((resolve, reject) => {
  const t = setTimeout(() => reject(new Error(message)), ms);
  promise.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
});

// A missing, busy or slow model is worth trying the next one; anything else
// (bad key, quota, network) won't change by switching.
const worthNextModel = (err) =>
  /\b(404|500|503)\b|not found|is not supported|no longer available|high demand|overloaded|timed out/i.test(String(err && err.message));

/**
 * Sends one request, trying each model in turn until one answers.
 * Resolves to { text, model }; rejects with the last error.
 */
export async function generateWithFallback(genAI, contents, {
  generationConfig,
  timeoutMs = 25000,
  timeoutMessage = 'Timed out waiting for Gemini',
} = {}) {
  let lastError;
  for (const name of GEMINI_MODELS) {
    try {
      const model = genAI.getGenerativeModel(generationConfig ? { model: name, generationConfig } : { model: name });
      const result = await withTimeout(model.generateContent(contents), timeoutMs, timeoutMessage);
      return { text: result.response.text(), model: name };
    } catch (err) {
      lastError = err;
      if (!worthNextModel(err)) break;
    }
  }
  throw lastError;
}

// Reads a JSON reply, allowing for a ```json fence around it.
export function parseJsonReply(text) {
  let t = String(text || '').trim();
  if (t.includes('```')) t = t.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
  return JSON.parse(t);
}
