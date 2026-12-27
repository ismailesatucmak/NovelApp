// Kitaplıktaki bir kitabı dosyaya (EPUB) çevirir; sadece kullanıcı "Dosya olarak indir"e basınca çalışır.
// Dosya her EPUB okuyucuda açılır. İçindeki OWN_FILE kaydı sayesinde bu uygulamaya geri eklenince
// bölümler birebir aynı olur: kaldığın yer, notlar ve yer imleri yerini bulur.
import { zipSync, strToU8 } from '../vendor/fflate.js';
import { readMarks, splitByMarks, withMarks } from './format.js';

export const OWN_FILE = 'META-INF/novel-ceviri.json';
const FORMAT = 1;
const EXTENSIONS = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp', 'image/svg+xml': 'svg' };
const IMAGE_NAME = /^kitap\/resim\/\d+\.(jpg|png|gif|webp|svg)$/;
const COVER_NAME = 'kitap/kapak.jpg';

// XML'de geçersiz denetim karakterleri atılır
const esc = (s) => String(s ?? '').replace(/[\0-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, '')
  .replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const XML = '<?xml version="1.0" encoding="utf-8"?>\n';
const page = (title, body, lang) =>
  `${XML}<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"${lang ? ` xml:lang="${esc(lang)}"` : ''}><head><title>${esc(title)}</title><style>.poem-line{margin:0 0 0 1.5em;text-indent:0}.poem-end{margin-bottom:1em}</style></head><body>${body}</body></html>`;

function blockHtml(b) {
  if (b.type === 'hr') return '<hr/>';
  if (b.type === 'img') return `<div><img src="${esc(b.src.slice('kitap/'.length))}" alt=""/></div>`;
  const html = splitByMarks(b.en, b.marks).map(runHtml).join('');
  if (b.heading) return `<h2>${html}</h2>`;
  return b.verse ? `<p class="poem-line${b.verse === 2 ? ' poem-end' : ''}">${html}</p>` : `<p>${html}</p>`;
}

function runHtml({ text, i, b }) {
  const inner = b ? `<strong>${esc(text)}</strong>` : esc(text);
  return i ? `<em>${inner}</em>` : inner;
}

// Paragrafın dosyada saklanan alanları; bozuk biçim bilgisi atılır, metin kalır
function paragraph(b) {
  const block = {
    type: 'p', en: b.en,
    ...(b.heading === true ? { heading: true } : {}),
    ...(b.verse === 1 || b.verse === 2 ? { verse: b.verse } : {}),
  };
  return withMarks(block, readMarks(b.marks, b.en.length));
}

function packageXml({ id, book, images, now }) {
  const items = [
    '<item id="nav" href="icindekiler.xhtml" media-type="application/xhtml+xml" properties="nav"/>',
    ...book.chapters.map((_, i) => `<item id="b${i + 1}" href="b${i + 1}.xhtml" media-type="application/xhtml+xml"/>`),
    ...images.map(({ name, type }, i) => `<item id="r${i}" href="${name.slice('kitap/'.length)}" media-type="${type}"/>`),
    book.cover ? '<item id="kapak" href="kapak.jpg" media-type="image/jpeg" properties="cover-image"/>' : '',
  ].join('');
  return `${XML}<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="kimlik"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/">`
    + `<dc:identifier id="kimlik">novel-ceviri:${id}</dc:identifier><dc:title>${esc(book.title)}</dc:title><dc:language>${esc(book.lang || 'und')}</dc:language>`
    + `${book.author ? `<dc:creator>${esc(book.author)}</dc:creator>` : ''}<meta property="dcterms:modified">${now.toISOString().slice(0, 19)}Z</meta></metadata>`
    + `<manifest>${items}</manifest><spine>${book.chapters.map((_, i) => `<itemref idref="b${i + 1}"/>`).join('')}</spine></package>`;
}

// book: { title, author, lang, summary, cover: Uint8Array | null, chapters: [{ title, blocks }], images: Map(src → { bytes, type }) }
export function createBookFile(id, book, now = new Date()) {
  const images = [...book.images].filter(([, img]) => EXTENSIONS[img.type])
    .map(([src, img], i) => ({ src, name: `kitap/resim/${i + 1}.${EXTENSIONS[img.type]}`, ...img }));
  const names = new Map(images.map((img) => [img.src, img.name]));
  // Resmi bulunmayan blok da sırasını korur (çizgiyle): notlar blok sırasına bağlıdır
  const toBlock = (b) => {
    if (b.type === 'img') return names.has(b.src) ? { type: 'img', src: names.get(b.src) } : { type: 'hr' };
    return b.type === 'hr' ? { type: 'hr' } : paragraph(b);
  };
  const own = { ...book, chapters: book.chapters.map((c) => ({ title: c.title, blocks: c.blocks.map(toBlock) })) };
  const nav = `<nav epub:type="toc"><ol>${own.chapters.map((c, i) => `<li><a href="b${i + 1}.xhtml">${esc(c.title)}</a></li>`).join('')}</ol></nav>`;
  const record = { format: FORMAT, id, title: book.title, author: book.author, lang: book.lang, summary: book.summary, chapters: own.chapters };
  const stored = { level: 0 }; // resimler zaten sıkıştırılmıştır; "mimetype" EPUB kuralı gereği sıkıştırılmaz
  return zipSync({
    mimetype: [strToU8('application/epub+zip'), stored],
    'META-INF/container.xml': strToU8(`${XML}<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="kitap/kitap.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`),
    [OWN_FILE]: strToU8(JSON.stringify(record)),
    'kitap/kitap.opf': strToU8(packageXml({ id, book: own, images, now })),
    'kitap/icindekiler.xhtml': strToU8(page(book.title, nav)),
    ...Object.fromEntries(own.chapters.map((c, i) => [`kitap/b${i + 1}.xhtml`, strToU8(page(c.title, `<h1>${esc(c.title)}</h1>${c.blocks.map(blockHtml).join('')}`, book.lang))])),
    ...Object.fromEntries(images.map((img) => [img.name, [img.bytes, stored]])),
    ...(book.cover ? { [COVER_NAME]: [book.cover, stored] } : {}),
  });
}

const text = (v) => (typeof v === 'string' && v ? v : null);
function readBlock(b) {
  if (b?.type === 'hr') return { type: 'hr' };
  if (b?.type === 'img' && IMAGE_NAME.test(b.src)) return { type: 'img', src: b.src };
  if (b?.type === 'p' && typeof b.en === 'string') return paragraph(b);
  return null;
}

// OWN_FILE içeriği → { id, …, chapters, imageNames, coverName }. Beklenen biçimde değilse null (dosya sıradan EPUB gibi okunur)
export function readOwnRecord(json) {
  let raw;
  try {
    raw = JSON.parse(json);
  } catch {
    return null;
  }
  if (raw?.format !== FORMAT || !/^[0-9a-f]{16}$/.test(raw.id) || !text(raw.title) || !Array.isArray(raw.chapters) || !raw.chapters.length) return null;
  const chapters = raw.chapters.map((c) => ({ title: text(c?.title), blocks: Array.isArray(c?.blocks) ? c.blocks.map(readBlock) : [] }));
  if (chapters.some((c) => !c.title || !c.blocks.length || c.blocks.includes(null))) return null;
  return {
    id: raw.id, title: raw.title, author: text(raw.author), lang: text(raw.lang), summary: text(raw.summary), chapters,
    imageNames: chapters.flatMap((c) => c.blocks.filter((b) => b.type === 'img').map((b) => b.src)),
    coverName: COVER_NAME,
  };
}
