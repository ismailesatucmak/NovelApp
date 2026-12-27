// Project Gutenberg kataloğu (OPDS 2, JSON). Her arama tek sayfa ister; sonraki sayfa sadece kullanıcı isteyince alınır.
// Kapak resimleri istenmez: kullanıcı dokunmadan bir şey inmesin.
import { fetchBytes, fetchJson } from './http.js';

const SEARCH_URL = 'https://www.gutenberg.org/opds/search';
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

function readBook({ metadata = {}, links }) {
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
