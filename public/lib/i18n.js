// Çeviri dilleri: Google'ın desteklediği hedef dil listesi ve dile özgü küçük kurallar.
// Listede her dil kendi adıyla görünür (Deutsch, 日本語, العربية…); adı bilinmeyen az sayıda dilde İngilizce ad kullanılır.

const LANG_LIST_URL = 'https://translate.googleapis.com/translate_a/l?client=gtx&hl=en';
const CACHE_KEY = 'languages-en';
const LIST_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

// İnternet yokken ve liste hiç alınmamışken kullanılacak kısa liste (İngilizce adlar; ekranda yerel ad gösterilir)
export const FALLBACK_LANGUAGES = {
  tr: 'Turkish', en: 'English', de: 'German', fr: 'French', es: 'Spanish', it: 'Italian',
  pt: 'Portuguese', ru: 'Russian', ar: 'Arabic', fa: 'Persian', az: 'Azerbaijani', ja: 'Japanese',
  ko: 'Korean', 'zh-CN': 'Chinese (Simplified)', 'zh-TW': 'Chinese (Traditional)', hi: 'Hindi',
  id: 'Indonesian', nl: 'Dutch', pl: 'Polish', uk: 'Ukrainian', ku: 'Kurdish (Kurmanji)', el: 'Greek',
};

// Kelimeler arasında boşluk kullanmayan diller: sözlükte kelime sınırı aranmaz, kelime sayısı karakterden tahmin edilir
const NO_SPACE = ['ja', 'zh', 'th', 'lo', 'km', 'my', 'bo', 'dz'];
// Sağdan sola yazılan diller (Google iw kodunu İbranice için kullanır)
const RTL = ['ar', 'fa', 'iw', 'he', 'ur', 'ps', 'sd', 'ug', 'yi', 'ckb', 'dv', 'ks', 'pa-Arab', 'ms-Arab', 'syc'];

const base = (lang) => String(lang || '').split('-')[0].toLowerCase();

// "en-US" ile "en" aynı dildir
export const sameLanguage = (a, b) => Boolean(a && b) && base(a) === base(b);
export const isNoSpaceLang = (lang) => NO_SPACE.includes(base(lang));
export const isRtlLang = (lang) => RTL.includes(lang) || RTL.includes(base(lang));

// Geçersiz dil kodları toLocaleLowerCase'te RangeError fırlatır; o durumda dil bağımsız davran
export function safeLocale(lang) {
  if (!lang) return undefined;
  try {
    return Intl.getCanonicalLocales(lang === 'iw' ? 'he' : lang)[0];
  } catch {
    return undefined;
  }
}

// HTML lang özniteliği için (heceleme vb.): Google kodunu standart koda çevir
export const htmlLang = (lang) => safeLocale(lang) || 'und';

// Dil listesi: önce cihazdaki kopya; yoksa ya da eskiyse Google'dan yenile. Hiçbiri yoksa kısa liste.
export async function loadLanguages(db, { refresh = false } = {}) {
  const cached = await db.getValue(CACHE_KEY, null).catch(() => null);
  const fresh = cached && Date.now() - new Date(cached.at).getTime() < LIST_MAX_AGE_MS;
  if (cached && fresh && !refresh) return cached.list;
  try {
    const res = await fetch(LANG_LIST_URL, { signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const list = data?.tl && typeof data.tl === 'object' ? data.tl : null;
    if (!list || Object.keys(list).length < 10) throw new Error('beklenmeyen yanıt');
    await db.setValue(CACHE_KEY, { at: new Date().toISOString(), list });
    return list;
  } catch (err) {
    console.warn('[dil listesi]', err.message);
    return cached?.list || FALLBACK_LANGUAGES;
  }
}

// Dilin kendi dilindeki adı (Deutsch, 日本語…). Tarayıcı o dili bilmiyorsa başka bir dile düşer; o durumda null.
const nativeCache = new Map();
export function nativeName(code) {
  if (nativeCache.has(code)) return nativeCache.get(code);
  let name = null;
  const loc = safeLocale(code);
  try {
    if (loc) {
      const dn = new Intl.DisplayNames([loc], { type: 'language', fallback: 'none' });
      const resolved = dn.resolvedOptions().locale.split('-')[0].toLowerCase();
      const raw = resolved === loc.split('-')[0].toLowerCase() ? dn.of(loc) : null;
      if (raw && raw.toLowerCase() !== loc.toLowerCase()) {
        const [first, ...rest] = Array.from(raw);
        name = first.toLocaleUpperCase(loc) + rest.join('');
      }
    }
  } catch {
    name = null;
  }
  nativeCache.set(code, name);
  return name;
}

// Listede gösterilecek ad: kendi dilindeki adı, yoksa Google'ın İngilizce adı
export const languageName = (list, code) => nativeName(code) || list?.[code] || FALLBACK_LANGUAGES[code] || code;

// Arama: yerel ad, İngilizce ad ya da dil kodu üzerinden; liste İngilizce ada göre sıralı (alfabeler karışık olduğu için)
export function filterLanguages(list, query) {
  const q = String(query || '').trim().toLocaleLowerCase();
  return Object.entries(list)
    .map(([code, english]) => ({ code, name: languageName(list, code), english }))
    .filter((l) => !q || l.name.toLocaleLowerCase().includes(q) || l.english.toLocaleLowerCase().includes(q) || l.code.toLowerCase().startsWith(q))
    .sort((a, b) => a.english.localeCompare(b.english, 'en'));
}

// Şu anki çeviri dili (uygulama tercihlerden ayarlar; backend ve modüller buradan okur)
let targetLang = 'tr';
export const getTargetLang = () => targetLang;
export function setTargetLang(lang) {
  targetLang = typeof lang === 'string' && lang ? lang : 'tr';
}

// Dile göre yaklaşık kelime sayısı (boşluksuz dillerde ~2 karakter = 1 kelime)
export function countWordsFor(text, lang = targetLang) {
  if (!text) return 0;
  if (isNoSpaceLang(lang)) return Math.ceil(text.replace(/\s+/g, '').length / 2);
  return text.trim().split(/\s+/).filter(Boolean).length;
}
