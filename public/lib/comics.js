// Çizgi romanı kitaplığa ekler, siler ve dosya olarak geri verir. Kitaplardan ayrı adres kullanır; hiçbir zaman çevrilmez.
//   Eser adresi:  cizgi:<parmak izi>/      Bölüm adresi: cizgi:<parmak izi>/<sıra>/      Sayfa: img:cizgi:<parmak izi>/<sıra>
import * as db from './db.js';
import { addToLibrary } from './backend.js';
import { comicUrl, isSourceUrl } from './parser.js';
import { bufferedFile, readZipEntry } from './zip.js';
import { MAX_PAGE_BYTES, readComic } from './cbz.js';
import { imageInfo } from './image-info.js';
import { saveUserFile } from './save-file.js';
import { Zip, ZipPassThrough, strToU8 } from '../vendor/fflate.js';
import { IMAGE_PREFIX, coverDataUrl, deleteBookData, findExisting, fingerprint } from './books.js';

const UNFINISHED_KEY = 'cizgi-eklenen'; // eklenmesi süren eser: uygulama yarıda kapanırsa artıkları sonraki açılışta silinir
const FREE_SPACE_MARGIN = 50 * 1024 * 1024;
const LOOK_PREFIX = 'cizgi-gorunum:'; // eser başına okuma şekli ve yönü; eser silinse de kalır
const OWN_FILE = 'novel-ceviri.json'; // bu uygulamadan indirilen dosya eski kimliğiyle döner
const userError = (message) => Object.assign(new Error(message), { isUserError: true });
const noSpace = () => userError('Telefonda bu dosya için yeterli boş yer yok.');

// Kimlik: dosya listesi her sayfanın adını, boyunu ve sağlama toplamını içerir; dosyanın tamamını okumak gerekmez
async function comicId(file, directory) {
  const bytes = new Uint8Array(directory.length + 8);
  bytes.set(directory);
  new DataView(bytes.buffer).setFloat64(directory.length, file.size);
  return fingerprint(bytes);
}

async function ownId(file, entries) {
  const entry = entries.find((e) => e.name === OWN_FILE);
  if (!entry) return null;
  try {
    const { id } = JSON.parse(new TextDecoder().decode(await readZipEntry(file, entry, { maxBytes: 1024 })));
    return /^[0-9a-f]{16}$/.test(id) ? id : null;
  } catch {
    return null; // başka bir uygulamanın aynı adlı dosyası
  }
}

export async function checkSpace(bytes) {
  const { quota, usage } = (await navigator.storage?.estimate?.().catch(() => null)) || {};
  if (quota && quota - usage < bytes + FREE_SPACE_MARGIN) throw noSpace();
}

export function comicRecords(id, comic, { cover = null, now = new Date().toISOString(), makeUrl = comicUrl } = {}) {
  const url = makeUrl(id);
  const chapterUrl = (i) => (i >= 0 && i < comic.chapters.length ? makeUrl(id, i + 1) : null);
  const novel = { url, title: comic.title };
  const chapters = comic.chapters.map((c, i) => ({
    url: chapterUrl(i),
    title: c.title,
    prev: chapterUrl(i - 1),
    next: chapterUrl(i + 1),
    index: url,
    novel,
    novelUrl: url,
    sourceLang: comic.lang,
    blocks: c.blocks,
    translations: {},
    savedAt: now,
  }));
  const info = {
    url,
    title: comic.title,
    author: comic.author,
    sourceLang: comic.lang,
    cover,
    summary: comic.summary,
    isRtl: comic.isRtl,
    groups: [{ title: null, chapters: chapters.map((c) => ({ url: c.url, title: c.title, pages: c.blocks.length })) }],
    knownUrls: chapters.map((c) => c.url),
    newUrls: [],
    checkedAt: now,
    i18n: {},
  };
  return { novel, chapters, info };
}

// Sayfaları tek tek okuyup kaydeder: bellekte aynı anda bir sayfa bulunur. Vazgeçilirse null.
async function storePages(file, url, chapters, { isCancelled, onProgress }) {
  const total = chapters.reduce((sum, c) => sum + c.pages.length, 0);
  let cover = null;
  let done = 0;
  const stored = [];
  for (const chapter of chapters) {
    const blocks = [];
    for (const entry of chapter.pages) {
      if (isCancelled()) return null;
      const bytes = await readZipEntry(file, entry, { maxBytes: MAX_PAGE_BYTES });
      done += 1;
      const info = imageInfo(bytes);
      if (!info) {
        console.warn(`[cbz] resim değil, atlandı: ${entry.name}`);
        continue;
      }
      const src = `${IMAGE_PREFIX}${url}${String(done).padStart(5, '0')}`;
      await db.setValue(src, new Blob([bytes], { type: info.type }));
      cover ??= await coverDataUrl({ bytes, type: info.type });
      blocks.push({ type: 'img', src, name: entry.name, ...(info.w && info.h ? { w: info.w, h: info.h } : {}) });
      onProgress(done / total);
    }
    if (blocks.length) stored.push({ title: chapter.title, blocks });
  }
  if (!stored.length) throw userError('Bu dosyadaki resimler açılamadı.');
  return { chapters: stored, cover };
}

