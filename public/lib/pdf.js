// PDF dosyasını pdf.js ile açar: yazıyı, içindekileri ve sayfa resimlerini verir.
// pdf.js büyük olduğu ve yeni bir WebView istediği için yalnızca PDF açılırken yüklenir.
import { readPageItems } from './pdf-lines.js';

const VENDOR = new URL('../vendor/pdfjs/', import.meta.url).href;
const MIN_CHROME = 125; // pdf.js 6 legacy derlemesinin istediği en eski sürüm
const CHUNK_BYTES = 4 * 1024 * 1024; // seçiciden gelen dosyada her okuma ~150 ms sürer: az sayıda büyük parça okunur
const CHUNKS_IN_MEMORY = 4;
export const PARALLEL_READS = 4;
const RANGE_BYTES = 256 * 1024;
const JPEG_QUALITY = 0.9;
const MAX_CANVAS_AREA = 4e6; // telefon belleği için sayfa resminin en çok piksel sayısı
const MAX_OUTLINE = 400;
const BLANK_SAMPLE = 48;
const userError = (message) => Object.assign(new Error(message), { isUserError: true });

const oldWebView = () => userError('Bu telefonda PDF açılamıyor. Google Play’den “Android System WebView” ve Chrome’u güncelleyip yeniden dene.');
// Eski WebView'de pdf.js anlaşılmaz hatalar verir ya da takılır: hiç denenmez
export const isWebViewTooOld = (userAgent) => Number(/Chrome\/(\d+)/.exec(userAgent)?.[1] ?? Infinity) < MIN_CHROME;

let library = null;
function loadLibrary() {
  if (isWebViewTooOld(navigator.userAgent)) return Promise.reject(oldWebView());
  library ||= import('../vendor/pdfjs/pdf.min.mjs').then((lib) => {
    lib.GlobalWorkerOptions.workerSrc = `${VENDOR}pdf.worker.min.mjs`;
    return lib;
  }).catch((err) => {
    library = null;
    console.warn(`[pdf] pdf.js yüklenemedi: ${err.message}`);
    throw oldWebView();
  });
  return library;
}

// Dosyanın istenen aralığını parçalar halinde okur; PDF içinde ileri geri gidildiği için son parçalar elde tutulur
export function chunkReader(readChunk, size, { chunkBytes = CHUNK_BYTES, keep = CHUNKS_IN_MEMORY } = {}) {
  const cache = new Map(); // parça sırası → baytları; en son kullanılan sondadır
  const pending = new Map();
  const waiting = [];
  let running = 0;
  // pdf.js yüzlerce aralığı aynı anda isteyebilir. Birkaç okuma birlikte daha hızlıdır ama hepsi birden belleği doldurur
  const inTurn = async (work) => {
    if (running >= PARALLEL_READS) await new Promise((resolve) => { waiting.push(resolve); });
    running += 1;
    try {
      return await work();
    } finally {
      running -= 1;
      waiting.shift()?.();
    }
  };
  const remember = (i, bytes) => {
    cache.delete(i);
    cache.set(i, bytes);
    if (cache.size > keep) cache.delete(cache.keys().next().value);
    return bytes;
  };
  const chunk = (i) => {
    if (cache.has(i)) return remember(i, cache.get(i));
    if (!pending.has(i)) pending.set(i, inTurn(() => readChunk(i)).then((bytes) => remember(i, bytes)).finally(() => pending.delete(i)));
    return pending.get(i);
  };
  return async (start, end) => {
    const out = new Uint8Array(Math.min(end, size) - start);
    for (let at = start; at < start + out.length;) {
      const i = Math.floor(at / chunkBytes);
      const part = (await chunk(i)).subarray(at - i * chunkBytes, Math.min(start + out.length - i * chunkBytes, chunkBytes));
      if (!part.length) throw new Error('dosya eksik');
      out.set(part, at - start);
      at += part.length;
    }
    return out;
  };
}

export const fileChunk = (file) => async (i) => new Uint8Array(await file.slice(i * CHUNK_BYTES, (i + 1) * CHUNK_BYTES).arrayBuffer());
export const chunkCount = (size) => Math.ceil(size / CHUNK_BYTES);

function readableError(err) {
  if (err.isUserError) return err;
  if (err.name === 'PasswordException') return userError('Bu PDF parolayla korunuyor. Parolasını kaldırıp yeniden ekle.');
  if (/InvalidPDF|FormatError|MissingPDF/.test(err.name)) return userError('Dosya bozuk ya da eksik inmiş; açılamadı.');
  return err;
}

