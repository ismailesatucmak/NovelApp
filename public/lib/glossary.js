// Sözlük eşleştirme mantığı. Hem testler hem tarayıcı tarafından kullanılır.
//
// Bir sözlük girdisi: { id, from, to, matchSuffix, novelUrl?, lang? }
//   from        → çeviride geçen ifade (ör. "Son Patron")
//   to          → yerine yazılacak ifade (ör. "Last Boss")
//   matchSuffix → true ise ifade daha uzun bir kelimenin başında da eşleşir
//                 ("kılıç" → "kılıçlar"); false ise sadece tam kelime (+ kesme işaretli ek).
//   lang        → girdinin ait olduğu çeviri dili (eski girdilerde yok: Türkçe sayılır)
import { safeLocale, isNoSpaceLang } from './i18n.js';

const DEFAULT_LANG = 'tr';
export const entryLang = (e) => e?.lang || DEFAULT_LANG;

function escapeRegex(ch) {
  return ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Dilin kurallarıyla büyük/küçük harf duyarsız karakter sınıfı (Türkçede "i" → [iİ], "ı" → [ıI])
function charPattern(ch, locale) {
  const lower = ch.toLocaleLowerCase(locale);
  const upper = ch.toLocaleUpperCase(locale);
  if (lower === upper || lower.length !== 1 || upper.length !== 1) return escapeRegex(ch);
  return `[${escapeRegex(lower)}${escapeRegex(upper)}]`;
}

function termPattern(from, locale) {
  // Birden fazla boşluğu tek boşluk gibi kabul et
  return from
    .trim()
    .split(/\s+/)
    .map((word) => Array.from(word).map((c) => charPattern(c, locale)).join(''))
    .join('\\s+');
}

function isUpper(ch, locale) {
  return ch !== ch.toLocaleLowerCase(locale) && ch === ch.toLocaleUpperCase(locale);
}

// Eşleşen metnin büyük harf düzenini yeni ifadeye taşır
export function matchCase(matched, replacement, lang = DEFAULT_LANG) {
  if (!replacement) return replacement;
  const locale = safeLocale(lang);
  const letters = Array.from(matched).filter((c) => c.toLocaleLowerCase(locale) !== c.toLocaleUpperCase(locale));
  const allUpper = letters.length > 1 && letters.every((c) => isUpper(c, locale));
  if (allUpper) return replacement.toLocaleUpperCase(locale);
  const first = Array.from(matched)[0];
  if (first && isUpper(first, locale)) {
    const [head, ...rest] = Array.from(replacement);
    return head.toLocaleUpperCase(locale) + rest.join('');
  }
  return replacement;
}

export function normalizeEntries(entries) {
  return (entries || []).filter((e) => e && typeof e.from === 'string' && e.from.trim() && typeof e.to === 'string');
}

// Tüm girdiler için tek bir regex: uzun ifadeler önce, böylece "Son Patron" "Son"dan önce denenir
// ve bir girdinin çıktısı başka bir girdi tarafından yeniden değiştirilmez.
// Boşluksuz dillerde (Japonca, Çince, Tayca…) kelime sınırı aranmaz; terim cümlenin ortasında da eşleşir.
export function buildMatcher(entries, lang = DEFAULT_LANG) {
  const list = normalizeEntries(entries)
    .slice()
    .sort((a, b) => b.from.trim().length - a.from.trim().length);
  if (list.length === 0) return null;
  const locale = safeLocale(lang);
  const boundaries = !isNoSpaceLang(lang);
  const alternatives = list.map((e) => {
    const tail = e.matchSuffix || !boundaries ? '' : '(?![\\p{L}\\p{N}])';
    return `(${termPattern(e.from, locale)})${tail}`;
  });
  const head = boundaries ? '(?<![\\p{L}\\p{N}])' : '';
  const regex = new RegExp(`${head}(?:${alternatives.join('|')})`, 'gu');
  return { regex, list, lang };
}

// Metni parçalara ayırır: [{ text }, { text, entryId, original }, ...]
export function applyGlossary(text, entries, matcher = buildMatcher(entries)) {
  if (!text) return [];
  if (!matcher) return [{ text }];
  const parts = [];
  let last = 0;
  matcher.regex.lastIndex = 0;
  for (const m of text.matchAll(matcher.regex)) {
    const groupIndex = m.slice(1).findIndex((g) => g !== undefined);
    const entry = matcher.list[groupIndex];
    if (m.index > last) parts.push({ text: text.slice(last, m.index) });
    parts.push({ text: matchCase(m[0], entry.to, matcher.lang), entryId: entry.id, original: m[0] });
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}

export function applyGlossaryToString(text, entries, lang = DEFAULT_LANG) {
  return applyGlossary(text, entries, buildMatcher(entries, lang)).map((p) => p.text).join('');
}

// Tek bir girdinin verilen metinlerde kaç kez eşleşeceğini sayar (kaydetmeden önce önizleme)
export function countMatches(texts, entry, lang = DEFAULT_LANG) {
  const matcher = buildMatcher([{ ...entry, id: '__preview__', to: entry.to ?? '' }], lang);
  if (!matcher) return 0;
  return texts.reduce((sum, t) => sum + (t ? Array.from(t.matchAll(matcher.regex)).length : 0), 0);
}

// Bir novel'da ve bir dilde geçerli girdiler: o dildeki genel girdiler + o novel'a özel girdiler.
// Aynı ifade için novel'a özel girdi genel olanın yerini alır (iki eşdeğer seçenek yarışmasın diye).
export function entriesForNovel(entries, novelUrl, lang = DEFAULT_LANG) {
  const locale = safeLocale(lang);
  const key = (e) => e.from.trim().toLocaleLowerCase(locale);
  const list = normalizeEntries(entries).filter((e) => entryLang(e) === lang);
  const scoped = list.filter((e) => e.novelUrl && e.novelUrl === novelUrl);
  const overridden = new Set(scoped.map(key));
  const globals = list.filter((e) => !e.novelUrl && !overridden.has(key(e)));
  return [...globals, ...scoped];
}
