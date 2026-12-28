// Project Gutenberg kataloğu (OPDS 2, JSON). Her arama tek sayfa ister; sonraki sayfa sadece kullanıcı isteyince alınır.
// Kapak ve ilk bölümler sadece kullanıcı kitabın ön gösterimini açınca istenir.
import { fetchBytes, fetchJson } from './http.js';
import { pickPreview } from './preview.js';
import { decodeText, parseTxt } from './txt.js';

const SEARCH_URL = 'https://www.gutenberg.org/opds/search';
const PREVIEW_BYTES = 150000; // kitabın boyu ne olursa olsun düz metnin sadece başı alınır
const BOOK_START = /^\*\*\* ?START OF TH(?:E|IS) PROJECT GUTENBERG EBOOK.*$/im;
const BOOK_END = /^\*\*\* ?END OF TH(?:E|IS) PROJECT GUTENBERG EBOOK/im;
const MAX_BOOK_BYTES = 80 * 1024 * 1024;
const userError = (message) => Object.assign(new Error(message), { isUserError: true });
const list = (v) => (Array.isArray(v) ? v : v ? [v] : []);

// Katalogdan gelen adres sadece Gutenberg'in kendi sitesini gösterebilir
function ownUrl(href) {
  try {
    const url = new URL(href, SEARCH_URL);
    return url.protocol === 'https:' && /(^|\.)gutenberg\.org$/.test(url.hostname) ? url.href : null;
  } catch {
    return null;
  }
}

// "Carroll, Lewis" → "Lewis Carroll"
const personName = (a) => {
  const [last, first, ...rest] = String(a?.name ?? a ?? '').split(',').map((s) => s.trim());
  return first && !rest.length ? `${first} ${last}` : [last, first, ...rest].filter(Boolean).join(', ');
};

function coverOf(images) {
  const covers = list(images).filter((i) => /^image\//.test(i.type || '') && ownUrl(i.href)).sort((a, b) => (b.width || 0) - (a.width || 0));
  return covers.length ? ownUrl(covers[0].href) : null;
}

function readBook({ metadata = {}, links, images }) {
  const id = /\/ebooks\/(\d+)$/.exec(metadata.identifier || '')?.[1];
  const file = list(links).find((l) => l.type === 'application/epub+zip' && ownUrl(l.href));
  if (!id || !file || typeof metadata.title !== 'string') return null;
  return {
    key: `gutenberg:${id}`,
    title: metadata.title.split(/[\r\n]+/).map((s) => s.trim()).filter(Boolean).join(' · '),
    author: list(metadata.author).map(personName).filter(Boolean).join(', ') || null,
    lang: list(metadata.language)[0] || null,
    size: Number(file.length) || null,
    href: ownUrl(file.href),
    cover: coverOf(images),
  };
}

// Katalog yanıtı → { items, next }
export function readCatalog(data) {
  if (!Array.isArray(data?.publications) && !data?.metadata) throw userError('Gutenberg beklenmeyen bir yanıt verdi.');
  const next = list(data.links).find((l) => list(l.rel).includes('next'));
  return { items: list(data.publications).map(readBook).filter(Boolean), next: next ? ownUrl(next.href) : null };
}

export async function search(query, next = null) {
  return readCatalog(await fetchJson(next || `${SEARCH_URL}?query=${encodeURIComponent(query)}`));
}

// → importBook'un beklediği dosya
export async function download(item) {
  if (item.size > MAX_BOOK_BYTES) throw userError('Bu kitabın dosyası uygulamadan indirmek için çok büyük. Tarayıcıdan indirip dosya olarak ekleyebilirsin.');
  return { file: new Blob([await fetchBytes(item.href)]) };
}

// Düz metnin başı → ilk bölümler. Bayt sınırı bir harfin ortasına düşebilir: son satır başına kadar okunur
export function readPreview(bytes, title, { limit = PREVIEW_BYTES } = {}) {
  const isPartial = bytes.length >= limit;
  const part = isPartial ? bytes.subarray(0, bytes.lastIndexOf(0x0a, limit - 1) + 1) : bytes;
  const text = decodeText(part);
  const start = BOOK_START.exec(text);
  const body = (start ? text.slice(start.index + start[0].length) : text).split(BOOK_END)[0];
  const book = parseTxt(new TextEncoder().encode(body), { fileName: title });
  return { chapters: pickPreview(book.chapters, { isPartial }) };
}

export async function preview(item) {
  const id = item.key.split(':')[1];
  return readPreview(await fetchBytes(`https://www.gutenberg.org/cache/epub/${id}/pg${id}.txt`, { limit: PREVIEW_BYTES }), item.title);
}

export const loadCover = async (item) => (item.cover ? new Blob([await fetchBytes(item.cover)]) : null);