// readChunk(i) → Uint8Array. Dönen nesne iş bitince close() ile kapatılmalıdır.
export async function openPdf(readChunk, size) {
  const lib = await loadLibrary();
  const read = chunkReader(readChunk, size);
  // Okuma hatasını pdf.js kendisi fark etmez, sonsuza dek beklerdi: her iş bu sözle yarıştırılır
  let fail;
  const failure = new Promise((_, reject) => { fail = reject; });
  failure.catch(() => {});
  const guard = (promise) => Promise.race([promise, failure]).catch((err) => { throw readableError(err); });

  const range = new lib.PDFDataRangeTransport(size, null);
  range.requestDataRange = (begin, end) => read(begin, end).then((bytes) => range.onDataRange(begin, bytes), fail);
  const task = lib.getDocument({
    range, rangeChunkSize: RANGE_BYTES, disableAutoFetch: true, disableStream: true, verbosity: 0,
    cMapUrl: `${VENDOR}cmaps/`, cMapPacked: true, standardFontDataUrl: `${VENDOR}standard_fonts/`, wasmUrl: `${VENDOR}wasm/`,
  });
  const close = () => task.destroy().catch((err) => console.warn(`[pdf] kapatılamadı: ${err.message}`));
  try {
    const doc = await guard(task.promise);
    if (!doc.numPages) throw userError('Bu PDF’te sayfa yok.');
    return createDocument(doc, guard, close);
  } catch (err) {
    await close();
    throw readableError(err);
  }
}

function createDocument(doc, guard, close) {
  // Sayfa bellekte kalmasın diye iş bitince temizlenir
  const withPage = async (i, work) => {
    const page = await guard(doc.getPage(i + 1));
    try {
      return await guard(work(page));
    } finally {
      page.cleanup();
    }
  };

  async function readOutline() {
    const list = [];
    const walk = async (nodes, depth) => {
      for (const node of nodes) {
        if (list.length >= MAX_OUTLINE) return;
        const place = await locate(node.dest).catch(() => null); // bozuk bağlantı
        if (place && node.title?.trim()) list.push({ title: node.title.replace(/\s+/g, ' ').trim(), depth, ...place });
        if (depth === 0) await walk(node.items || [], 1);
      }
    };
    const locate = async (dest) => {
      const target = typeof dest === 'string' ? await guard(doc.getDestination(dest)) : dest;
      if (!target) return null;
      const page = Number.isInteger(target[0]) ? target[0] : await guard(doc.getPageIndex(target[0]));
      const top = target[1]?.name === 'XYZ' ? target[3] : target[1]?.name === 'FitH' ? target[2] : null;
      const y = top == null ? null : await withPage(page, async (p) => p.getViewport({ scale: 1 }).convertToViewportPoint(0, top)[1]);
      return { page, y };
    };
    await walk((await guard(doc.getOutline())) || [], 0);
    return list;
  }

  async function draw(i, width) {
    return withPage(i, async (page) => {
      const base = page.getViewport({ scale: 1 });
      const scale = Math.min(width / base.width, Math.sqrt(MAX_CANVAS_AREA / (base.width * base.height)));
      const viewport = page.getViewport({ scale });
      const canvas = Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(viewport.width)), height: Math.max(1, Math.round(viewport.height)) });
      await page.render({ canvas, viewport }).promise;
      return canvas;
    });
  }

  return {
    pageCount: doc.numPages,
    close,
    readOutline,
    readInfo: async () => (await guard(doc.getMetadata()).catch(() => null))?.info || {},
    // → { w, h, items } (bkz. pdf-lines.js)
    readPage: (i) => withPage(i, async (page) => readPageItems((await page.getTextContent()).items, page.getViewport({ scale: 1 }))),
    pageSize: (i) => withPage(i, async (page) => {
      const { width, height } = page.getViewport({ scale: 1 });
      return { w: Math.round(width), h: Math.round(height) };
    }),
    // → Blob; skipBlank: boş sayfada null
    async renderPage(i, width, { skipBlank = false } = {}) {
      const canvas = await draw(i, width);
      try {
        if (skipBlank && isBlank(canvas)) return null;
        return toJpeg(canvas);
      } finally {
        canvas.width = 0; // tuvalin belleği hemen boşalsın
        canvas.height = 0;
      }
    },
  };
}

// canvas.toBlob WebView'de "boş vakit" bekler: her sayfada 4 saniye sürüyordu. toDataURL hemen yapar.
function toJpeg(canvas) {
  const binary = atob(canvas.toDataURL('image/jpeg', JPEG_QUALITY).split(',')[1]);
  return new Blob([Uint8Array.from(binary, (c) => c.charCodeAt(0))], { type: 'image/jpeg' });
}

function isBlank(canvas) {
  const small = Object.assign(document.createElement('canvas'), { width: BLANK_SAMPLE, height: BLANK_SAMPLE });
  const context = small.getContext('2d', { willReadFrequently: true });
  context.imageSmoothingQuality = 'high';
  context.drawImage(canvas, 0, 0, BLANK_SAMPLE, BLANK_SAMPLE);
  const { data } = context.getImageData(0, 0, BLANK_SAMPLE, BLANK_SAMPLE);
  let min = 255;
  let max = 0;
  for (let i = 0; i < data.length; i += 4) {
    const light = (data[i] + data[i + 1] + data[i + 2]) / 3;
    min = Math.min(min, light);
    max = Math.max(max, light);
  }
  return max - min < 12;
}
