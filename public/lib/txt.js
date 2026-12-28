// Düz metin (.txt) kitapları: yazı kodlamasını, paragrafları ve bölüm başlıklarını bulur.
// Çıktı parseEpub ile aynı biçimdedir; bölümler aynı yoldan saklanır ve çevrilir.
import { balanceUnderscores, readUnderscores, withMarks } from './format.js';
import { buildChapters } from './epub.js';

const MAX_PARAGRAPH_CHARS = 3000; // satır sonu olmayan dosyalarda paragraf cümle sonlarından bölünür
const MAX_HEADING_CHARS = 90;
const MAX_WRAP_WIDTH = 120; // satırlar bundan uzunsa metin elle bölünmemiştir: her satır bir paragraf
const CONTENTS_RUN = 3; // arada metin olmadan art arda gelen bu kadar başlık "İçindekiler" sayılır
const LANGUAGE_SAMPLE_CHARS = 60000;
const txtError = (message) => Object.assign(new Error(message), { isUserError: true });

// ---------- Yazı kodlaması ----------
const startsWith = (bytes, ...head) => head.every((b, i) => bytes[i] === b);
const NOT_TEXT = 'Bu dosya açılamadı. EPUB, PDF ve düz metin (.txt) kitapları açılabilir.';

export function decodeText(bytes) {
  if (startsWith(bytes, 0xff, 0xfe)) return new TextDecoder('utf-16le').decode(bytes);
  if (startsWith(bytes, 0xfe, 0xff)) return new TextDecoder('utf-16be').decode(bytes);
  const isPdf = startsWith(bytes, 0x25, 0x50, 0x44, 0x46);
  const isRtf = startsWith(bytes, 0x7b, 0x5c, 0x72, 0x74, 0x66);
  if (isPdf || isRtf || bytes.subarray(0, 65536).includes(0)) throw txtError(NOT_TEXT);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    // UTF-8 değilse eski Türkçe/Batı Avrupa Windows kodlaması denenir. Yazının çoğu ASCII dışıysa
    // dosya başka bir alfabededir; anlamsız harfler göstermek yerine söylenir.
    let ascii = 0;
    let other = 0;
    for (const b of bytes) {
      if (b >= 0x80) other++;
      else if (b > 0x20) ascii++;
    }
    if (other > ascii) throw txtError('Dosyanın yazı kodlaması tanınamadı. Dosyayı UTF-8 olarak kaydedip yeniden dene.');
    return new TextDecoder('windows-1254').decode(bytes);
  }
}

// ---------- Bölüm başlıkları ----------
const fold = (s) => s.replace(/[İIı]/g, 'i').toLowerCase();
const END = '(?![\\p{L}\\p{N}])';
const NUMBER = `(?:\\d{1,4}|[ivxlcdm]{1,8}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|(?:thir|four|fif|six|seven|eigh|nine)teen|(?:twenty|thirty|forty|fifty)(?:[- ](?:one|two|three|four|five|six|seven|eight|nine))?|bir|iki|üç|dört|beş|alti|yedi|sekiz|dokuz|on(?: (?:bir|iki|üç|dört|beş|alti|yedi|sekiz|dokuz))?)`;
const ORDINAL = '(?:\\d{1,4}\\.?|[ivxlcdm]{1,8}\\.|(?:(?:on|yirmi|otuz|kirk) ?)?(?:birinci|ikinci|üçüncü|dördüncü|beşinci|altinci|yedinci|sekizinci|dokuzuncu)|ilk|son|onuncu|yirminci|otuzuncu)';
const HEADINGS = [
  new RegExp(`^(chapter|part|book|volume|act|bölüm|kisim|kitap|cilt|perde|kapitel|teil|chapitre|partie|capítulo|capitulo|parte)\\s+(?:the\\s+)?${NUMBER}${END}`, 'u'),
  new RegExp(`^${ORDINAL}\\s*(bölüm|kisim|kitap|cilt|perde|kapitel)${END}`, 'u'),
  new RegExp(`^(prologue|epilogue|preface|foreword|afterword|introduction|interlude|prolog|epilog|önsöz|sonsöz|giriş|sunuş)${END}`, 'u'),
  /^第[0-9０-９一二三四五六七八九十百千零〇两]+([章回卷部节節話话])/u,
];

