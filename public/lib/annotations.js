// Vurgular, notlar ve kelime defteri: saf yardımcılar + cihazda saklama.
//
// Vurgular ham çeviri metnine (sözlük uygulanmadan önceki b.tr) göre saklanır: {bi, start, end, quote}.
// Böylece sözlükte bir değişiklik yapılsa bile vurgu kaymaz. Ekranda gösterirken konumlar
// sözlük uygulanmış metne çevrilir.
import * as db from './db.js';
import { getTargetLang } from './i18n.js';

// Vurgu ve kelimelerin dili (eski kayıtlarda yok: Türkçe sayılır)
export const itemLang = (x) => x?.lang || 'tr';

// ---------- Ham metin ↔ ekrandaki metin konum dönüşümü ----------
// parts: applyGlossary çıktısı [{ text, original? }]. original varsa o parça sözlükle değiştirilmiştir.

// Ekrandaki konumu ham metindeki konuma çevirir. Değiştirilmiş bir ifadenin içine düşerse ifadenin sınırına yaslanır.
export function renderedToRaw(parts, offset, edge = 'start') {
  let r = 0;
  let a = 0;
  for (const p of parts) {
    const rLen = p.text.length;
    const aLen = (p.original ?? p.text).length;
    if (offset <= r + rLen) {
      if (p.original === undefined) return a + (offset - r);
      if (offset === r) return a;
      if (offset === r + rLen) return a + aLen;
      return edge === 'start' ? a : a + aLen;
    }
    r += rLen;
    a += aLen;
  }
  return a;
}

// Ham metindeki konumu ekrandaki konuma çevirir
export function rawToRendered(parts, offset, edge = 'start') {
  let r = 0;
  let a = 0;
  for (const p of parts) {
    const rLen = p.text.length;
    const aLen = (p.original ?? p.text).length;
    if (offset <= a + aLen) {
      if (p.original === undefined) return r + (offset - a);
      if (offset === a) return r;
      if (offset === a + aLen) return r + rLen;
      return edge === 'start' ? r : r + rLen;
    }
    r += rLen;
    a += aLen;
  }
  return r;
}

// Kayıtlı vurgunun ham metindeki yerini bulur. Bölüm yeniden çevrildiyse alıntıyı arar; bulamazsa null.
export function resolveAnchor(raw, hl) {
  if (!raw || !hl?.quote) return null;
  if (raw.slice(hl.start, hl.end) === hl.quote) return { start: hl.start, end: hl.end };
  let best = -1;
  for (let i = raw.indexOf(hl.quote); i !== -1; i = raw.indexOf(hl.quote, i + 1)) {
    if (best === -1 || Math.abs(i - hl.start) < Math.abs(best - hl.start)) best = i;
  }
  return best === -1 ? null : { start: best, end: best + hl.quote.length };
}

const MIN_MOVED_QUOTE = 12;

// Vurgunun bölümdeki yeri: { bi, start, end }. Kitap yeniden eklenip paragraf sırası kaydıysa (ör. şiir artık
// satır satır) alıntının geçtiği en yakın paragraf kullanılır; kısa alıntı yanlış yere düşmesin diye aranmaz.
export function locateHighlight(blocks, hl) {
  const at = (bi) => {
    const block = blocks[bi];
    const anchor = block?.type === 'p' ? resolveAnchor(block.tr || block.en, hl) : null;
    return anchor && { bi, ...anchor };
  };
  const own = at(hl.bi);
  if (own || !hl.quote || hl.quote.length < MIN_MOVED_QUOTE) return own;
  for (let d = 1; d < blocks.length + hl.bi; d++) {
    const near = at(hl.bi + d) || at(hl.bi - d);
    if (near) return near;
  }
  return null;
}

