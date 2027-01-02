// Novel düzeyindeki bilgiler: içindekiler (bölüm listesi), kapak, özet, yeni bölüm kontrolü ve toplu indirme.
// Hepsi cihazda çalışır; sadece kaynak siteye ve Google Çeviri'ye istek atılır.
import { whileBusy } from './busy.js';
import { parseNovelIndex, isBookUrl, isPagedUrl, isLocalUrl, isSourceUrl } from './parser.js';
import { loadSeries, refreshSeries } from './comic-sources.js';
import { translateTexts } from './translator.js';
import { fetchPage } from './http.js';
import * as db from './db.js';
import { prepareChapter, isChapterSaved, getChapterLangs } from './backend.js';
import { getTargetLang, sameLanguage } from './i18n.js';
import { langsInclude } from './chapters.js';

const INFO_PREFIX = 'novel:';
const POSITION_PREFIX = 'pos:';
const UPDATE_INTERVAL_MS = 6 * 60 * 60 * 1000; // aynı novel en fazla 6 saatte bir kontrol edilir
const DELAY_BETWEEN_NOVELS_MS = 1500;
const DELAY_BETWEEN_DOWNLOADS_MS = 1500;
export const FINISHED_PCT = 0.95;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Saklanan biçim: İngilizce başlıklar + dile göre çeviriler
//   { url, title, cover, summary, groups: [{ title, chapters: [{ url, title }] }], knownUrls, newUrls, checkedAt,
//     i18n: { [dil]: { summarySrc, summary, groups: { [başlık]: çeviri }, chapters: { [adres]: çeviri } } } }
// Ekrana verilen görünümde eski alanlar (summaryTr, groups[].titleTr, chapters[].titleTr) seçili dile göre doldurulur.

// Eski (sadece Türkçe) kayıtları yeni biçime çevirir
export function normalizeNovelInfo(info) {
  if (!info || info.i18n) return info;
  const tr = { summarySrc: info.summary || null, summary: info.summaryTr || null, groups: {}, chapters: {} };
  const groups = (info.groups || []).map((g) => {
    if (g.title && g.titleTr) tr.groups[g.title] = g.titleTr;
    return {
      title: g.title,
      chapters: g.chapters.map((c) => {
        if (c.titleTr) tr.chapters[c.url] = c.titleTr;
        return { url: c.url, title: c.title };
      }),
    };
  });
  const { summaryTr, ...rest } = info;
  return { ...rest, groups, i18n: { tr } };
}

export function novelView(info, lang = getTargetLang()) {
  if (!info) return null;
  const d = info.i18n?.[lang] || {};
  return {
    ...info,
    lang,
    summaryTr: d.summarySrc === info.summary ? d.summary || null : null,
    groups: info.groups.map((g) => ({
      ...g,
      titleTr: g.title ? d.groups?.[g.title] || g.title : null,
      chapters: g.chapters.map((c) => ({ ...c, titleTr: d.chapters?.[c.url] || c.title })),
    })),
  };
}

const readInfo = async (novelUrl) => normalizeNovelInfo(await db.getValue(INFO_PREFIX + novelUrl, null));
export const getNovelInfo = async (novelUrl, lang = getTargetLang()) => novelView(await readInfo(novelUrl), lang);
const saveNovelInfo = (info) => db.setValue(INFO_PREFIX + info.url, info);

export const flattenToc = (info) => info?.groups?.flatMap((g) => g.chapters) || [];

// Çevrilecek metinlerin planı (tek dil için): daha önce çevrilmiş başlıklar yeniden gönderilmez.
// Bölüm başlıkları adrese göre eşlenir; "Interlude" gibi tekrar eden başlıklar kaymaya yol açmaz.
// langData: o dilin daha önceki çevirileri { summarySrc, summary, groups, chapters } (yoksa null)
export function planIndexTranslation(index, langData) {
  const knownChapters = new Map(Object.entries(langData?.chapters || {}));
  const knownGroups = new Map(Object.entries(langData?.groups || {}));
  const summaryLines = langData?.summarySrc === index.summary ? [] : (index.summary || '').split('\n').filter(Boolean);
  const groupTitles = [...new Set(index.groups.map((g) => g.title).filter((t) => t && !knownGroups.has(t)))];
  const pendingChapters = index.groups.flatMap((g) => g.chapters).filter((c) => !knownChapters.get(c.url));
  return {
    summaryLines,
    groupTitles,
    pendingChapters,
    knownChapters,
    knownGroups,
    texts: [...summaryLines, ...groupTitles, ...pendingChapters.map((c) => c.title)],
  };
}

