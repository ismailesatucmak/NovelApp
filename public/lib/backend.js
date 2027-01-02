// Uygulamanın tüm işi burada, cihazın içinde yapılır: bölümü çek, çevir, kaydet;
// kitaplığı ve sözlüğü yönet. Sunucu gerekmez.
import { normalizeChapterUrl, parseChapter, novelFromIndexUrl, isBookUrl, isPagedUrl, isSourceUrl } from './parser.js';
import { getSourceChapter } from './comic-sources.js';
import { fetchPage, nativeRequest, isNativeApp } from './http.js';
import * as db from './db.js';
import { BACKUP_APP, BACKUP_VERSION, mergeGlossary, mergeLibrary, mergePositions, validateBackup } from './backup.js';
import { getBookmarks, getHighlights, getVocab, importAnnotations } from './annotations.js';
import { normalizeChapterRecord, viewFor, paragraphTexts, withTranslation, validLangs, availableEngines, storedTexts, pickView, sourceView, DEFAULT_ENGINE } from './chapters.js';
import { translateWithFallback, getEngines, withStored, registerEngine, EngineError } from './engines.js';
import { createDeepL } from './deepl.js';
import { getNetwork } from './network.js';
import { createAutoBackup } from './autobackup.js';
import { getTargetLang, safeLocale, sameLanguage } from './i18n.js';

const MAX_TERM_LENGTH = 200;
const LIBRARY_KEY = 'library';
const GLOSSARY_KEY = 'glossary';

// crypto.randomUUID sadece güvenli bağlamda (https/localhost) var; LAN üzerinden http'de yedek kullan
const newId = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

const userError = (message) => Object.assign(new Error(message), { isUserError: true });

// Aynı listeye aynı anda gelen iki yazma birbirini ezmesin diye işlemler sıraya alınır
function createLock() {
  let queue = Promise.resolve();
  return (fn) => {
    const job = queue.then(fn, fn);
    queue = job.catch(() => {});
    return job;
  };
}
const withLibraryLock = createLock();
const withGlossaryLock = createLock();

// ---------- Bölümler ----------
// Aynı bölümün aynı dil ve motordaki istekleri tek bir işi paylaşır (anahtar: adres|dil|motor)
const inFlight = new Map();
// Aynı bölüm kaydına yazmalar sıraya alınır: iki dilin çevirisi aynı anda biterse biri diğerini silmesin
const recordLocks = new Map();
function withRecordLock(url, fn) {
  const prev = recordLocks.get(url) || Promise.resolve();
  const job = prev.then(fn, fn);
  const tail = job.catch(() => {});
  recordLocks.set(url, tail);
  tail.then(() => recordLocks.get(url) === tail && recordLocks.delete(url));
  return job;
}

const readRecord = async (url) => normalizeChapterRecord(await db.getChapter(url));

// Hangi bölümün hangi dil/motor çiftlerinde okunabildiği (bölüm listesindeki "İndirildi" için hafif bir kayıt)
const LANGS_PREFIX = 'tl:';
export const getChapterLangs = (novelUrl) => db.getEntriesByPrefix(LANGS_PREFIX + (novelUrl || ''));

// Kaynağı (İngilizce) kaydeder; aynı kaynağın mevcut çevirileri korunur
async function saveSource(parsed) {
  return withRecordLock(parsed.url, async () => {
    const existing = await readRecord(parsed.url);
    const record = { ...parsed, translations: existing?.translations || {}, savedAt: new Date().toISOString() };
    await db.saveChapter(record);
    averageCache = null;
    await db.setValue(LANGS_PREFIX + parsed.url, validLangs(record));
    return record;
  });
}

// Çeviriyi en güncel kayda ekler (başka dil/motorun aynı anda eklenen çevirisini silmeden)
async function saveTranslation(url, lang, title, texts, engine) {
  return withRecordLock(url, async () => {
    const latest = await readRecord(url);
    const record = withTranslation(latest, lang, title, texts, engine);
    await db.saveChapter(record);
    await db.setValue(LANGS_PREFIX + url, validLangs(record));
    return record;
  });
}

