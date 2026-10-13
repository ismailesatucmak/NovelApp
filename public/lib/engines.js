// Çeviri motorları ve yedek zinciri: DeepL (seçiliyse) → Google → ML Kit (çevrimdışı yedek).
// Bir motor kullanılamıyorsa ya da başarısız olursa sıradakine geçilir; neden kaydedilir (arayüz bildirir).
import { ENGINES, DEFAULT_ENGINE } from './chapters.js';
import { translateTexts } from './translator.js';

export const ENGINE_LABELS = { deepl: 'DeepL', google: 'Google Çeviri', mlkit: 'Çevrimdışı çeviri' };

// Motor hatası: fallback = true ise sıradaki motor denenir (kota, desteklenmeyen dil, internet, istek sınırı)
export class EngineError extends Error {
  constructor(message, { reason = 'error', fallback = true } = {}) {
    super(message);
    this.reason = reason;
    this.fallback = fallback;
  }
}

// Denenecek sıra: tercih edilen motor önce, sonra kalite sırasıyla diğerleri
export function engineOrder(preferred = DEFAULT_ENGINE) {
  return [...new Set([preferred, ...ENGINES])].filter((e) => ENGINES.includes(e));
}

// engines: { [ad]: { isAvailable(lang) → bool|Promise<bool>, translate(texts, lang) → Promise<string[]> } }
// Kullanılamayan motor atlanır; hata veren motorda (fallback = true) sıradakine geçilir.
export async function translateWithFallback(texts, lang, { preferred = DEFAULT_ENGINE, engines }) {
  const skipped = [];
  let lastError = null;
  for (const name of engineOrder(preferred)) {
    const engine = engines[name];
    if (!engine) continue;
    let available = false;
    try {
      available = await engine.isAvailable(lang);
    } catch {
      available = false;
    }
    if (!available) {
      if (name === preferred) skipped.push({ engine: name, reason: 'unavailable' });
      continue;
    }
    try {
      const out = await engine.translate(texts, lang);
      if (!Array.isArray(out) || out.length !== texts.length) throw new EngineError('Çeviri eksik döndü.', { reason: 'bad-response' });
      return { texts: out, engine: name, skipped };
    } catch (err) {
      lastError = err;
      skipped.push({ engine: name, reason: err.reason || 'error', message: err.message });
      if (err.fallback === false) break;
    }
  }
  throw lastError || new EngineError('Hiçbir çeviri yöntemi kullanılamıyor.', { reason: 'no-engine', fallback: false });
}

// Kayıtlı motorlar. DeepL ve ML Kit sonraki aşamalarda eklenir (registerEngine).
// Google hatalarını yedek zincirinin anlayacağı nedenlere çevirir
async function googleTranslate(texts, lang) {
  try {
    return await translateTexts(texts, { target: lang });
  } catch (err) {
    if (/istek sınırı/i.test(err.message)) throw new EngineError(err.message, { reason: 'rate-limit' });
    if (err.name === 'TypeError' || err.name === 'TimeoutError' || err.name === 'AbortError') {
      throw new EngineError('İnternete bağlanılamadı.', { reason: 'network' });
    }
    throw new EngineError(err.message, { reason: 'error' });
  }
}

const registry = {
  google: { isAvailable: () => true, translate: googleTranslate },
};

export const registerEngine = (name, engine) => {
  registry[name] = engine;
};
export const getEngines = () => registry;
