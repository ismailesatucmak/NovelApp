// DeepL çeviri motoru. Anahtar sadece bu cihazda (kv 'deepl') saklanır, yedek dosyasına girmez.
// İstekler telefonun yerel HTTP'siyle gider (DeepL tarayıcıdan gelen isteklere CORS izni vermez).
// request(method, url, { headers, body }) → { status, data } dışarıdan verilir (testlerde sahte yanıt).
import { EngineError } from './engines.js';

export const DEEPL_KEY_PAGE = 'https://www.deepl.com/your-account/keys';

const MAX_TEXTS = 50;
const MAX_BYTES = 100 * 1024; // DeepL sınırı 128 KiB; başlıklar ve JSON için pay bırakılır

export const isFreeKey = (key) => String(key).trim().endsWith(':fx');
export const deeplBase = (key) => (isFreeKey(key) ? 'https://api-free.deepl.com' : 'https://api.deepl.com');

// Google dil kodu → DeepL hedef dil kodu (DeepL'in bildirdiği listede yoksa null)
const SPECIAL = {
  'zh-CN': 'ZH-HANS', 'zh-TW': 'ZH-HANT', zh: 'ZH-HANS',
  pt: 'PT-BR', 'pt-PT': 'PT-PT', en: 'EN-US',
  iw: 'HE', he: 'HE', no: 'NB', jw: 'JV', fil: 'TL',
};
export function toDeeplLang(lang, supported) {
  if (!lang || !Array.isArray(supported) || supported.length === 0) return null;
  const set = new Set(supported.map((c) => String(c).toUpperCase()));
  const code = SPECIAL[lang] || String(lang).toUpperCase();
  if (set.has(code)) return code;
  const base = code.split('-')[0];
  return set.has(base) ? base : null;
}

// Kaynak zaten İngilizce: hedef İngilizceyse DeepL'e gönderilmez (kota boşa harcanmasın)
const targetFor = (lang, supported) => (/^en(-|$)/i.test(String(lang)) ? null : toDeeplLang(lang, supported));

const byteLength = (s) => new TextEncoder().encode(s).length;

// Paragrafları istek başına en fazla 50 metin ve ~100 KB olacak şekilde gruplar (sıra korunur)
export function chunkForDeepl(texts, { maxTexts = MAX_TEXTS, maxBytes = MAX_BYTES } = {}) {
  const chunks = [];
  let cur = [];
  let size = 0;
  for (const t of texts) {
    const n = byteLength(t) + 8;
    if (cur.length && (cur.length >= maxTexts || size + n > maxBytes)) {
      chunks.push(cur);
      cur = [];
      size = 0;
    }
    cur.push(t);
    size += n;
  }
  if (cur.length) chunks.push(cur);
  return chunks;
}

const parse = (data) => {
  if (typeof data !== 'string') return data;
  try {
    return JSON.parse(data);
  } catch {
    return null;
  }
};

// HTTP durumunu yedek zincirinin anlayacağı hataya çevirir
function statusError(status) {
  if (status === 403) return new EngineError('DeepL anahtarı geçersiz.', { reason: 'bad-key' });
  if (status === 456) return new EngineError('DeepL kotası bitti.', { reason: 'quota' });
  if (status === 429) return new EngineError('DeepL istek sınırına takıldı.', { reason: 'rate-limit' });
  if (status === 413) return new EngineError('DeepL isteği çok büyük.', { reason: 'too-large' });
  if (status === 400) return new EngineError('DeepL bu isteği kabul etmedi.', { reason: 'unsupported' });
  return new EngineError(`DeepL yanıt vermedi (HTTP ${status}).`, { reason: 'error' });
}

// store: { get() → Promise<{ key, langs, exhausted, usage }>, set(state) → Promise }
export function createDeepL({ request, store }) {
  // Content-Type sadece gövdeli istekte: GET'te gönderilirse DeepL 400 döndürüyor
  const headers = (key, body) => ({
    Authorization: `DeepL-Auth-Key ${key}`,
    ...(body ? { 'Content-Type': 'application/json' } : {}),
  });

  async function call(key, method, path, body) {
    let res;
    try {
      res = await request(method, `${deeplBase(key)}${path}`, { headers: headers(key, body), body });
    } catch {
      throw new EngineError('DeepL\'e bağlanılamadı.', { reason: 'network' });
    }
    if (res.status < 200 || res.status >= 300) throw statusError(res.status);
    return parse(res.data);
  }

  const update = async (patch) => {
    const next = { ...(await store.get()), ...patch };
    await store.set(next);
    return next;
  };

  // Kalan kotayı sorar; kotada yer varsa "bitti" işaretini kaldırır
  async function usage() {
    const { key } = await store.get();
    if (!key) return null;
    const data = await call(key, 'GET', '/v2/usage');
    const u = { count: Number(data?.character_count) || 0, limit: Number(data?.character_limit) || 0, at: new Date().toISOString() };
    await update({ usage: u, exhausted: u.limit > 0 && u.count >= u.limit });
    return u;
  }

  // Yeni anahtarı dener: geçerliyse kaydeder, desteklenen dilleri ve kotayı getirir
  async function setKey(rawKey) {
    const key = String(rawKey || '').trim();
    if (!key) {
      await store.set({});
      return null;
    }
    const langs = await call(key, 'GET', '/v2/languages?type=target');
    const list = Array.isArray(langs) ? langs.map((l) => l.language).filter(Boolean) : [];
    await store.set({ key, langs: list, exhausted: false });
    return usage();
  }

  // Ağa çıkmaz: anahtar var mı, dil destekleniyor mu, kota bitmiş mi
  async function isAvailable(lang) {
    const s = await store.get();
    return Boolean(s.key && !s.exhausted && targetFor(lang, s.langs));
  }

  // source: metnin dili; 'auto' ise DeepL kendisi anlar
  async function translate(texts, lang, source = 'en') {
    const s = await store.get();
    const target = targetFor(lang, s.langs);
    if (!s.key) throw new EngineError('DeepL anahtarı yok.', { reason: 'unavailable' });
    if (!target) throw new EngineError('DeepL bu dili desteklemiyor.', { reason: 'unsupported' });
    const out = [];
    let used = 0;
    try {
      for (const chunk of chunkForDeepl(texts)) {
        const body = { text: chunk, ...(source === 'auto' ? {} : { source_lang: source.toUpperCase() }), target_lang: target };
        const data = await call(s.key, 'POST', '/v2/translate', body);
        const got = (data?.translations || []).map((t) => t.text);
        if (got.length !== chunk.length) throw new EngineError('DeepL çevirisi eksik döndü.', { reason: 'bad-response' });
        out.push(...got);
        used += chunk.reduce((n, t) => n + t.length, 0);
      }
    } catch (err) {
      if (err.reason === 'quota') await update({ exhausted: true });
      throw err;
    }
    // Kalan kotayı yerelde güncel tut (her bölümde ayrıca sormamak için)
    if (s.usage) await update({ usage: { ...s.usage, count: s.usage.count + used, at: new Date().toISOString() } });
    return out;
  }

  return { engine: { isAvailable, translate }, setKey, usage, getState: () => store.get() };
}