// Web novel kayıtlarında dil yazmaz: İngilizcedir. Dilini belirtmeyen kitapta çeviri hizmeti kendisi anlar.
const sourceLangOf = (record) => record.sourceLang || (isBookUrl(record.url) ? 'auto' : 'en');

// Yedek zinciriyle çevirir (tercih edilen motor → diğerleri); kullanılan motoru ve atlananları görünüme ekler
async function translateRecord(record, lang, preferred) {
  // Kayıtta zaten çevirisi olan motorlar (ör. önden yüklenmiş Google) tekrar çağrılmaz
  const stored = {};
  for (const engine of availableEngines(record, lang)) {
    if (engine !== preferred) stored[engine] = storedTexts(record, lang, engine);
  }
  const engines = withStored(getEngines(), stored);
  const result = await translateWithFallback([record.title, ...paragraphTexts(record)], lang, { preferred, engines, source: sourceLangOf(record) });
  const saved = result.stored
    ? record
    : await saveTranslation(record.url, lang, result.texts[0], result.texts.slice(1), result.engine);
  return { ...viewFor(saved, lang, { engine: result.engine }), skipped: result.skipped };
}

// ---------- DeepL ----------
// Anahtar, desteklenen diller ve kota kv 'deepl' altında; yedek dosyasına girmez
export const deepl = createDeepL({
  request: nativeRequest,
  store: { get: () => db.getValue('deepl', {}), set: (state) => db.setValue('deepl', state) },
});
registerEngine('deepl', {
  isAvailable: (lang) => isNativeApp() && deepl.engine.isAvailable(lang),
  // İnternet yoksa bağlantı zaman aşımını (~20 sn) beklemeden sıradaki motora geçilir
  translate: async (texts, lang, source) => {
    if (!(await getNetwork()).connected) throw new EngineError('İnternet yok.', { reason: 'network' });
    return deepl.engine.translate(texts, lang, source);
  },
});

// ---------- Eski çevrimdışı çeviri (ML Kit) kalıntıları ----------
// Önceki sürüm dil modellerini (dil başına ~40 MB) no_backup klasörüne indiriyordu; özellik kaldırıldı.
// Model indirilmiş telefonlarda kv 'mlkit' doludur: klasör bir kez silinir, kayıt temizlenir.
async function removeOldOfflineModels() {
  const fs = globalThis.Capacitor?.Plugins?.Filesystem;
  if (!fs || (await db.getValue('mlkit', null)) == null) return;
  const { uri } = await fs.getUri({ directory: 'DATA', path: '' });
  const models = `${uri.replace(/\/files\/?$/, '')}/no_backup/com.google.mlkit.translate.models`;
  // readdir hata verirse klasör yoktur (model hiç inmemiş). Silme başarısız olursa kayıt kalır, sonraki açılışta yeniden denenir.
  const exists = await fs.readdir({ path: models }).then(() => true, () => false);
  if (exists) await fs.rmdir({ path: models, recursive: true });
  await db.setValue('mlkit', null);
}
removeOldOfflineModels().catch((err) => console.warn(`[eski modeller] ${err.message}`));

// Kayıtlı bölümlerin ortalama karakter sayısı (DeepL kotası "≈ kaç bölüm" hesabı için)
const TYPICAL_CHAPTER_CHARS = 15000;
let averageCache = null; // tüm bölümleri taramak pahalı; yeni bölüm kaydedilince sıfırlanır
export function averageChapterChars() {
  averageCache ??= computeAverageChars().catch((err) => {
    averageCache = null;
    throw err;
  });
  return averageCache;
}
async function computeAverageChars() {
  const chapters = await db.getAllChapters();
  const sizes = chapters
    .filter((c) => !isPagedUrl(c.url))
    .map(normalizeChapterRecord)
    .map((r) => [r.title, ...paragraphTexts(r)].join('').length)
    .filter((n) => n > 0);
  return sizes.length ? Math.round(sizes.reduce((a, b) => a + b, 0) / sizes.length) : TYPICAL_CHAPTER_CHARS;
}

