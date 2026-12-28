// Sayfa olarak eklenmiş PDF'in sayfalarını okurken çizer. Dosya okuma süresince bir kez açılır; sayfalar sırayla çizilir.
import * as db from './db.js';
import { IMAGE_PREFIX } from './books.js';
import { openPdf } from './pdf.js';
import { readStoredChunk } from './pdf-import.js';

const MIN_WIDTH = 1080;
const MAX_WIDTH = 1800; // yakınlaştırınca da okunaklı kalsın
const PAGE_SRC = new RegExp(`^${IMAGE_PREFIX}(sayfa:[0-9a-f]{16}/)(\\d+)$`);

let session = null; // { url, pdf: Promise, last: Promise }

const isPdfPage = (src) => PAGE_SRC.test(src);

async function open(url) {
  const info = await db.getValue(`novel:${url}`, null);
  if (!info?.fileBytes) throw new Error('PDF telefonda yok');
  return openPdf((i) => readStoredChunk(url, i), info.fileBytes);
}

export function closePdf() {
  const old = session;
  session = null;
  old?.pdf.then((pdf) => pdf.close(), () => {});
}

function sessionFor(url) {
  if (session?.url === url) return session;
  closePdf();
  const next = { url, pdf: open(url), last: Promise.resolve() };
  // Açılamayan dosya bir sonraki sayfada yeniden denensin
  next.pdf.catch(() => { if (session === next) session = null; });
  session = next;
  return next;
}

// → Blob; sıra gelene kadar sayfadan uzaklaşıldıysa undefined
export function loadPdfPage(src, { isWanted = () => true } = {}) {
  const [, url, number] = PAGE_SRC.exec(src);
  const current = sessionFor(url);
  const width = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, Math.round(Math.min(innerWidth, innerHeight) * devicePixelRatio * 1.4)));
  const job = current.last.then(async () => {
    if (!isWanted() || session !== current) return undefined;
    return (await current.pdf).renderPage(Number(number) - 1, width);
  });
  current.last = job.catch((err) => console.warn(`[pdf] sayfa ${number} çizilemedi: ${err.message}`));
  return job;
}

export { isPdfPage };