// Google'dan gelen çeviriyi (plan.texts ile aynı sırada) o dilin verisine yerleştirir
export function applyIndexTranslation(index, langData, plan, out) {
  let i = 0;
  const summary = plan.summaryLines.length ? out.slice(0, (i += plan.summaryLines.length)).join('\n') : langData?.summary || null;
  const groups = Object.fromEntries(plan.knownGroups);
  for (const t of plan.groupTitles) groups[t] = out[i++];
  const chapters = Object.fromEntries(plan.knownChapters);
  for (const c of plan.pendingChapters) chapters[c.url] = out[i++];
  return { summarySrc: index.summary || null, summary, groups, chapters };
}

async function translateIndex(index, langData, lang) {
  const plan = planIndexTranslation(index, langData);
  if (!plan.texts.length && langData) return langData;
  const out = plan.texts.length ? await translateTexts(plan.texts, { target: lang, source: index.sourceLang || (isBookUrl(index.url) ? 'auto' : 'en') }) : [];
  return applyIndexTranslation(index, langData, plan, out);
}

// İçindekiler sayfasını çeker, seçili dile çevirir ve yeni bölümleri işaretler.
// İlk çekişte tüm bölümler "bilinen" sayılır; rozet sadece sonradan eklenenler için çıkar.
export async function refreshNovelInfo(novelUrl, lang = getTargetLang()) {
  if (isLocalUrl(novelUrl)) return loadNovelInfo(novelUrl, { lang }); // dosyadan gelen kitabın güncellenecek sayfası yok
  if (isSourceUrl(novelUrl)) return novelView(await refreshSeries(novelUrl, lang), lang);
  const previous = await readInfo(novelUrl);
  const index = parseNovelIndex(await fetchPage(novelUrl), novelUrl);
  // Boş liste genelde geçici bir sorundur (Cloudflare sayfası, site değişikliği): önceki listeyi silme,
  // ilk çekişte de boş "bilinen" listesi kaydetme (yoksa sonraki çekişte her bölüm "yeni" görünür)
  if (index.chapterCount === 0) throw new Error('Bölüm listesi bulunamadı; sayfa yapısı farklı ya da site geçici olarak erişilemiyor.');
  const langData = await translateIndex(index, previous?.i18n?.[lang] || null, lang);
  const urls = flattenToc(index).map((c) => c.url);
  const knownUrls = previous?.knownUrls || urls;
  const known = new Set(knownUrls);
  const added = urls.filter((u) => !known.has(u));
  const info = {
    url: novelUrl,
    title: index.title,
    cover: index.cover,
    summary: index.summary,
    groups: index.groups.map((g) => ({ title: g.title, chapters: g.chapters.map((c) => ({ url: c.url, title: c.title })) })),
    knownUrls: [...knownUrls, ...added],
    newUrls: [...new Set([...(previous?.newUrls || []), ...added])].filter((u) => urls.includes(u)),
    checkedAt: new Date().toISOString(),
    i18n: { ...(previous?.i18n || {}), [lang]: langData },
  };
  await saveNovelInfo(info);
  return novelView(info, lang);
}

// Kitabın bölüm adlarını çevirir; liste bunu beklemeden kendi dilinde açılır.
// Yeni çeviri yoksa (hepsi hazır, aynı dil ya da internet yok) null döner.
export async function translateBookInfo(novelUrl, lang = getTargetLang()) {
  const info = await readInfo(novelUrl);
  if (!info || isPagedUrl(novelUrl) || sameLanguage(info.sourceLang, lang)) return null;
  const current = info.i18n?.[lang] || null;
  try {
    const langData = await translateIndex(info, current, lang);
    if (langData === current) return null;
    const saved = { ...info, i18n: { ...info.i18n, [lang]: langData } };
    await saveNovelInfo(saved);
    return novelView(saved, lang);
  } catch (err) {
    console.warn(`[kitap] bölüm adları çevrilemedi: ${err.message}`);
    return null;
  }
}