// ---------- Motor seçimi ----------
// Novel bazında motor ("Bu novel'ı DeepL ile oku"); novel'ın kendi ayarı yoksa kurulumda seçilen varsayılan
const ENGINE_PREFIX = 'engine:';
let defaultEngine = DEFAULT_ENGINE;
export const setDefaultEngine = (engine) => {
  defaultEngine = engine === 'deepl' ? 'deepl' : DEFAULT_ENGINE;
};
export async function getNovelEngine(novelUrl) {
  const own = novelUrl ? await db.getValue(ENGINE_PREFIX + novelUrl, null) : null;
  // Kitap bir oturuşta binlerce paragraf olabilir: DeepL kotası sadece bilerek seçilirse harcanır
  return own ?? (isBookUrl(novelUrl) ? DEFAULT_ENGINE : defaultEngine);
}
export const setNovelEngine = (novelUrl, engine) => db.setValue(ENGINE_PREFIX + novelUrl, engine);

// Ön yükleme / toplu indirme motoru (Ayarlar'dan): DeepL novel'larında sonraki bölümler DeepL mi Google ile mi hazırlansın
let prefetchEngine = DEFAULT_ENGINE;
export const setPrefetchEngine = (engine) => {
  prefetchEngine = engine === 'deepl' ? 'deepl' : DEFAULT_ENGINE;
};

const novelUrlOf = (record) => record.novel?.url || novelFromIndexUrl(record.index)?.url || null;

// engine: 'auto' → novel'ın motoru; 'ahead' → ön yükleme ayarına göre (DeepL kotası okumadan harcanmasın)
async function resolveEngine(engine, record) {
  if (engine !== 'auto' && engine !== 'ahead') return engine;
  const novelEngine = await getNovelEngine(novelUrlOf(record));
  if (engine === 'ahead' && novelEngine === 'deepl') return prefetchEngine;
  return novelEngine;
}

// Bölümü istenen dilde verir: varsa kayıttan; kaynak var ama o dilde çeviri yoksa sadece çevirir (siteye gitmez);
// hiç yoksa ya da yeniden çevir denirse siteden çeker.
// engine: tercih edilen motor ya da 'auto'/'ahead'; forceEngine: başka motorun çevirisi olsa bile bu motorla çevir
function getOrBuild(url, refresh, lang = getTargetLang(), { engine = 'auto', forceEngine = false } = {}) {
  const key = `${url}|${lang}|${engine}|${forceEngine ? 'f' : ''}`;
  if (inFlight.has(key)) return inFlight.get(key);
  const job = (async () => {
    if (isSourceUrl(url)) return sourceView(await getSourceChapter(url, lang), lang); // sayfalar açılınca gelir, kaydedilmez
    if (isBookUrl(url) || isPagedUrl(url)) return buildBookChapter(url, refresh, lang, { engine, forceEngine });
    if (!refresh) {
      const record = await readRecord(url);
      if (record) {
        const preferred = await resolveEngine(engine, record);
        // Daha önce açılmış bölümde kayıtlı yer vardır (kota harcamadan mevcut çeviriyle açılır)
        const wasRead = (await db.getValue(POSITION_PREFIX + url, null)) != null;
        return pickView(record, lang, preferred, forceEngine, { wasRead }) || translateRecord(record, lang, preferred);
      }
    }
    const source = await saveSource(parseChapter(await fetchPage(url), url));
    return translateRecord(source, lang, await resolveEngine(engine, source));
  })().finally(() => inFlight.delete(key));
  inFlight.set(key, job);
  return job;
}

// Kitap bölümü: metin zaten telefonda, siteye gidilmez. "Yeniden çevir" aynı metni baştan çevirir.
async function buildBookChapter(url, refresh, lang, { engine, forceEngine }) {
  const record = await readRecord(url);
  if (!record) throw userError('Bu eserin dosyası telefonda yok. Kitaplıktan dosyasını yeniden ekle; kaldığın yer korunur.');
  if (isPagedUrl(url) || sameLanguage(record.sourceLang, lang)) return sourceView(record, lang); // çizgi roman çevrilmez
  const preferred = await resolveEngine(engine, record);
  const wasRead = (await db.getValue(POSITION_PREFIX + url, null)) != null;
  const view = refresh ? null : pickView(record, lang, preferred, forceEngine, { wasRead });
  return view || translateRecord(record, lang, preferred);
}

