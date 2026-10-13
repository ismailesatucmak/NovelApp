// Çevrimdışı yedek çeviri (Google ML Kit, cihaz üzerinde). Sadece telefon uygulamasında.
// - Satır sonlarını korumadığı için (denendi: 8 paragraf tek paragrafa birleşti) paragraf paragraf çevrilir;
//   aynı anda 4 istek ~2 kat hızlı (60 paragraf ≈ 9 sn).
// - Dil modelleri (~30 MB) sadece Wi-Fi'da iner. İndirme Wi-Fi varken başlatılır; Wi-Fi yokken "Wi-Fi bekleniyor"
//   görünür ve Wi-Fi gelince (ağ değişimi) hemen başlar. (Eklentiye Wi-Fi'sız verilen indirme ancak ~2 dk sonra sürüyordu.)
// - Kullanıcının seçtiği yedek diller kv 'mlkit' altında: { wanted: ['tr', ...] }. İngilizce modeli her zaman gerekir.
import { EngineError } from './engines.js';

export const MLKIT_LANGS = [
  'af', 'ar', 'be', 'bg', 'bn', 'ca', 'cs', 'cy', 'da', 'de', 'el', 'en', 'eo', 'es', 'et', 'fa', 'fi', 'fr', 'ga', 'gl',
  'gu', 'he', 'hi', 'hr', 'ht', 'hu', 'id', 'is', 'it', 'ja', 'ka', 'kn', 'ko', 'lt', 'lv', 'mk', 'mr', 'ms', 'mt', 'nl',
  'no', 'pl', 'pt', 'ro', 'ru', 'sk', 'sl', 'sq', 'sv', 'sw', 'ta', 'te', 'th', 'tl', 'tr', 'uk', 'ur', 'vi', 'zh',
];
// İnmeden önce boyut bilinmez (ML Kit bildirmiyor); ölçülen: Türkçe 43 MB. İnince gerçek boyut ölçülür.
export const MODEL_MB_RANGE = '30–45';
const SOURCE = 'en';
const CONCURRENCY = 4;

// Google dil kodu → ML Kit kodu (desteklenmiyorsa null)
const SPECIAL = { 'zh-CN': 'zh', 'zh-TW': 'zh', iw: 'he', fil: 'tl', nb: 'no', jw: null };
export function toMlkitLang(lang) {
  if (!lang) return null;
  const code = lang in SPECIAL ? SPECIAL[lang] : String(lang).split('-')[0].toLowerCase();
  return code && MLKIT_LANGS.includes(code) ? code : null;
}

// Sırayı koruyarak en fazla n işi aynı anda çalıştırır
export async function mapPool(items, n, fn) {
  const out = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, worker));
  return out;
}

// plugin: Capacitor Translation eklentisi (yoksa null); store: { get, set }; isWifi: () → Promise<bool>
// measure(code): inmiş modelin diskte kapladığı bayt (ölçülemezse null)
export function createMlkit({ plugin, store, isWifi = async () => true, measure = async () => null }) {
  let downloaded = new Set();
  const pending = new Map(); // kod → indirme sözü
  const failed = new Set();
  const listeners = new Set();
  const emit = (event) => listeners.forEach((fn) => fn(event));

  const getWanted = async () => (await store.get()).wanted || [];

  let loaded = null; // ilk model listesi sorgusu (uygulama açılır açılmaz bölüm çevrilirse beklenir)
  async function refresh() {
    if (!plugin) return downloaded;
    const { languages = [] } = await plugin.getDownloadedModels();
    downloaded = new Set(languages);
    return downloaded;
  }
  const ensureLoaded = () => {
    loaded ??= refresh().catch(() => {
      loaded = null;
      return downloaded;
    });
    return loaded;
  };

  // Ağa çıkmaz: İngilizce ve hedef dilin modeli inmiş mi
  async function isAvailable(lang) {
    const code = toMlkitLang(lang);
    if (!plugin || !code || code === SOURCE) return false;
    await ensureLoaded();
    return downloaded.has(SOURCE) && downloaded.has(code);
  }

  async function translate(texts, lang) {
    const code = toMlkitLang(lang);
    if (!(await isAvailable(lang))) throw new EngineError('Çevrimdışı çeviri modeli yok.', { reason: 'unavailable' });
    try {
      return await mapPool(texts, CONCURRENCY, async (text) => {
        if (!text || !text.trim()) return text;
        const { text: out } = await plugin.translate({ text, sourceLanguage: SOURCE, targetLanguage: code });
        return out;
      });
    } catch (err) {
      throw new EngineError(`Çevrimdışı çeviri başarısız: ${err.message}`, { reason: 'error' });
    }
  }

  function download(code) {
    if (pending.has(code)) return pending.get(code);
    failed.delete(code);
    const job = plugin
      .downloadModel({ language: code })
      .then(async () => {
        await refresh();
        emit({ code, done: true });
      })
      .catch((err) => {
        failed.add(code);
        emit({ code, error: err.message });
      })
      .finally(() => {
        pending.delete(code);
        emit({ code });
      });
    pending.set(code, job);
    emit({ code });
    return job;
  }

  // Seçilen dillerin eksik modellerini Wi-Fi varsa indirmeye başlar.
  // Uygulama açılışında ve internet değişince çağrılır: Wi-Fi gelince bekleyen indirmeler kendiliğinden başlar.
  async function ensureModels() {
    if (!plugin) return;
    await refresh();
    const wanted = await getWanted();
    if (wanted.length === 0) return;
    const missing = [SOURCE, ...wanted].filter((code) => !downloaded.has(code));
    if (missing.length === 0 || !(await isWifi())) {
      emit({});
      return;
    }
    for (const code of missing) download(code);
  }

  // Bir dilin model durumu: ready | downloading | waiting-wifi | failed
  async function status(code) {
    if (downloaded.has(code)) return 'ready';
    if (!(await isWifi())) return 'waiting-wifi';
    if (pending.has(code)) return 'downloading';
    return failed.has(code) ? 'failed' : 'downloading';
  }

  // Eklenen dilin modeli zaten varsa true döner (indirme gerekmez)
  async function addLanguage(code) {
    if (!MLKIT_LANGS.includes(code) || code === SOURCE) return false;
    const state = await store.get();
    const wanted = [...new Set([...(state.wanted || []), code])];
    await store.set({ ...state, wanted });
    await ensureModels();
    return downloaded.has(code) && downloaded.has(SOURCE);
  }

  // Dili yedekten çıkarır ve modelini siler (yer açar). Hiç dil kalmazsa İngilizce modeli de silinir.
  async function removeLanguage(code) {
    const state = await store.get();
    const wanted = (state.wanted || []).filter((c) => c !== code);
    await store.set({ ...state, wanted });
    const drop = wanted.length === 0 ? [code, SOURCE] : [code];
    for (const c of drop) {
      if (downloaded.has(c)) await plugin.deleteDownloadedModel({ language: c }).catch(() => {});
    }
    await refresh();
    emit({ code, removed: true });
  }

  return {
    engine: { isAvailable, translate },
    refresh,
    ensureModels,
    status,
    addLanguage,
    removeLanguage,
    getWanted,
    isDownloaded: (code) => downloaded.has(code),
    size: (code) => (downloaded.has(code) ? measure(code).catch(() => null) : Promise.resolve(null)),
    onChange: (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}