// Liste kayıtlıysa sadece eksik başlıkları seçili dile çevirir (siteye gitmeden); yoksa siteden çeker
export async function loadNovelInfo(novelUrl, { force = false, lang = getTargetLang() } = {}) {
  if (isSourceUrl(novelUrl)) return novelView(await loadSeries(novelUrl, lang, { force }), lang);
  const info = await readInfo(novelUrl);
  if (isLocalUrl(novelUrl)) {
    if (!info) throw new Error('Bu kitabın dosyası telefonda yok. Kitaplıktan dosyasını yeniden ekle.');
    return novelView(info, lang);
  }
  if (!info || force) return refreshNovelInfo(novelUrl, lang);
  const current = info.i18n?.[lang] || null;
  const langData = await translateIndex(info, current, lang);
  if (langData !== current) {
    // Çeviri sürerken liste güncellenmiş olabilir: en son kayda ekle
    const latest = (await readInfo(novelUrl)) || info;
    const saved = { ...latest, i18n: { ...(latest.i18n || {}), [lang]: langData } };
    await saveNovelInfo(saved);
    return novelView(saved, lang);
  }
  return novelView(info, lang);
}

// İçindekiler açılınca "yeni" rozeti temizlenir
export async function markNewSeen(novelUrl) {
  const info = await readInfo(novelUrl);
  if (info?.newUrls?.length) await saveNovelInfo({ ...info, newUrls: [] });
}

// Kitaplıktaki novel'ları sırayla kontrol eder (site Cloudflare arkasında; arka arkaya yüklenmemek için bekleyerek)
export async function checkForUpdates(novelUrls, { force = false, onUpdate } = {}) {
  let first = true;
  for (const url of novelUrls.filter((u) => !isLocalUrl(u))) {
    const info = await readInfo(url);
    const fresh = info?.checkedAt && Date.now() - new Date(info.checkedAt).getTime() < UPDATE_INTERVAL_MS;
    if (fresh && !force) continue;
    if (!first) await sleep(DELAY_BETWEEN_NOVELS_MS);
    first = false;
    try {
      onUpdate?.(url, await refreshNovelInfo(url), null);
    } catch (err) {
      onUpdate?.(url, novelView(info), err);
    }
  }
}

// Her bölümün durumu: 'finished' | 'opened' | 'saved' | 'none' (+ yüzde).
// "saved" = seçili dilde internetsiz okunabilir (sadece başka dilde çevrilmiş bölüm "indirildi" sayılmaz).
export async function getChapterStates(novelUrl, lang = getTargetLang()) {
  const [positions, savedUrls, langEntries] = await Promise.all([
    db.getEntriesByPrefix(POSITION_PREFIX + novelUrl),
    db.getChapterUrlsByNovel(novelUrl),
    getChapterLangs(novelUrl),
  ]);
  const langsByUrl = new Map(langEntries.map(([key, langs]) => [key.slice(3), langs]));
  // Dil kaydı olmayan eski bölümler sadece Türkçe çevrilmişti
  const readable = savedUrls.filter((u) => langsInclude(langsByUrl.get(u) || ['tr'], lang));
  const states = new Map(readable.map((u) => [u, { state: 'saved', pct: 0 }]));
  for (const [key, pos] of positions) {
    const url = key.slice(POSITION_PREFIX.length);
    const best = Math.max(pos.maxPct ?? 0, pos.pct || 0);
    states.set(url, { state: best >= FINISHED_PCT ? 'finished' : 'opened', pct: pos.pct || 0 });
  }
  return states;
}

// ---------- Toplu indirme (sadece uygulama açıkken çalışır) ----------
const listeners = new Set();
let job = null;

const emit = () => {
  for (const fn of listeners) fn(job && { ...job });
};
export const onDownloadChange = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
export const currentDownload = () => job && { ...job };
export const cancelDownload = () => {
  if (job && !job.finished) job = { ...job, cancelled: true };
  emit();
};

export const downloadChapters = (novelUrl, urls) => whileBusy(() => runDownload(novelUrl, urls));

async function runDownload(novelUrl, urls) {
  if (job && !job.finished) throw new Error('Zaten bir indirme sürüyor.');
  job = { novelUrl, total: urls.length, done: 0, current: null, error: null, cancelled: false, finished: false };
  emit();
  for (const url of urls) {
    if (job.cancelled) break;
    job = { ...job, current: url };
    emit();
    try {
      const wasSaved = await isChapterSaved(url);
      await prepareChapter(url);
      job = { ...job, done: job.done + 1 };
      emit();
      if (!wasSaved) await sleep(DELAY_BETWEEN_DOWNLOADS_MS);
    } catch (err) {
      job = { ...job, error: err.message };
      break;
    }
  }
  job = { ...job, current: null, finished: true };
  emit();
  return job;
}