// Kullanıcı istemedikçe hiçbir şey kendiliğinden indirilmez (Ayarlar → Okuma yardımcıları → Kendiliğinden indir)
let autoDownload = false;
export const setAutoDownload = (on) => {
  autoDownload = on === true;
};

// Ayar açıksa okurken bekleme olmasın diye sonraki bölümü arka planda hazırla
function prefetch(url, lang) {
  if (!url || !autoDownload) return;
  getOrBuild(url, false, lang, { engine: 'ahead' }).catch((err) => console.warn(`[önden yükleme] ${url}: ${err.message}`));
}

// record: false → Defter/Kelimeler'den "Git" ile açıldı; kitaplıkta "son okunan" değişmez
// engine: bu bölüm için motor ('auto' = novel'ın motoru); forceEngine: "DeepL ile yeniden çevir"
export async function openChapter(rawUrl, { refresh = false, record = true, lang = getTargetLang(), engine = 'auto', forceEngine = false } = {}) {
  const url = normalizeChapterUrl(rawUrl);
  const loaded = await getOrBuild(url, refresh, lang, { engine, forceEngine });
  const withNovel = loaded.novel ? loaded : { ...loaded, novel: novelFromIndexUrl(loaded.index) };
  // Önbellekteki son bölümün "sonraki" bağlantısı, o zaman henüz yeni bölüm yoksa boştur; içindekilerden tamamla
  const next = withNovel.next || (await nextFromToc(withNovel.novel?.url, url));
  const chapter = next === withNovel.next ? withNovel : { ...withNovel, next };
  if (record) await recordReading(chapter, lang);
  prefetch(chapter.next, lang);
  return chapter;
}

// Okunmadan önce indirip çevirir (toplu indirme); kitaplığa "okundu" olarak işlenmez
export const prepareChapter = (rawUrl, lang = getTargetLang()) => getOrBuild(normalizeChapterUrl(rawUrl), false, lang, { engine: 'ahead' });
// "Cihazda" = seçilen dilde internetsiz okunabilir
export async function isChapterSaved(url, lang = getTargetLang()) {
  const record = await readRecord(url);
  return Boolean(record && viewFor(record, lang));
}

// Sesli okuma sonraki bölüme ancak bölüm hazırsa geçer: kendiliğinden indirme ya da çeviri başlamaz
export async function isChapterReady(url, lang = getTargetLang()) {
  if (autoDownload) return true;
  const record = await readRecord(normalizeChapterUrl(url));
  return Boolean(record && (sameLanguage(record.sourceLang, lang) || viewFor(record, lang)));
}

// Telefondaki bölümün ekranda görünecek hali (arama): çevirisi varsa çevirisi, yoksa aslı. Çeviri başlatmaz.
export async function getSavedView(url, lang = getTargetLang()) {
  const record = await readRecord(normalizeChapterUrl(url));
  if (!record) return null;
  return (!sameLanguage(record.sourceLang, lang) && viewFor(record, lang)) || sourceView(record, lang);
}

async function nextFromToc(novelUrl, url) {
  if (!novelUrl) return null;
  const info = await db.getValue(`novel:${novelUrl}`, null);
  const flat = info?.groups?.flatMap((g) => g.chapters) || [];
  const i = flat.findIndex((c) => c.url === url);
  return i >= 0 && i + 1 < flat.length ? flat[i + 1].url : null;
}

// ---------- Kitaplık ----------
// Raflar: okumaya başlayınca "Okuyacağım" ve "Beklemede" rafındaki novel "Okuyorum"a geçer; "Bitti" yerinde kalır
export const SHELVES = ['reading', 'plan', 'paused', 'finished'];
const shelfAfterReading = (shelf) => (shelf === 'finished' ? 'finished' : 'reading');

