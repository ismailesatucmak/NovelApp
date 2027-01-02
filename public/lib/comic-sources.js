// Kaynak sistemi: izinli sitelerdeki çizgi roman ve mangaları indirmeden okutur.
//   Eser adresi: kaynak:<site>/<eser>/      Bölüm adresi: kaynak:<site>/<eser>/<bölüm>/
// Telefona sadece bölüm listesi ve küçük kapak kaydedilir. Sayfalar açık bölüm boyunca bellekte durur, bölüm değişince silinir.
//
// Yeni site eklemek: about, getSeries(eser, dil, { force }), pageUrls(bölüm) ve fetchPage(adres) veren bir modül yaz,
// aşağıdaki listeye ekle. Yalnızca eserleri yayımlama hakkı olan ya da açık lisanslı siteler eklenir.
import * as db from './db.js';
import { imageInfo } from './image-info.js';
import * as peppercarrot from './peppercarrot.js';

const SOURCES = { peppercarrot };
const INFO_PREFIX = 'novel:';
const PARALLEL_PAGES = 6; // açık sayfa ve komşuları 4 istektir; uzağa atlayınca yeni sayfa eskileri beklemesin
const userError = (message) => Object.assign(new Error(message), { isUserError: true });

export const seriesUrl = (site, series) => `kaynak:${site}/${series}/`;
function partsOf(url) {
  const [site, series, chapter] = url.replace(/^kaynak:/, '').split('/');
  const source = Object.hasOwn(SOURCES, site) ? SOURCES[site] : null;
  if (!source) throw userError('Bu eserin kaynağı uygulamada yok.');
  return { site, source, series, chapter: chapter || null, url: seriesUrl(site, series) };
}

// ---------- Arama ----------
const plain = (text) => String(text).toLocaleLowerCase('tr').replace(/ı/g, 'i').normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// Siteye gitmeden adı uyan eserler; boş arama hepsini verir
export function findSeries(query, sources = Object.values(SOURCES)) {
  const words = plain(query).split(' ').filter(Boolean);
  if (!words.length && String(query).trim()) return [];
  return sources.flatMap(({ about }) => about.series
    .filter((s) => words.every((w) => plain(`${s.title} ${s.author} ${s.aliases || ''}`).includes(w)))
    .map((s) => ({ url: seriesUrl(about.id, s.id), title: s.title, author: s.author, licence: s.licence, sourceLabel: about.label })));
}

// Bulunan eserin genel bilgisi: bölüm sayısı, seçili dildeki bölümler, ilk ve son yayın tarihi
export async function describeSeries(url, lang) {
  const { source, series } = partsOf(url);
  const { chapters, lang: seriesLang } = await source.getSeries(series, lang);
  const dates = chapters.map((c) => c.date).filter(Boolean).sort();
  return {
    chapterCount: chapters.length,
    translatedCount: chapters.filter((c) => c.lang === seriesLang).length,
    lang: seriesLang,
    firstDate: dates[0] || null,
    lastDate: dates.at(-1) || null,
  };
}

// ---------- Bölüm listesi ----------
// Siteden gelen eser → saklanan kayıt. İlk çekişte bütün bölümler bilinir; "yeni" yalnızca sonradan eklenenlerdir
export function seriesRecord(url, series, previous, { forLang, cover = null, now = new Date().toISOString() }) {
  // Ad sayfası o an gelmediyse (tarih yok) aynı dildeki bilinen ad ve tarih korunur
  const known = new Map(previous?.forLang === forLang ? previous.groups.flatMap((g) => g.chapters).map((c) => [c.url, c]) : []);
  const chapters = series.chapters.map(({ id, ...c }) => {
    const chapter = { ...c, url: `${url}${id}/` };
    const old = known.get(chapter.url);
    return !c.date && old?.date ? { ...chapter, title: old.title, date: old.date } : chapter;
  });
  const urls = chapters.map((c) => c.url);
  const knownUrls = previous?.knownUrls || urls;
  const added = urls.filter((u) => !knownUrls.includes(u));
  return {
    url,
    title: series.title,
    author: series.author,
    summary: series.summary,
    sourceLang: series.lang,
    translators: series.translators,
    licence: series.licence,
    site: series.site,
    cover: cover || previous?.cover || null,
    forLang,
    groups: [{ title: null, chapters }],
    knownUrls: [...knownUrls, ...added],
    newUrls: [...new Set([...(previous?.newUrls || []), ...added])].filter((u) => urls.includes(u)),
    checkedAt: now,
    i18n: {},
  };
}

