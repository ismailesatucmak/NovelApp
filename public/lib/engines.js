// Çeviri motorları ve yedek zinciri: DeepL (seçiliyse) → Google.
// Bir motor kullanılamıyorsa ya da başarısız olursa sıradakine geçilir; neden kaydedilir (arayüz bildirir).
import { ENGINES, DEFAULT_ENGINE } from './chapters.js';
import { translateTexts, SOURCE_LANG } from './translator.js';
import { getNetwork } from './network.js';

export const ENGINE_LABELS = { deepl: 'DeepL', google: 'Google Çeviri' };
// Cümle içinde kısa ad ("Google çevirisini göster")
export const ENGINE_SHORT = { deepl: 'DeepL', google: 'Google' };

// Motor hatası: fallback = true ise sıradaki motor denenir (kota, desteklenmeyen dil, internet, istek sınırı)
export class EngineError extends Error {
  constructor(message, { reason = 'error', fallback = true } = {}) {
    super(message);
    this.reason = reason;
    this.fallback = fallback;
  }
}

// Denenecek sıra: tercih edilen motor önce, sonra kalite sırasıyla diğerleri.
// DeepL sadece seçildiyse denenir: tek seferlik kotası Google'ın yedeği olarak harcanmasın.
export function engineOrder(preferred = DEFAULT_ENGINE) {
  const first = ENGINES.includes(preferred) ? preferred : DEFAULT_ENGINE;
  return [first, ...ENGINES.filter((e) => e !== first && e !== 'deepl')];
}

// Kayıtta geçerli çevirisi olan motorlar yeniden çevirmez, kayıttakini verir (stored: { [motor]: texts })
export function withStored(engines, stored) {
  const out = { ...engines };
  for (const [name, texts] of Object.entries(stored)) {
    out[name] = { isAvailable: () => true, translate: async () => texts, stored: true };
  }
  return out;
}

// engines: { [ad]: { isAvailable(lang) → bool|Promise<bool>, translate(texts, lang, source) → Promise<string[]> } }
// source: metnin dili (web novel'larda İngilizce)
// Kullanılamayan motor atlanır; hata veren motorda (fallback = true) sıradakine geçilir.
export async function translateWithFallback(texts, lang, { preferred = DEFAULT_ENGINE, engines, source = SOURCE_LANG }) {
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
      const out = await engine.translate(texts, lang, source);
      if (!Array.isArray(out) || out.length !== texts.length) throw new EngineError('Çeviri eksik döndü.', { reason: 'bad-response' });
      return { texts: out, engine: name, skipped, stored: Boolean(engine.stored) };
    } catch (err) {
      lastError = err;
      skipped.push({ engine: name, reason: err.reason || 'error', message: err.message });
      if (err.fallback === false) break;
    }
  }
  throw lastError || new EngineError('Hiçbir çeviri yöntemi kullanılamıyor.', { reason: 'no-engine', fallback: false });
}

// Kayıtlı motorlar. DeepL backend'de eklenir (registerEngine).
// Google hatalarını yedek zincirinin anlayacağı nedenlere çevirir
async function googleTranslate(texts, lang, source) {
  // Telefon internetsizse hiç denenmez (yeniden deneme beklemeleri ~20 sn sürerdi)
  if (!(await getNetwork()).connected) throw new EngineError('İnternet yok.', { reason: 'network' });
  try {
    return await translateTexts(texts, { target: lang, source });
  } catch (err) {
    if (/istek sınırı/i.test(err.message)) throw new EngineError(err.message, { reason: 'rate-limit' });
    if (err.name === 'TypeError' || err.name === 'TimeoutError' || err.name === 'AbortError') {
      // Google çok istek alınca da yanıtı tarayıcının okuyamayacağı biçimde keser; ikisi buradan ayırt edilemez
      throw new EngineError('Çeviri alınamadı: bağlantın zayıf ya da Google istekleri kısa süreliğine sınırladı. Birkaç dakika sonra yeniden dene.', { reason: 'network' });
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