function recordReading(chapter, lang = getTargetLang()) {
  const { novel } = chapter;
  if (!novel?.url) return Promise.resolve(null);
  return withLibraryLock(async () => {
    const novels = await db.getValue(LIBRARY_KEY, []);
    const existing = novels.find((n) => n.url === novel.url);
    const now = new Date().toISOString();
    const entry = {
      ...existing,
      url: novel.url,
      title: novel.title || existing?.title || novel.url,
      lastChapterUrl: chapter.url,
      lastChapterTitle: chapter.title,
      lastChapterTitleTr: lang === 'tr' ? chapter.titleTr || null : existing?.lastChapterTitleTr || null,
      // Son bölümün adı her dilde ayrı tutulur (kitaplık kartı seçili dildeki adı gösterir)
      lastChapterTitles: { ...(existing?.lastChapterTitleUrl === chapter.url ? existing?.lastChapterTitles : {}), [lang]: chapter.titleTr || null },
      lastChapterTitleUrl: chapter.url,
      shelf: shelfAfterReading(existing?.shelf),
      addedAt: existing?.addedAt || now,
      readAt: now,
    };
    await db.setValue(LIBRARY_KEY, [entry, ...novels.filter((n) => n.url !== novel.url)]);
    return entry;
  });
}

// Bölüm okumadan kitaplığa ekle (ör. bölüm listesinden "Okuyacağım" rafına)
export function addToLibrary(novel, shelf = 'plan') {
  if (!novel?.url) return Promise.resolve(null);
  return withLibraryLock(async () => {
    const novels = await db.getValue(LIBRARY_KEY, []);
    const existing = novels.find((n) => n.url === novel.url);
    if (existing) return existing;
    const now = new Date().toISOString();
    const entry = { url: novel.url, title: novel.title || novel.url, lastChapterUrl: null, shelf, addedAt: now, readAt: now };
    await db.setValue(LIBRARY_KEY, [...novels, entry]);
    return entry;
  });
}

export function setShelf(url, shelf) {
  if (!SHELVES.includes(shelf)) return Promise.reject(userError('Geçersiz raf.'));
  return withLibraryLock(async () => {
    const novels = await db.getValue(LIBRARY_KEY, []);
    await db.setValue(LIBRARY_KEY, novels.map((n) => (n.url === url ? { ...n, shelf } : n)));
  });
}

export async function getLibrary() {
  const novels = await db.getValue(LIBRARY_KEY, []);
  const [counts, positions] = await Promise.all([
    Promise.all(novels.map((n) => db.countChaptersByNovel(n.url))),
    Promise.all(novels.map((n) => getPosition(n.lastChapterUrl))),
  ]);
  return novels.map((n, i) => ({ ...n, savedChapters: counts[i], lastChapterPct: positions[i]?.pct ?? 0 }));
}

// ---------- Okuma konumu (bölüm içinde kaldığın yer) ----------
const POSITION_PREFIX = 'pos:';
export const getPosition = (url) => (url ? db.getValue(POSITION_PREFIX + url, null) : Promise.resolve(null));
// maxPct: bölümde ulaşılan en ileri yer. Bitmiş bir bölüme geri dönmek onu "okunmamış" yapmaz.
export async function savePosition(url, pos) {
  const prev = await db.getValue(POSITION_PREFIX + url, null);
  const maxPct = Math.max(prev?.maxPct ?? prev?.pct ?? 0, pos.pct || 0);
  await db.setValue(POSITION_PREFIX + url, { ...pos, maxPct, at: new Date().toISOString() });
}

export function removeFromLibrary(url) {
  return withLibraryLock(async () => {
    const novels = await db.getValue(LIBRARY_KEY, []);
    await db.setValue(LIBRARY_KEY, novels.filter((n) => n.url !== url));
  });
}

// ---------- Sözlük ----------
export const getGlossary = () => db.getValue(GLOSSARY_KEY, []);

function validateEntry(input) {
  const from = typeof input?.from === 'string' ? input.from.trim() : '';
  const to = typeof input?.to === 'string' ? input.to.trim() : '';
  if (!from || !to) throw userError('"Değiştirilecek" ve "Yeni" alanları boş olamaz.');
  if (from.length > MAX_TERM_LENGTH || to.length > MAX_TERM_LENGTH) {
    throw userError(`İfadeler en fazla ${MAX_TERM_LENGTH} karakter olabilir.`);
  }
  const novelUrl = typeof input.novelUrl === 'string' && input.novelUrl ? input.novelUrl : null;
  const novelTitle = novelUrl && typeof input.novelTitle === 'string' ? input.novelTitle.slice(0, 200) : null;
  const lang = typeof input.lang === 'string' && input.lang ? input.lang.slice(0, 20) : getTargetLang();
  return { id: input.id || null, from, to, matchSuffix: input.matchSuffix === true, novelUrl, novelTitle, lang };
}