// Satır bir bölüm başlığıysa { kind, bare }; değilse null. bare: "CHAPTER I." gibi adı olmayan başlık
export function headingOf(line) {
  if (!line || line.length > MAX_HEADING_CHARS) return null;
  const text = fold(line);
  for (const re of HEADINGS) {
    const m = re.exec(text);
    if (!m) continue;
    // Katlama harf sayısını değiştirmez; kalan kısım özgün satırdan okunur
    const rest = line.slice(m[0].length).trim();
    const bare = /^[.:\-–—]*$/.test(rest);
    // "Chapter 2 was the best." bir cümledir: ayraçsız ad büyük harfle başlar ve noktayla bitmez
    const isTitle = /^[.:\-–—)(]/.test(rest) || (/^[\p{Lu}\p{Lo}"“'‘]/u.test(rest) && !/[.,;]$/.test(rest));
    return bare || isTitle ? { kind: m[1], bare } : null;
  }
  return null;
}

// ---------- Paragraflar ----------
const isCjk = (ch) => /[\u3000-\u30ff\u3400-\u9fff\uff00-\uffef]/.test(ch || '');
const joinLines = (a, b) => (/\p{L}-$/u.test(a) || (isCjk(a.at(-1)) && isCjk(b[0])) ? a + b : `${a} ${b}`);

// Satırlar sabit genişlikte elle bölünmüşse o genişliği, değilse 0 döndürür
function wrapWidth(lines) {
  const lengths = lines.map((l) => l.trim().length).filter(Boolean).sort((a, b) => a - b);
  const width = lengths[Math.floor(lengths.length * 0.9)] || 0;
  if (width < 40 || width > MAX_WRAP_WIDTH) return 0;
  return lengths.filter((n) => n >= width * 0.8).length >= lengths.length * 0.4 ? width : 0;
}

// → [[satır, …], …]: aynı paragrafa ait satırlar bir arada
function groupLines(lines, width) {
  const groups = [];
  let open = false;
  let prev = '';
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      open = false;
      continue;
    }
    const indented = /^(\t|\u3000| {2,})/.test(raw) && !/^(\t|\u3000| {2,})/.test(prev);
    // Sonraki satırın ilk kelimesi önceki satıra sığardı: satır bilerek bitirilmiş (şiir, liste, paragraf sonu)
    const couldFit = prev.trim().length + 1 + line.split(/\s/, 1)[0].length < width * 0.85;
    if (open && width && !indented && !couldFit) groups.at(-1).push(line);
    else groups.push([line]);
    if (!open) groups.at(-1).afterBlank = true;
    open = true;
    prev = raw;
  }
  return groups;
}

// Boş satırla ayrılmış bir kümenin bütün satırları bilerek kısa bitirilmişse şiirdir (ya da adres, liste)
function markVerse(groups, width) {
  if (!width) return groups;
  const starts = groups.flatMap((g, i) => (g.afterBlank ? [i] : []));
  const verse = new Map();
  starts.forEach((start, n) => {
    const end = starts[n + 1] ?? groups.length;
    if (end - start < 2 || groups.slice(start, end).some((g) => g.length > 1)) return;
    balanceUnderscores(groups.slice(start, end).map(([line]) => line))
      .forEach((line, i, all) => verse.set(start + i, { line, verse: i === all.length - 1 ? 2 : 1 }));
  });
  return groups.map((g, i) => (verse.has(i) ? Object.assign([verse.get(i).line], { afterBlank: g.afterBlank, verse: verse.get(i).verse }) : g));
}