// Kapak bir kez alınır ve küçültülür; gelmezse renkli sırt görünür
async function loadCover(source, series) {
  try {
    const bytes = await source.fetchPage(series.cover);
    return await (await import('./books.js')).coverDataUrl({ bytes, type: imageInfo(bytes)?.type || 'image/jpeg' });
  } catch (err) {
    console.warn(`[kaynak] kapak: ${err.message}`);
    return null;
  }
}

export async function refreshSeries(url, lang, { force = true } = {}) {
  const { source, series: id } = partsOf(url);
  const previous = await db.getValue(INFO_PREFIX + url, null);
  const series = await source.getSeries(id, lang, { force });
  const cover = previous?.cover || (await loadCover(source, series));
  const record = seriesRecord(url, series, previous, { forLang: lang, cover });
  await db.setValue(INFO_PREFIX + url, record);
  return record;
}

// Kayıtlı liste; yoksa (ilk açılış, yedekten dönüş) ya da okuma dili değiştiyse siteden alınır
export async function loadSeries(url, lang, { force = false } = {}) {
  const known = await db.getValue(INFO_PREFIX + url, null);
  if (known && known.forLang === lang && !force) return known;
  try {
    return await refreshSeries(url, lang, { force });
  } catch (err) {
    if (!known || force) throw err;
    console.warn(`[kaynak] liste yenilenemedi: ${err.message}`);
    return known; // internet yok: eski dildeki liste hiç yoktan iyidir
  }
}

// ---------- Bölüm ----------
export async function getSourceChapter(chapterUrl, lang) {
  const { source, url } = partsOf(chapterUrl);
  const info = await loadSeries(url, lang);
  const chapters = info.groups.flatMap((g) => g.chapters);
  const i = chapters.findIndex((c) => c.url === chapterUrl);
  if (i < 0) throw userError('Bu bölüm kaynakta bulunamadı.');
  return {
    url: chapterUrl,
    title: chapters[i].title,
    prev: chapters[i - 1]?.url || null,
    next: chapters[i + 1]?.url || null,
    index: url,
    novel: { url, title: info.title },
    novelUrl: url,
    sourceLang: chapters[i].lang,
    blocks: source.pageUrls(chapters[i]).map((src) => ({ type: 'img', src })),
  };
}

// ---------- Sayfalar: yalnızca açık bölümünkiler, yalnızca bellekte ----------
// Sıra da bölüme aittir: önceki bölümün süren istekleri yeni bölümü bekletmez
const emptyChapter = (chapter, source) => ({ chapter, source, pages: new Map(), active: 0, waiting: [] });
let open = emptyChapter(null, null);

// Başka bölüme geçince ya da okuma ekranı kapanınca (null) öncekinin sayfaları bırakılır.
// Geç gelen yanıt eski bölümün listesine yazılır, yenisine karışmaz.
export function setOpenChapter(chapterUrl = null) {
  if (open.chapter === chapterUrl) return;
  open = emptyChapter(chapterUrl, chapterUrl ? partsOf(chapterUrl).source : null);
}
export const heldPageCount = () => open.pages.size;

async function inTurn(queue, fn) {
  if (queue.active >= PARALLEL_PAGES) await new Promise((resolve) => queue.waiting.push(resolve));
  else queue.active += 1;
  try {
    return await fn();
  } finally {
    const next = queue.waiting.shift();
    if (next) next(); // sıra doğrudan bekleyene geçer
    else queue.active -= 1;
  }
}

async function fetchBlob(source, src) {
  const bytes = await source.fetchPage(src);
  const info = imageInfo(bytes);
  if (!info) throw new Error('Gelen dosya resim değil.');
  return new Blob([bytes], { type: info.type });
}

export const isSourcePage = (src) => /^https:/.test(src);
// → Blob; sırası gelene kadar sayfadan uzaklaşıldıysa undefined. Alınamazsa hata verir ve sonraki deneme yeniden ister
export async function loadSourcePage(src, { isWanted = () => true } = {}) {
  const mine = open;
  if (!mine.source) return undefined;
  const known = mine.pages.get(src);
  if (known) return known;
  const job = inTurn(mine, () => (mine === open && isWanted() ? fetchBlob(mine.source, src) : undefined));
  mine.pages.set(src, job);
  try {
    const blob = await job;
    if (!blob) mine.pages.delete(src);
    return blob;
  } catch (err) {
    mine.pages.delete(src);
    throw err;
  }
}