// Aynı ifade aynı dilde ve aynı kapsamda (genel ya da aynı novel) iki kez olamaz
const scopeKey = (e) => `${e.lang || 'tr'}|${e.novelUrl || ''}|${e.from.toLocaleLowerCase(safeLocale(e.lang || 'tr'))}`;

export function saveGlossaryEntry(input) {
  const valid = validateEntry(input);
  return withGlossaryLock(async () => {
    const entries = await getGlossary();
    if (entries.some((e) => e.id !== valid.id && scopeKey(e) === scopeKey(valid))) {
      const where = valid.novelUrl ? 'bu novel için' : 'genel sözlükte';
      throw userError(`"${valid.from}" ${where} zaten var.`);
    }
    const now = new Date().toISOString();
    const existing = valid.id ? entries.find((e) => e.id === valid.id) : null;
    const entry = existing
      ? { ...existing, ...valid, updatedAt: now }
      : { ...valid, id: newId(), createdAt: now, updatedAt: now };
    await db.setValue(GLOSSARY_KEY, existing ? entries.map((e) => (e.id === entry.id ? entry : e)) : [...entries, entry]);
    return entry;
  });
}

export function deleteGlossaryEntry(id) {
  return withGlossaryLock(async () => {
    const entries = await getGlossary();
    await db.setValue(GLOSSARY_KEY, entries.filter((e) => e.id !== id));
  });
}

// ---------- Yedekleme ----------
export async function exportData({ includeChapters = false, prefs = null } = {}) {
  const [glossary, library, positions, chapters, highlights, vocab, bookmarks, stats] = await Promise.all([
    getGlossary(),
    db.getValue(LIBRARY_KEY, []),
    db.getEntriesByPrefix(POSITION_PREFIX),
    includeChapters ? db.getAllChapters() : Promise.resolve([]),
    getHighlights(),
    getVocab(),
    getBookmarks(),
    db.getValue('stats', null),
  ]);
  return {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    glossary,
    library,
    positions,
    chapters,
    prefs,
    highlights,
    vocab,
    bookmarks,
    stats,
  };
}

// Otomatik yedek (sadece telefonda). getPrefs: güncel tercihler; bölümler ve DeepL anahtarı yedeğe girmez.
export const createBackups = (getPrefs) => createAutoBackup({
  fs: isNativeApp() ? globalThis.Capacitor.Plugins?.Filesystem ?? null : null,
  store: { get: db.getValue, set: db.setValue },
  exportData: () => exportData({ prefs: getPrefs() }),
  useDocuments: () => getPrefs().documentsBackup,
});

// Mevcut verilerle birleştirir; hiçbir şeyi silmez. Kaç kayıt geldiğini döndürür.
export async function importData(raw) {
  const data = validateBackup(raw);
  await withGlossaryLock(async () => db.setValue(GLOSSARY_KEY, mergeGlossary(await getGlossary(), data.glossary)));
  await withLibraryLock(async () => db.setValue(LIBRARY_KEY, mergeLibrary(await db.getValue(LIBRARY_KEY, []), data.library)));
  await db.putMany('kv', mergePositions(await db.getEntriesByPrefix(POSITION_PREFIX), data.positions));
  // Zaten olan bölümlerin üzerine yazılmaz (yeniden çevrilmiş olabilirler)
  const missing = [];
  for (const c of data.chapters) if (!(await db.getChapter(c.url))) missing.push({ ...c, novelUrl: c.novel?.url || null });
  await db.putMany('chapters', missing);
  await importAnnotations({ highlights: data.highlights, vocab: data.vocab, bookmarks: data.bookmarks });
  return {
    highlights: data.highlights.length,
    vocab: data.vocab.length,
    bookmarks: data.bookmarks.length,
    stats: data.stats, // istatistikler bellekteki sayaçla birleştirilsin diye uygulamaya bırakılır
    glossary: data.glossary.length,
    library: data.library.length,
    chapters: missing.length,
    prefs: data.prefs,
  };
}
