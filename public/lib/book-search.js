// Kitap içinde arama: telefondaki bölümler sırayla okunur, ekranda görünen metinde aranır. İnternet kullanılmaz.
const MAX_HITS = 200;
const SNIPPET_CHARS = 60;
const BATCH = 8; // bölümler küçük gruplar hâlinde okunur: tek tek okumak büyük kitapta saniyeler sürüyor
export const MIN_QUERY = 2;

// Harf harf sadeleştirme: metnin uzunluğu değişmez, bulunan yer asıl metinde de aynı yerdir.
// Büyük/küçük harf ve şapka/nokta farkı aranmaz: "isik" → "ışık", "Istanbul" → "İstanbul"
const cache = new Map([['ı', 'i'], ['’', "'"], ['‘', "'"], ['“', '"'], ['”', '"'], ['\u00a0', ' '], ['\n', ' ']]);
function foldChar(ch) {
  let out = cache.get(ch);
  if (out === undefined) {
    out = ch.toLowerCase().normalize('NFD')[0];
    cache.set(ch, out);
  }
  return out;
}
export function fold(text) {
  let out = '';
  for (let i = 0; i < text.length; i++) out += foldChar(text[i]);
  return out;
}

// Metindeki bütün eşleşmeler: [[baş, son], …]
export function findAll(text, query) {
  const needle = fold(query.trim());
  if (needle.length < MIN_QUERY) return [];
  const hay = fold(text);
  const out = [];
  for (let at = hay.indexOf(needle); at >= 0; at = hay.indexOf(needle, at + needle.length)) out.push([at, at + needle.length]);
  return out;
}

// Eşleşmenin çevresi, kelime ortasından kesilmeden: { before, match, after }
export function snippet(text, [start, end]) {
  const from = start <= SNIPPET_CHARS ? 0 : text.indexOf(' ', start - SNIPPET_CHARS) + 1 || start;
  const until = end + SNIPPET_CHARS >= text.length ? text.length : text.lastIndexOf(' ', end + SNIPPET_CHARS);
  return {
    before: (from > 0 ? '…' : '') + text.slice(Math.min(from, start), start),
    match: text.slice(start, end),
    after: text.slice(end, Math.max(until, end)) + (until < text.length ? '…' : ''),
  };
}

// Bir bölümdeki eşleşmeler: [{ bi: blok sırası, ratio: bloktaki yeri, before, match, after }]
function hitsIn(chapter, query, textOf) {
  return chapter.blocks.flatMap((block, bi) => {
    if (block.type !== 'p') return [];
    const text = textOf(block);
    return findAll(text, query).map((range) => ({ bi, ratio: range[0] / text.length, ...snippet(text, range) }));
  });
}

// urls: bölüm adresleri (sırayla). getView(url): ekranda gösterilecek bölüm, telefonda yoksa null.
// textOf(blok): ekrandaki metin. onHits(bölüm, eşleşmeler, sıra) sonuç çıkan her bölümde çağrılır.
// → { hits, searched, isFull }; iptal edilirse null
export async function searchChapters(urls, query, { getView, textOf, onHits, isCancelled = () => false }) {
  let hits = 0;
  let searched = 0;
  for (let start = 0; start < urls.length; start += BATCH) {
    const chapters = await Promise.all(urls.slice(start, start + BATCH).map(getView));
    if (isCancelled()) return null;
    for (const [i, chapter] of chapters.entries()) {
      if (!chapter) continue;
      searched += 1;
      const found = hitsIn(chapter, query, textOf);
      if (found.length) onHits(chapter, found.slice(0, MAX_HITS - hits), start + i);
      hits += found.length;
      if (hits >= MAX_HITS) return { hits: MAX_HITS, searched, isFull: true };
    }
  }
  return { hits, searched, isFull: false };
}
