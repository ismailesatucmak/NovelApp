// Telefondaki kitap dosyaları: EPUB, düz metin (TXT) ve PDF kitaplarını kitaplığa ekler. Bölümler web novel'larla aynı biçimde saklanır.
//   Kitap adresi:  kitap:<dosya parmak izi>/      Bölüm adresi: kitap:<parmak izi>/<sıra>/
// Adres dosyanın içeriğinden üretilir: aynı kitap yeniden eklenince kaldığın yer ve notlar yerinde durur.
import * as db from './db.js';
import { addToLibrary } from './backend.js';
import { bookUrl, isLocalUrl, isSourceUrl } from './parser.js';
import { saveUserFile } from './save-file.js';

const MAX_FILE_BYTES = 300 * 1024 * 1024;
const COVER_WIDTH = 400;
export const IMAGE_PREFIX = 'img:';
const userError = (message) => Object.assign(new Error(message), { isUserError: true });

export async function fingerprint(bytes) {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(hash.slice(0, 8), (b) => b.toString(16).padStart(2, '0')).join('');
}

// Kapak kitaplık kartında ve bölüm listesinde kullanılır: küçültülmüş hali kayda gömülür
export async function coverDataUrl(cover) {
  if (!cover) return null;
  try {
    const bitmap = await createImageBitmap(new Blob([cover.bytes], { type: cover.type }));
    const scale = Math.min(1, COVER_WIDTH / bitmap.width);
    const canvas = Object.assign(document.createElement('canvas'), {
      width: Math.round(bitmap.width * scale), height: Math.round(bitmap.height * scale),
    });
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    return canvas.toDataURL('image/jpeg', 0.82);
  } catch (err) {
    console.warn(`[kitap] kapak okunamadı: ${err.message}`);
    return null;
  }
}

// Ayrıştırılmış kitap → saklanacak kayıtlar (saf; testlerde kullanılır)
export function bookRecords(id, book, { cover = null, now = new Date().toISOString() } = {}) {
  const url = bookUrl(id);
  const chapterUrl = (i) => (i >= 0 && i < book.chapters.length ? bookUrl(id, i + 1) : null);
  const novel = { url, title: book.title };
  const chapters = book.chapters.map((c, i) => ({
    url: chapterUrl(i),
    title: c.title,
    prev: chapterUrl(i - 1),
    next: chapterUrl(i + 1),
    index: url,
    novel,
    novelUrl: url,
    sourceLang: book.lang,
    blocks: c.blocks.map((b) => (b.type === 'img' ? { ...b, src: `${IMAGE_PREFIX}${url}${b.src}` } : b)),
    translations: {},
    savedAt: now,
  }));
  const info = {
    url,
    title: book.title,
    author: book.author,
    sourceLang: book.lang,
    cover,
    summary: book.summary,
    groups: [{ title: null, chapters: chapters.map((c) => ({ url: c.url, title: c.title })) }],
    knownUrls: chapters.map((c) => c.url),
    newUrls: [],
    checkedAt: now,
    i18n: {},
  };
  return { novel, chapters, info };
}

// Biçim dosyanın adından değil içeriğinden anlaşılır
const UNSUPPORTED = {
  rar: 'CBR (RAR) dosyaları açılamıyor. Dosyayı bilgisayarda CBZ’ye (ZIP) çevirip yeniden ekle.',
  '7z': 'CB7 (7z) dosyaları açılamıyor. Dosyayı bilgisayarda CBZ’ye (ZIP) çevirip yeniden ekle.',
};
export async function sniffFormat(file) {
  const head = String.fromCharCode(...new Uint8Array(await file.slice(0, 6).arrayBuffer()));
  if (head.startsWith('PK\x03\x04')) return 'zip';
  if (head.startsWith('Rar!')) return 'rar';
  if (head.startsWith('7z\xbc\xaf')) return '7z';
  return head.startsWith('%PDF') ? 'pdf' : 'text';
}

async function parseBook(bytes, fileName) {
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 3 && bytes[3] === 4;
  if (isZip) return (await import('./epub.js')).parseEpub(bytes);
  return (await import('./txt.js')).parseTxt(bytes, { fileName });
}

export async function findExisting(url) {
  const known = await db.getValue(`novel:${url}`, null);
  if (!known || (await db.countChaptersByNovel(url)) !== known.knownUrls.length) return null;
  await addToLibrary({ url, title: known.title });
  return { url, title: known.title, chapterCount: known.knownUrls.length, existed: true };
}

// Açık kitaplıktaki eserin kimliği adından üretilir: sitedeki dosya yenilense de notlar ve kaldığın yer korunur
const sourceId = (key) => fingerprint(new TextEncoder().encode(key));

// Açık kitaplıktan indirip ekler. Zaten kitaplıktaysa hiç indirilmez. Kullanıcı vazgeçtiyse null.
export async function importFromSource(item, download, options = {}) {
  const id = await sourceId(item.key);
  const existing = await findExisting(bookUrl(id));
  if (existing) return existing;
  const result = await download(item, options);
  if (!result || options.isCancelled?.()) return null;
  return result.file ? importBook(result.file, { ...options, id }) : storeBook(id, result.book);
}