// → { url, title, pageCount, existed }; vazgeçilirse null
export async function importComic(source, { entries, directory }, { isCancelled = () => false, onProgress = () => {} } = {}) {
  const file = bufferedFile(source);
  const id = (await ownId(file, entries)) || (await comicId(file, directory));
  const url = comicUrl(id);
  const existing = await findExisting(url);
  if (existing) return existing;
  const comic = await readComic(file, entries);
  await checkSpace(comic.chapters.flatMap((c) => c.pages).reduce((sum, p) => sum + p.size, 0));
  return storeSafely(url, async () => {
    const stored = await storePages(file, url, comic.chapters, { isCancelled, onProgress });
    if (!stored) return null;
    const { novel, chapters, info } = comicRecords(id, { ...comic, chapters: stored.chapters }, { cover: stored.cover });
    await db.putMany('chapters', chapters);
    await db.setValue(`novel:${url}`, info);
    await addToLibrary(novel);
    return { url, title: comic.title, pageCount: chapters.reduce((sum, c) => sum + c.blocks.length, 0), existed: false };
  });
}

// Uzun süren kaydı yapar; yarıda kalırsa (hata, vazgeçme, uygulamanın kapanması) artıkları siler. work null döndürürse vazgeçilmiştir.
export async function storeSafely(url, work) {
  await db.setValue(UNFINISHED_KEY, url);
  try {
    const result = await work();
    if (result) await db.setValue(UNFINISHED_KEY, null);
    else await cleanUnfinished();
    return result;
  } catch (err) {
    await cleanUnfinished().catch((e) => console.warn(`[cbz] artıklar silinemedi: ${e.message}`));
    const reason = `${err.name} ${err.message}`;
    if (/quota|no space|write blobs/i.test(reason)) throw noSpace();
    if (/NotReadable|NotFoundError|could not be (read|found)/i.test(reason)) throw userError('Dosya okunurken kesildi. Telefonda yer azalmış olabilir; dosyayı yeniden seçip dene.');
    throw err;
  }
}

export async function cleanUnfinished() {
  const url = await db.getValue(UNFINISHED_KEY, null);
  if (!url) return;
  if (!(await db.getValue('library', [])).some((n) => n.url === url)) await deleteBookData(url);
  await db.setValue(UNFINISHED_KEY, null);
}

// Okuma şekli ve yönü: seçilmediyse yön dosyadaki bilgiden (ComicInfo.xml) gelir.
// Siteden okunan eserler web için tek uzun şerit olarak çizilmiştir: başlık ve ayraçlar ayrı sayfa gibi durmasın
export async function getComicLook(url) {
  const [look, info] = await Promise.all([db.getValue(LOOK_PREFIX + url, null), db.getValue(`novel:${url}`, null)]);
  return look || { mode: isSourceUrl(url) ? 'strip' : 'paged', isRtl: Boolean(info?.isRtl) };
}
export const saveComicLook = (url, look) => db.setValue(LOOK_PREFIX + url, look);

const escapeXml = (text) => String(text).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
export function comicInfoXml({ title, author, summary, sourceLang, isRtl }) {
  const fields = { Title: title, Writer: author, Summary: summary, LanguageISO: sourceLang, Manga: isRtl ? 'YesAndRightToLeft' : null };
  const body = Object.entries(fields).filter(([, v]) => v).map(([k, v]) => `<${k}>${escapeXml(v)}</${k}>`).join('');
  return `<?xml version="1.0" encoding="utf-8"?><ComicInfo>${body}</ComicInfo>`;
}

// CBZ'yi parça parça üretir: bellekte aynı anda bir sayfa bulunur
export async function* comicFileParts(id, info, pages, loadPage) {
  let ready = [];
  const zip = new Zip((err, chunk) => {
    if (err) throw err;
    if (chunk.length) ready.push(chunk);
  });
  const files = [[OWN_FILE, async () => strToU8(JSON.stringify({ id }))], ['ComicInfo.xml', async () => strToU8(comicInfoXml(info))],
    ...pages.map((p) => [p.name, () => loadPage(p.src)])];
  for (const [name, load] of files) {
    const entry = new ZipPassThrough(name);
    zip.add(entry);
    entry.push(await load(), true);
    yield* ready;
    ready = [];
  }
  zip.end();
  yield* ready;
}

// Çizgi romanı CBZ dosyası olarak telefona kaydeder (sadece kullanıcı isteyince) → { where, name }
export async function downloadComic(url) {
  const info = await db.getValue(`novel:${url}`, null);
  const chapters = await Promise.all((info?.knownUrls || []).map((u) => db.getChapter(u)));
  if (!chapters.length || chapters.includes(null)) throw userError('Bu eserin sayfaları telefonda yok; dosya hazırlanamadı.');
  const loadPage = async (src) => {
    const blob = await db.getValue(src, null);
    if (!blob) throw userError('Bu eserin bazı sayfaları telefonda yok; dosya hazırlanamadı.');
    return new Uint8Array(await blob.arrayBuffer());
  };
  const parts = () => comicFileParts(url.split(/[:/]/)[1], info, chapters.flatMap((c) => c.blocks), loadPage);
  return saveUserFile(parts, { title: info.title, extension: 'cbz', type: 'application/vnd.comicbook+zip' });
}