export function splitParagraph(text) {
  if (text.length <= MAX_PARAGRAPH_CHARS) return [text];
  const parts = [''];
  for (const sentence of text.match(/[^.!?…。！？]+[.!?…。！？]*["”’」』)]*\s*|[.!?…。！？]+\s*/gu) || [text]) {
    for (let i = 0; i < sentence.length; i += MAX_PARAGRAPH_CHARS) {
      const piece = sentence.slice(i, i + MAX_PARAGRAPH_CHARS);
      if (parts.at(-1) && parts.at(-1).length + piece.length > MAX_PARAGRAPH_CHARS) parts.push('');
      parts[parts.length - 1] += piece;
    }
  }
  return parts.map((p) => p.trim()).filter(Boolean);
}

// Metin → sırayla paragraflar ve başlık adayları: [{ text, heading: { kind } | null } | { rule: true }]
function toItems(text) {
  const lines = text.replace(/^\uFEFF/, '').replace(/\r\n?|[\u2028\f\v]/g, '\n').replace(/[\0\u00ad\u200b]/g, '').split('\n');
  const width = wrapWidth(lines);
  const groups = markVerse(groupLines(lines, width), width);
  const items = [];
  for (let i = 0; i < groups.length; i++) {
    const group = groups[i];
    const [first] = group;
    if (group.length === 1 && /^([*\-–—_=~#•·]\s*){3,}$/.test(first)) {
      items.push({ rule: true });
      continue;
    }
    // Boşlukla ayrılmış kısa bir liste (içindekiler) başlık değildir: elle bölünmüş metinde başlık tek başına durur
    const next = groups[i + 1];
    const alone = !width || (group.afterBlank && (!next || next.afterBlank));
    const heading = group.length === 1 ? headingOf(first) : null;
    if (heading && alone) {
      items.push({ text: first, heading });
      continue;
    }
    // "CHAPTER I." satırının hemen altında bölümün adı
    const hasName = heading?.bare && group.afterBlank && next?.length === 1 && !next.afterBlank && (!groups[i + 2] || groups[i + 2].afterBlank);
    if (hasName && width && next[0].length <= MAX_HEADING_CHARS && !headingOf(next[0])) {
      items.push({ text: `${first.replace(/[:\-–—]$/, '')} ${next[0]}`, heading });
      i++;
      continue;
    }
    for (const part of splitParagraph(group.reduce(joinLines))) items.push({ text: part, heading: null, verse: group.verse });
  }
  return items;
}

// "İçindekiler" listesindeki başlıklar bölüm başlatmaz; üst üste yazılmış aynı başlığın ilki atılır
export function resolveHeadings(items) {
  const out = items.map((it) => ({ ...it }));
  const same = (a, b) => fold(a) === fold(b);
  for (let i = 0; i < out.length; i++) {
    if (!out[i].heading) continue;
    let end = i;
    while (out[end + 1]?.heading) end++;
    const run = out.slice(i, end + 1);
    const last = run.at(-1);
    if (run.length >= CONTENTS_RUN) {
      const parent = run.at(-2).heading.kind !== last.heading.kind ? run.at(-2) : null; // "Part One" + "Chapter 1"
      // Son başlık ileride yine geçiyorsa bu da listenin parçasıdır. "Chapter 1" her kısımda geçer: varsa kısım adına bakılır
      const key = (parent || last).text;
      const repeatsLater = out.slice(end + 1).some((it) => it.heading && same(it.text, key));
      for (const it of run) if (repeatsLater || (it !== last && it !== parent)) it.heading = null;
    } else if (run.length === 2 && fold(last.text).startsWith(fold(run[0].text))) {
      run[0].drop = true;
    }
    i = end;
  }
  return out.filter((it) => !it.drop);
}

// ---------- Dil tahmini ----------
const COMMON_WORDS = {
  tr: 've bir bu için ama gibi çok daha değil ne kadar sonra olarak onu ben diye',
  en: 'the and of to was that he she it with his her had for you not',
  de: 'der die und das ist nicht ein ich sie mit den war auf dem sich',
  fr: 'le les et il elle une des que dans pas qui est pour vous avait',
  es: 'el los y una que las por con no se su había pero para del',
};
const WORD_SETS = Object.entries(COMMON_WORDS).map(([lang, words]) => [lang, new Set(words.split(' '))]);

// Emin değilse null: çeviri motoru dili kendisi bulur (yanlış tahmin kitabı çevrilmeden bırakabilirdi)
export function guessLanguage(text) {
  const start = Math.max(0, Math.floor(text.length / 2 - LANGUAGE_SAMPLE_CHARS / 2));
  const words = text.slice(start, start + LANGUAGE_SAMPLE_CHARS).toLocaleLowerCase('tr').replace(/ı/g, 'i').match(/\p{L}+/gu) || [];
  if (words.length < 50) return null;
  const scores = WORD_SETS
    .map(([lang, set]) => ({ lang, share: words.filter((w) => set.has(w)).length / words.length }))
    .sort((a, b) => b.share - a.share);
  return scores[0].share >= 0.06 && scores[0].share >= scores[1].share * 2 ? scores[0].lang : null;
}

// ---------- Kitap ----------
function titleFrom(fileName, text) {
  const name = (fileName || '').replace(/\.(txt|text|md)$/i, '').replace(/_+/g, ' ').replace(/\s+/g, ' ').trim();
  if (name) return name;
  return text.trim().split('\n', 1)[0].trim().slice(0, 80) || 'Adsız metin';
}

// bytes → parseEpub ile aynı biçim
export function parseTxt(bytes, { fileName = '' } = {}) {
  const text = decodeText(bytes);
  const items = resolveHeadings(toItems(text));
  if (!items.some((it) => it.text)) throw txtError('Dosyada okunabilir metin bulunamadı.');
  // Project Gutenberg dosyaları adı ve yazarı başta bildirir
  const head = text.slice(0, 3000);
  const isGutenberg = /project gutenberg/i.test(head);
  const field = (name) => (isGutenberg && new RegExp(`^${name}:[ \\t]*(\\S.*)$`, 'mi').exec(head)?.[1].trim()) || null;
  const title = field('Title') || titleFrom(fileName, text.replace(/^\uFEFF/, ''));

  const blocks = items.map((it) => {
    if (it.rule) return { type: 'hr' };
    const { text: en, marks } = readUnderscores(it.text);
    if (it.heading) return { type: 'p', en, heading: true };
    return withMarks({ type: 'p', en, ...(it.verse ? { verse: it.verse } : {}) }, marks);
  });
  const starts = items.flatMap((it, at) => (it.heading ? [{ title: blocks[at].en, at }] : []));
  return {
    title,
    author: field('Author'),
    lang: guessLanguage(text),
    summary: null,
    cover: null,
    chapters: buildChapters(blocks, starts.length ? starts : [{ title, at: 0 }]),
    images: new Map(),
  };
}
