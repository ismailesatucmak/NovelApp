// Kitaptaki italik, kalın ve şiir satırları.
// Paragraf bloğunda isteğe bağlı iki alan:
//   marks: [[başlangıç, bitiş, 'i' | 'b'], …]  → "en" metnindeki konumlar
//   verse: 1 (şiir satırı) | 2 (kıtanın son satırı)
// Metnin kendisi (en) düz kalır: çeviri, sözlük ve notlar bu alanlardan etkilenmez.

const KINDS = ['i', 'b'];
const MIN_PHRASE_CHARS = 4;
const TITLE_ABBREVIATION = /(^|[^\p{L}])(Mr|Mrs|Ms|Dr|St|Prof|Jr|Sr|vs|No)\.$/u;
const isWordChar = (ch) => Boolean(ch) && /[\p{L}\p{N}]/u.test(ch);

// Aralığın başındaki ve sonundaki boşlukları atar; boş kalırsa null
function trimMark(text, [start, end, kind]) {
  let s = start;
  let e = end;
  while (s < e && /\s/.test(text[s])) s++;
  while (e > s && /\s/.test(text[e - 1])) e--;
  return s < e ? [s, e, kind] : null;
}

// Aynı türden, arasında sadece boşluk olan komşu aralıkları birleştirir
function mergeMarks(text, marks) {
  const out = [];
  for (const kind of KINDS) {
    let open = null;
    for (const m of marks.filter((x) => x[2] === kind)) {
      if (open && !text.slice(open[1], m[0]).trim()) open = [open[0], m[1], kind];
      else {
        if (open) out.push(open);
        open = m;
      }
    }
    if (open) out.push(open);
  }
  return out;
}

// [{ text, i, b }] → { text, marks }: art arda boşluklar teke iner, baş ve son boşluk atılır
export function joinRuns(runs) {
  let text = '';
  const marks = [];
  for (const run of runs) {
    const piece = run.text.replace(/\s+/g, ' ');
    const start = text.length;
    text += piece.startsWith(' ') && (!text || text.endsWith(' ')) ? piece.slice(1) : piece;
    for (const kind of KINDS) if (run[kind] && text.length > start) marks.push([start, text.length, kind]);
  }
  text = text.trimEnd();
  const fitted = marks.map(([s, e, k]) => trimMark(text, [s, Math.min(e, text.length), k])).filter(Boolean);
  return { text, marks: mergeMarks(text, fitted) };
}

export const withMarks = (block, marks) => (marks.length ? { ...block, marks } : block);

// Düz metindeki _italik_ yazımı (Project Gutenberg). dosya_adi ve tek kalan alt çizgi olduğu gibi kalır.
export function readUnderscores(text) {
  const runs = [];
  let last = 0;
  for (const m of text.matchAll(/(?<![\p{L}\p{N}_])_(?![\s_])([^_]*[^\s_])_(?![\p{L}\p{N}_])/gu)) {
    runs.push({ text: text.slice(last, m.index) }, { text: m[1], i: true });
    last = m.index + m[0].length;
  }
  return last ? joinRuns([...runs, { text: text.slice(last) }]) : { text, marks: [] };
}

// Kıta boyunca süren italik: "_ilk satır" … "son satır_" → her satır kendi alt çizgileriyle kapatılır
export function balanceUnderscores(lines) {
  const count = (line) => line.split('_').length - 1;
  if (lines.reduce((sum, line) => sum + count(line), 0) % 2) return lines;
  let open = false;
  return lines.map((line) => {
    const start = open ? '_' : '';
    if (count(line) % 2) open = !open;
    return `${start}${line}${open ? '_' : ''}`;
  });
}

// Dışarıdan gelen (dosyadaki) biçim bilgisi: bozuk olanlar atılır
export function readMarks(marks, length) {
  if (!Array.isArray(marks)) return [];
  return marks.filter((m) => Array.isArray(m) && m.length === 3 && Number.isInteger(m[0]) && Number.isInteger(m[1])
    && m[0] >= 0 && m[0] < m[1] && m[1] <= length && KINDS.includes(m[2])).map(([s, e, k]) => [s, e, k]);
}