// ---------- Cümle ayıklama (kelime defteri için) ----------
const SENTENCE_END = /[.!?…。！？؟۔।]/;
const CLOSERS = /["”’」』)\]]/;

// [start, end) aralığını içeren cümleyi döndürür
export function sentenceAround(text, start, end = start) {
  if (!text) return '';
  let s = start;
  while (s > 0) {
    const prev = text[s - 1];
    if (SENTENCE_END.test(prev)) break;
    // Kapanış tırnağından önce cümle sonu varsa (ör. ...dedi.」) orada da bölünür
    if (CLOSERS.test(prev) && s > 1 && SENTENCE_END.test(text[s - 2])) break;
    s--;
  }
  let e = Math.max(end, start);
  while (e < text.length && !SENTENCE_END.test(text[e])) e++;
  while (e < text.length && (SENTENCE_END.test(text[e]) || CLOSERS.test(text[e]))) e++;
  return text.slice(s, e).trim();
}

// Sözlükte aranabilecek kadar kısa bir seçim mi?
export const isLookupText = (text, maxWords) => /\p{L}/u.test(text) && text.length <= 60 && text.trim().split(/\s+/).length <= maxWords;

// ---------- Yerel tarih ve tekrar takvimi ----------
const pad = (n) => String(n).padStart(2, '0');

// Telefonun saatine göre gün anahtarı (UTC değil): 00:00–03:00 arası okuma bir önceki güne yazılmasın
export const dayKey = (date = new Date()) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

export function addDays(key, n) {
  const [y, m, d] = key.split('-').map(Number);
  return dayKey(new Date(y, m - 1, d + n));
}

// Leitner kutuları: bildikçe aralık uzar; bilinmeyen kart yarın tekrar gelir
export const LEITNER_DAYS = [1, 2, 4, 8, 16];

export function reviewCard(card, knew, today = dayKey()) {
  const box = knew ? Math.min(LEITNER_DAYS.length, (card.box || 1) + 1) : 1;
  return {
    ...card,
    box,
    due: addDays(today, knew ? LEITNER_DAYS[box - 1] : 1),
    reviews: (card.reviews || 0) + 1,
    updatedAt: new Date().toISOString(),
  };
}

export const dueCards = (cards, today = dayKey(), limit = 20) =>
  cards.filter((c) => !c.due || c.due <= today).sort((a, b) => String(a.due || '').localeCompare(String(b.due || ''))).slice(0, limit);

// ---------- Saklama ----------
const HIGHLIGHTS_KEY = 'highlights';
const VOCAB_KEY = 'vocab';
const BOOKMARKS_KEY = 'bookmarks';
const MAX_SNIPPET = 160;
export const HIGHLIGHT_COLORS = ['yellow', 'green', 'blue', 'pink'];
const MAX_NOTE = 2000;
const MAX_TEXT = 1000;

const newId = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
const clip = (v, n) => (typeof v === 'string' ? v.slice(0, n) : null);

function createLock() {
  let queue = Promise.resolve();
  return (fn) => {
    const job = queue.then(fn, fn);
    queue = job.catch(() => {});
    return job;
  };
}
const withLock = createLock();

async function updateList(key, fn) {
  return withLock(async () => {
    const list = await db.getValue(key, []);
    const next = fn(list);
    await db.setValue(key, next);
    return next;
  });
}

export const getHighlights = () => db.getValue(HIGHLIGHTS_KEY, []);
export const getVocab = () => db.getValue(VOCAB_KEY, []);

export async function saveHighlight(input) {
  // Yeni vurgu bölüm ve paragraf olmadan kaydedilemez (Defter'de "nereye ait" bilinmeyen kayıt oluşmasın)
  const isNew = !input.id;
  if (isNew && (typeof input.chapterUrl !== 'string' || !Number.isInteger(input.bi) || typeof input.quote !== 'string' || !input.quote)) {
    throw new Error('Vurgu kaydedilemedi: seçim bir paragrafa ait değil.');
  }
  const now = new Date().toISOString();
  const color = HIGHLIGHT_COLORS.includes(input.color) ? input.color : 'yellow';
  let saved = null;
  await updateList(HIGHLIGHTS_KEY, (list) => {
    const existing = input.id ? list.find((h) => h.id === input.id) : null;
    saved = existing
      ? { ...existing, color, note: clip(input.note, MAX_NOTE) ?? existing.note, updatedAt: now }
      : {
          id: newId(),
          chapterUrl: input.chapterUrl,
          chapterTitle: clip(input.chapterTitle, 300),
          chapterTitleTr: clip(input.chapterTitleTr, 300),
          novelUrl: input.novelUrl || null,
          novelTitle: clip(input.novelTitle, 300),
          bi: input.bi,
          start: input.start,
          end: input.end,
          quote: clip(input.quote, MAX_TEXT),
          lang: input.lang || getTargetLang(),
          color,
          note: clip(input.note, MAX_NOTE) || '',
          createdAt: now,
          updatedAt: now,
        };
    return existing ? list.map((h) => (h.id === saved.id ? saved : h)) : [...list, saved];
  });
  return saved;
}

export const deleteHighlight = (id) => updateList(HIGHLIGHTS_KEY, (list) => list.filter((h) => h.id !== id));

export async function saveVocab(input) {
  const now = new Date().toISOString();
  let saved = null;
  await updateList(VOCAB_KEY, (list) => {
    const existing = input.id ? list.find((v) => v.id === input.id) : null;
    saved = existing
      ? { ...existing, ...input, note: clip(input.note, MAX_NOTE) ?? existing.note, updatedAt: now }
      : {
          id: newId(),
          term: clip(input.term, 200),
          sentenceTr: clip(input.sentenceTr, MAX_TEXT),
          paragraphEn: clip(input.paragraphEn, MAX_TEXT * 2),
          note: clip(input.note, MAX_NOTE) || '',
          chapterUrl: input.chapterUrl || null,
          chapterTitleTr: clip(input.chapterTitleTr, 300),
          novelUrl: input.novelUrl || null,
          novelTitle: clip(input.novelTitle, 300),
          bi: Number.isInteger(input.bi) ? input.bi : null,
          lang: input.lang || getTargetLang(),
          box: 1,
          due: dayKey(),
          reviews: 0,
          createdAt: now,
          updatedAt: now,
        };
    return existing ? list.map((v) => (v.id === saved.id ? saved : v)) : [saved, ...list];
  });
  return saved;
}

export const replaceVocab = (card) => updateList(VOCAB_KEY, (list) => list.map((v) => (v.id === card.id ? card : v)));
export const deleteVocab = (id) => updateList(VOCAB_KEY, (list) => list.filter((v) => v.id !== id));

// ---------- Yer imleri ----------
export const getBookmarks = () => db.getValue(BOOKMARKS_KEY, []);

// Yer iminin listede görünen metni: işaretli yerden (resimse en yakın paragraftan) başlayan kısa alıntı
export function bookmarkSnippet(blocks, { bi, ratio = 0 }) {
  if (blocks.length && blocks.every((b) => b.type === 'img')) return `Sayfa ${bi + 1}`; // çizgi roman
  const textOf = (b) => (b?.type === 'p' ? b.tr || b.en || '' : '');
  const own = textOf(blocks[bi]);
  const text = own || blocks.slice(bi + 1).map(textOf).find(Boolean) || blocks.slice(0, bi).map(textOf).findLast(Boolean) || '';
  const from = own ? Math.floor(own.length * ratio) : 0;
  const space = from > 0 ? text.indexOf(' ', from) : -1;
  const start = space > 0 && space < text.length - 20 ? space + 1 : 0;
  const part = text.slice(start, start + MAX_SNIPPET);
  return `${start ? '…' : ''}${part}${start + MAX_SNIPPET < text.length ? '…' : ''}`;
}

export async function saveBookmark(input) {
  if (typeof input.chapterUrl !== 'string' || !Number.isInteger(input.bi)) throw new Error('okunan yer bulunamadı.');
  const now = new Date().toISOString();
  const saved = {
    id: newId(),
    chapterUrl: input.chapterUrl,
    chapterTitle: clip(input.chapterTitle, 300),
    chapterTitleTr: clip(input.chapterTitleTr, 300),
    novelUrl: input.novelUrl || null,
    novelTitle: clip(input.novelTitle, 300),
    bi: input.bi,
    ratio: Number((input.ratio || 0).toFixed(3)),
    snippet: clip(input.snippet, MAX_SNIPPET + 2) || '',
    lang: input.lang || getTargetLang(),
    createdAt: now,
    updatedAt: now,
  };
  await updateList(BOOKMARKS_KEY, (list) => [...list, saved]);
  return saved;
}

export const deleteBookmarks = (ids) => updateList(BOOKMARKS_KEY, (list) => list.filter((b) => !ids.includes(b.id)));

// Yedekten geri yüklerken: aynı kimlikte daha yeni olan kazanır
export function mergeById(current, incoming) {
  const map = new Map(current.map((x) => [x.id, x]));
  for (const x of incoming || []) {
    if (!x || typeof x.id !== 'string') continue;
    const existing = map.get(x.id);
    if (!existing || String(x.updatedAt || '') > String(existing.updatedAt || '')) map.set(x.id, x);
  }
  return Array.from(map.values());
}

export async function importAnnotations({ highlights = [], vocab = [], bookmarks = [] }) {
  await updateList(HIGHLIGHTS_KEY, (list) => mergeById(list, highlights));
  await updateList(VOCAB_KEY, (list) => mergeById(list, vocab));
  await updateList(BOOKMARKS_KEY, (list) => mergeById(list, bookmarks));
}
