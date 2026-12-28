// PDF'i kitaplığa ekler. İki yolu vardır:
//   Metin olarak  → sıradan bir kitap (kitap:<id>/): yazı boyu değişir, çevrilir, aranır, sesli okunur
//   Sayfa olarak  → dosyanın kendisi saklanır (sayfa:<id>/), sayfalar açıldıkça çizilir. Taranmış dosyada tek yol budur.
import * as db from './db.js';
import { addToLibrary } from './backend.js';
import { bookUrl, pdfUrl } from './parser.js';
import { IMAGE_PREFIX, coverDataUrl, findExisting, fingerprint, storeBook } from './books.js';
import { checkSpace, comicRecords, storeSafely } from './comics.js';
import { PARALLEL_READS, chunkCount, fileChunk, openPdf } from './pdf.js';
import { buildPdfBook, hasUsableText } from './pdf-text.js';
import { saveUserFile } from './save-file.js';

const SAMPLE_PAGES = 8; // yazı olup olmadığı bu kadar sayfaya bakarak anlaşılır
const MIN_PAGE_CHARS = 20; // bundan az yazısı olan sayfa resim sayılır
const MAX_PICTURE_PAGES = 80;
const PICTURE_WIDTH = 1000;
const COVER_WIDTH = 500;
const userError = (message) => Object.assign(new Error(message), { isUserError: true });
const chunkKey = (url, i) => `${IMAGE_PREFIX}${url}dosya/${String(i).padStart(5, '0')}`;

// Kimlik dosyanın başından, sonundan ve boyundan üretilir: yüzlerce MB'ı baştan sona okumak gerekmez
async function pdfId(readChunk, size) {
  const [head, tail] = await Promise.all([readChunk(0), readChunk(chunkCount(size) - 1)]);
  const bytes = new Uint8Array(head.length + tail.length + 8);
  bytes.set(head);
  bytes.set(tail, head.length);
  new DataView(bytes.buffer).setFloat64(head.length + tail.length, size);
  return fingerprint(bytes);
}

// Programların kendiliğinden yazdığı adlar ("Microsoft Word - tez.docx") kitap adı değildir
const isRealTitle = (s) => typeof s === 'string' && s.trim().length > 1 && !/^(microsoft word|untitled|adsız|başlıksız|document\d*$|slide \d)|\.(docx?|pdf|indd|tex|dvi|qxd|rtf|odt|pptx?)$/i.test(s.trim());
export function pdfTitle(info, fileName) {
  if (isRealTitle(info.Title)) return info.Title.replace(/\s+/g, ' ').trim();
  return String(fileName || '').replace(/\.pdf$/i, '').replace(/_+/g, ' ').replace(/\s+/g, ' ').trim() || 'Adsız PDF';
}

async function looksLikeText(pdf) {
  const count = Math.min(SAMPLE_PAGES, pdf.pageCount);
  const pages = [];
  for (let n = 0; n < count; n++) pages.push(await pdf.readPage(Math.floor(((n + 0.5) * pdf.pageCount) / count)));
  return hasUsableText(pages);
}

// ---------- Metin olarak ----------
async function readTextBook(pdf, meta, { isCancelled, onProgress }) {
  const images = new Map();
  const pages = [];
  for (let i = 0; i < pdf.pageCount; i++) {
    if (isCancelled()) return null;
    const page = await pdf.readPage(i);
    const hasText = page.items.reduce((sum, it) => sum + it.str.trim().length, 0) >= MIN_PAGE_CHARS;
    // Yazısız sayfa (çizim, harita, fotoğraf) kaybolmasın; ilk sayfa zaten kapaktır
    if (!hasText && i > 0 && images.size < MAX_PICTURE_PAGES) {
      const blob = await pdf.renderPage(i, PICTURE_WIDTH, { skipBlank: true });
      if (blob) {
        const path = `sayfa-${i + 1}.jpg`;
        images.set(path, { bytes: new Uint8Array(await blob.arrayBuffer()), type: blob.type });
        page.image = path;
      }
    }
    pages.push(page);
    onProgress((i + 1) / pdf.pageCount);
  }
  const { chapters, lang } = buildPdfBook(pages, { title: meta.title, outline: await pdf.readOutline() });
  if (!chapters.length) throw userError('Bu PDF’te okunabilir metin bulunamadı.');
  return { ...meta, summary: null, lang, chapters, images };
}