// Dosyayı kitaplığa ekler → { url, title, chapterCount, existed }
// ZIP dosyası EPUB değilse sayfa resimlerinden oluşan bir çizgi romandır (CBZ); o, bütünüyle belleğe alınmadan eklenir.
// PDF de parça parça okunur (pdf-import.js); options.askView metin mi sayfa mı olacağını sorar.
export async function importBook(file, { id: givenId = null, ...options } = {}) {
  const format = await sniffFormat(file);
  if (format === 'zip') {
    const index = await (await import('./zip.js')).readZipIndex(file);
    if (!(await import('./cbz.js')).isEpubIndex(index.entries)) return (await import('./comics.js')).importComic(file, index, options);
  } else if (format === 'pdf') return (await import('./pdf-import.js')).importPdf(file, options);
  else if (UNSUPPORTED[format]) throw userError(UNSUPPORTED[format]);
  if (file.size > MAX_FILE_BYTES) throw userError('Dosya çok büyük (en fazla 300 MB).');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const fileId = await fingerprint(bytes);
  const existing = await findExisting(bookUrl(fileId));
  if (existing) return existing;
  const book = await parseBook(bytes, file.name);
  // Bu uygulamadan indirilmiş dosya eski kimliğiyle döner: kaldığın yer ve notlar yerini bulur
  const id = book.id || givenId || fileId;
  const same = book.id ? await findExisting(bookUrl(id)) : null;
  if (same) return same;
  return storeBook(id, book);
}

export async function storeBook(id, book) {
  const url = bookUrl(id);
  const { novel, chapters, info } = bookRecords(id, book, { cover: await coverDataUrl(book.cover) });
  await db.putMany('kv', Array.from(book.images, ([path, img]) => [`${IMAGE_PREFIX}${url}${path}`, new Blob([img.bytes], { type: img.type })]));
  await db.putMany('chapters', chapters);
  // Boş liste: "henüz hiçbir dile çevrilmedi" (kaydı olmayan bölüm eski Türkçe kayıt sayılırdı)
  await db.putMany('kv', chapters.map((c) => [`tl:${c.url}`, []]));
  await db.setValue(`novel:${url}`, info);
  await addToLibrary(novel);
  return { url, title: book.title, chapterCount: chapters.length, existed: false };
}

// Kitabı EPUB dosyası olarak telefona kaydeder (sadece kullanıcı isteyince) → { where, name }
export async function downloadBook(url) {
  const info = await db.getValue(`novel:${url}`, null);
  const chapters = await Promise.all((info?.knownUrls || []).map((u) => db.getChapter(u)));
  if (!chapters.length || chapters.includes(null)) throw userError('Bu kitabın metni telefonda yok; dosya hazırlanamadı.');
  const sources = new Set(chapters.flatMap((c) => c.blocks.filter((b) => b.type === 'img').map((b) => b.src)));
  const images = new Map();
  for (const src of sources) {
    const blob = await db.getValue(src, null);
    if (blob) images.set(src, { bytes: new Uint8Array(await blob.arrayBuffer()), type: blob.type });
  }
  const { createBookFile } = await import('./book-file.js');
  const bytes = createBookFile(url.split(':')[1].slice(0, 16), {
    title: info.title, author: info.author, lang: info.sourceLang, summary: info.summary,
    cover: info.cover ? Uint8Array.from(atob(info.cover.split(',')[1]), (c) => c.charCodeAt(0)) : null,
    chapters, images,
  });
  return saveUserFile(bytes, { title: info.title, extension: 'epub', type: 'application/epub+zip' });
}

// Kitabın bölüm ve resimlerini siler (kaldığın yer, notlar ve vurgular kalır)
export async function deleteBookData(url) {
  if (isSourceUrl(url)) await db.deleteByPrefix(`novel:${url}`); // siteden okunan eserin sadece bölüm listesi kayıtlıdır
  if (!isLocalUrl(url)) return;
  await db.deleteChaptersByNovel(url);
  for (const prefix of [IMAGE_PREFIX, 'novel:', 'tl:']) await db.deleteByPrefix(prefix + url);
}

// Çizgi roman sayfası → Blob ya da null
export const loadBookImage = (src) => db.getValue(src, null);

// Bölümdeki kitap resimlerini ekranda gösterilebilir geçici adreslere çevirir; release() belleği boşaltır
export async function withBookImages(chapter) {
  const urls = [];
  const blocks = await Promise.all(chapter.blocks.map(async (b) => {
    if (b.type !== 'img' || !b.src.startsWith(IMAGE_PREFIX)) return b;
    const blob = await db.getValue(b.src, null);
    if (!blob) return b;
    const src = URL.createObjectURL(blob);
    urls.push(src);
    return { ...b, src };
  }));
  return { chapter: { ...chapter, blocks }, release: () => urls.forEach((u) => URL.revokeObjectURL(u)) };
}
