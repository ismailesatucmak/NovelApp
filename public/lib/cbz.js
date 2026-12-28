// CBZ (çizgi roman, manga): sayfa resimlerinden oluşan ZIP dosyası. Klasörler bölüm olur; ComicInfo.xml varsa
// ad, yazar ve okuma yönü oradan alınır.
import { readZipEntry } from './zip.js';

export const MAX_PAGE_BYTES = 60 * 1024 * 1024;
const MAX_INFO_BYTES = 1024 * 1024;
const MAX_PAGES = 10000;
const IMAGE = /\.(jpe?g|jfif|png|gif|webp|avif)$/i;
const JUNK = /(^|\/)(__MACOSX\/|\.)/; // Mac'in eklediği kopyalar ve gizli dosyalar
const cbzError = (message) => Object.assign(new Error(message), { isUserError: true });

// "2.jpg" "10.jpg"dan önce gelir; klasör klasör karşılaştırılır
const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
export function comparePaths(a, b) {
  const [x, y] = [a.split('/'), b.split('/')];
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    const isFileX = i === x.length - 1;
    const isFileY = i === y.length - 1;
    if (isFileX !== isFileY) return isFileX ? -1 : 1; // klasörün kendi sayfaları (kapak) alt klasörlerden önce
    const order = collator.compare(x[i], y[i]) || (x[i] < y[i] ? -1 : x[i] > y[i] ? 1 : 0);
    if (order) return order;
  }
  return 0;
}

export const isEpubIndex = (entries) => entries.some((e) => e.name === 'META-INF/container.xml' || e.name === 'mimetype');

const folderOf = (name) => name.slice(0, Math.max(0, name.lastIndexOf('/')));

// Resimler klasörlerine göre bölümlere ayrılır → [{ title: klasörün adı ya da null, pages: [entry] }]
export function comicChapters(entries) {
  const pages = entries.filter((e) => IMAGE.test(e.name) && !JUNK.test(e.name) && e.size > 0).sort((a, b) => comparePaths(a.name, b.name));
  if (!pages.length) {
    const hasArchives = entries.some((e) => /\.(cbz|cbr|zip|rar)$/i.test(e.name));
    throw cbzError(hasArchives
      ? 'Bu dosyanın içinde başka arşivler var. Önce onu aç, içindeki CBZ dosyalarını tek tek ekle.'
      : 'Bu dosyada kitap ya da çizgi roman sayfası bulunamadı.');
  }
  if (pages.length > MAX_PAGES) throw cbzError('Bu dosyada çok fazla sayfa var; açılamadı.');
  const groups = new Map();
  for (const page of pages) {
    const folder = folderOf(page.name);
    groups.set(folder, [...(groups.get(folder) || []), page]);
  }
  return Array.from(groups, ([folder, list]) => ({ title: folder.split('/').pop() || null, pages: list }));
}

const textOf = (doc, name) => (doc.querySelector(name)?.textContent || '').trim() || null;

export function parseComicInfo(xml, parse = (text) => new DOMParser().parseFromString(text, 'text/xml')) {
  const doc = parse(xml.replace(/^\uFEFF/, ''));
  const [series, number, title] = ['Series', 'Number', 'Title'].map((n) => textOf(doc, n));
  return {
    title: series ? `${series}${number ? ` #${number}` : ''}` : title,
    author: textOf(doc, 'Writer') || textOf(doc, 'Penciller'),
    summary: textOf(doc, 'Summary'),
    lang: textOf(doc, 'LanguageISO'),
    isRtl: /righttoleft/i.test(textOf(doc, 'Manga') || ''),
  };
}

const titleFromFile = (fileName) => String(fileName || '').replace(/\.[^.]*$/, '').replace(/_/g, ' ').trim() || 'Çizgi roman';

// Dosya listesinden kitabın bilgileri ve bölümleri; sayfaların içeriği henüz okunmaz
export async function readComic(file, entries, { parse } = {}) {
  const chapters = comicChapters(entries);
  const infoEntry = entries.find((e) => /(^|\/)ComicInfo\.xml$/i.test(e.name) && !JUNK.test(e.name));
  let info = {};
  if (infoEntry) {
    try {
      info = parseComicInfo(new TextDecoder().decode(await readZipEntry(file, infoEntry, { maxBytes: MAX_INFO_BYTES })), parse);
    } catch (err) {
      console.warn(`[cbz] ComicInfo.xml okunamadı: ${err.message}`);
    }
  }
  const title = info.title || titleFromFile(file.name);
  return {
    title,
    author: info.author || null,
    summary: info.summary || null,
    lang: info.lang || null,
    isRtl: Boolean(info.isRtl),
    chapters: chapters.map((c, i) => ({ ...c, title: chapters.length === 1 ? title : c.title || (i === 0 ? 'Kapak' : `Bölüm ${i + 1}`) })),
  };
}