// ---------- Sayfa olarak ----------
// Sayfa aralıkları dosyanın içindekiler listesinden; liste yoksa tek bölüm
export function pageChapters(outline, pageCount, title) {
  const starts = outline.filter((o) => o.depth === 0).reduce((list, { title: name, page }) => {
    if (page < 0 || page >= pageCount || page < (list.at(-1)?.page ?? 0)) return list;
    if (list.at(-1)?.page === page) return list;
    return [...list, { title: name, page }];
  }, []);
  if (starts.length < 2) return [{ title, from: 0, to: pageCount }];
  const all = starts[0].page > 0 ? [{ title: 'Başlangıç', page: 0 }, ...starts] : starts;
  return all.map((s, i) => ({ title: s.title, from: s.page, to: all[i + 1]?.page ?? pageCount }));
}

async function storePages(pdf, readChunk, size, url, id, meta, { isCancelled, onProgress }) {
  const chunks = chunkCount(size);
  const total = chunks + pdf.pageCount / 20;
  const ahead = []; // yazılırken sıradaki parçalar okunur
  const readAhead = (i) => {
    const job = readChunk(i);
    job.catch(() => {}); // hata sırası gelince ele alınır
    ahead.push(job);
  };
  for (let i = 0; i < Math.min(chunks, PARALLEL_READS); i++) readAhead(i);
  for (let i = 0; i < chunks; i++) {
    if (isCancelled()) return null;
    const bytes = await ahead.shift();
    if (i + PARALLEL_READS < chunks) readAhead(i + PARALLEL_READS);
    await db.setValue(chunkKey(url, i), new Blob([bytes], { type: 'application/octet-stream' }));
    onProgress((i + 1) / total);
  }
  const sizes = [];
  for (let i = 0; i < pdf.pageCount; i++) {
    if (isCancelled()) return null;
    sizes.push(await pdf.pageSize(i));
    if (i % 20 === 0) onProgress((chunks + i / 20) / total);
  }
  const chapters = pageChapters(await pdf.readOutline(), pdf.pageCount, meta.title).map((c) => ({
    title: c.title,
    blocks: sizes.slice(c.from, c.to).map((s, n) => ({ type: 'img', src: `${IMAGE_PREFIX}${url}${c.from + n + 1}`, ...s })),
  }));
  const records = comicRecords(id, { ...meta, lang: null, summary: null, isRtl: false, chapters }, { cover: await coverDataUrl(meta.cover), makeUrl: pdfUrl });
  await db.putMany('chapters', records.chapters);
  await db.setValue(`novel:${url}`, { ...records.info, fileBytes: size });
  await addToLibrary(records.novel);
  return { url, title: meta.title, pageCount: pdf.pageCount, existed: false };
}

// askView() → 'text' | 'pages' | null (vazgeçildi). → { url, title, … }; vazgeçilirse null
export async function importPdf(file, { askView = async () => 'text', isCancelled = () => false, onProgress = () => {} } = {}) {
  const readChunk = fileChunk(file);
  const pdf = await openPdf(readChunk, file.size);
  try {
    const id = await pdfId(readChunk, file.size);
    const view = (await looksLikeText(pdf)) ? await askView() : 'pages';
    if (!view || isCancelled()) return null;
    const url = view === 'text' ? bookUrl(id) : pdfUrl(id);
    const existing = await findExisting(url);
    if (existing) return existing;
    const info = await pdf.readInfo();
    const cover = await pdf.renderPage(0, COVER_WIDTH);
    const meta = {
      title: pdfTitle(info, file.name),
      author: typeof info.Author === 'string' && info.Author.trim() ? info.Author.trim() : null,
      cover: { bytes: new Uint8Array(await cover.arrayBuffer()), type: cover.type },
    };
    if (view === 'text') {
      const book = await readTextBook(pdf, meta, { isCancelled, onProgress });
      return book && !isCancelled() ? await storeBook(id, book) : null;
    }
    await checkSpace(file.size);
    return await storeSafely(url, () => storePages(pdf, readChunk, file.size, url, id, meta, { isCancelled, onProgress }));
  } finally {
    await pdf.close();
  }
}

// Eklenen dosyanın aynısını telefona kaydeder (sadece kullanıcı isteyince) → { where, name }
export async function downloadPdf(url) {
  const info = await db.getValue(`novel:${url}`, null);
  if (!info) throw userError('Bu PDF telefonda yok; dosya hazırlanamadı.');
  async function* parts() {
    for (let i = 0; i < chunkCount(info.fileBytes); i++) yield readStoredChunk(url, i);
  }
  return saveUserFile(parts, { title: info.title, extension: 'pdf', type: 'application/pdf' });
}

export async function readStoredChunk(url, i) {
  const blob = await db.getValue(chunkKey(url, i), null);
  if (!blob) throw userError('Bu PDF’in bir parçası telefonda yok. Dosyayı yeniden ekle; kaldığın yer korunur.');
  return new Uint8Array(await blob.arrayBuffer());
}