function sentences(text) {
  const out = [];
  let start = 0;
  for (const m of text.matchAll(/[.!?…。！？]+["”’»」』)\]]*(?=\s|$)|[。！？]+["”’」』)]*/gu)) {
    const end = m.index + m[0].length;
    if (end <= start || TITLE_ABBREVIATION.test(text.slice(start, end))) continue;
    out.push([start, end]);
    start = end;
  }
  if (text.slice(start).trim()) out.push([start, text.length]);
  return out;
}

const lettersIn = (text, from, to) => /[\p{L}\p{N}]/u.test(text.slice(from, to));
// Aralık [from, to) içindeki bütün harfleri kapsıyor mu
const covers = ([s, e], text, from, to) => !lettersIn(text, from, Math.max(from, Math.min(s, to))) && !lettersIn(text, Math.min(to, Math.max(e, from)), to);

function wholeWordMatches(text, phrase) {
  const found = [];
  for (let i = text.indexOf(phrase); i !== -1; i = text.indexOf(phrase, i + phrase.length)) {
    if (!isWordChar(text[i - 1]) && !isWordChar(text[i + phrase.length])) found.push(i);
  }
  return found;
}

// Çeviride aynen kalan ifade (gemi, kitap, kişi adı). "can", "on" gibi kısa sözler Türkçede de geçtiği için sayılmaz.
function samePhrase(source, shown, [start, end, kind]) {
  const phrase = source.slice(start, end).replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
  if (phrase.length < MIN_PHRASE_CHARS || !(/\s/.test(phrase) || /^\p{Lu}/u.test(phrase))) return null;
  const from = wholeWordMatches(source, phrase);
  const to = wholeWordMatches(shown, phrase);
  const nth = from.findIndex((i) => i >= start && i < end);
  return nth !== -1 && from.length === to.length ? [to[nth], to[nth] + phrase.length, kind] : null;
}

// Tam cümleler italikse ve iki metinde cümle sayısı aynıysa aynı sıradaki cümleler
function sameSentences(source, shown, mark, from, to) {
  if (from.length < 2 || from.length !== to.length) return null;
  const inside = from.flatMap(([s, e], i) => (mark[0] < e && mark[1] > s && lettersIn(source, Math.max(s, mark[0]), Math.min(e, mark[1])) ? [i] : []));
  if (!inside.length || !inside.every((i) => covers(mark, source, ...from[i]))) return null;
  return [to[inside[0]][0], to[inside.at(-1)][1], mark[2]];
}

// Ekranda gösterilen metnin (özgün ya da çeviri) biçim aralıkları.
// Çeviride hangi sözcüğün vurgulu olduğu bilinemez: emin olunmayan vurgu gösterilmez (özgün metinde görünür).
export function marksFor(block, shown) {
  const { en, marks } = block;
  if (!marks?.length || !shown) return [];
  if (shown === en) return marks;
  const from = sentences(en);
  const to = sentences(shown);
  const mapped = marks.map((mark) => {
    if (covers(mark, en, 0, en.length)) return [0, shown.length, mark[2]];
    return sameSentences(en, shown, mark, from, to) || samePhrase(en, shown, mark);
  });
  return mapped.filter(Boolean).map((m) => trimMark(shown, m)).filter(Boolean);
}

// Metni biçim sınırlarından böler: [{ text, i, b }] (dosyaya yazarken)
export function splitByMarks(text, marks = []) {
  const cuts = [...new Set([0, text.length, ...marks.flatMap(([s, e]) => [s, e])])].sort((a, b) => a - b);
  return cuts.slice(1).map((end, n) => {
    const start = cuts[n];
    const has = (kind) => marks.some(([s, e, k]) => k === kind && s <= start && e >= end);
    return { text: text.slice(start, end), i: has('i'), b: has('b') };
  });
}

// Şiir satırlarından sonra düz metin geliyorsa kıta orada biter
export const closeStanzas = (blocks) =>
  blocks.map((b, n) => (b.verse === 1 && !blocks[n + 1]?.verse ? { ...b, verse: 2 } : b));
