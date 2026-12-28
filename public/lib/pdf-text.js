// PDF sayfalarındaki yazıdan kitap çıkarır: paragrafları birleştirir, bölümleri bulur. Çıktı parseEpub ile aynı biçimdedir.
// Burada pdf.js yoktur (bkz. pdf.js dosyası): girdi, sayfa başına yazı parçalarıdır; testlerde elle verilir.
import { dropFurniture, pageLines, weightedMedian } from './pdf-lines.js';
import { guessLanguage, headingOf, resolveHeadings, splitParagraph } from './txt.js';
import { buildChapters } from './epub.js';

const HEADING_SCALE = 1.15; // gövde yazısından bu kadar büyük kısa satırlar başlıktır
const MAX_HEADING = 120;
const MIN_LETTERS = 500; // bundan az yazısı olan dosya taranmış sayılır
const MIN_PAGE_LETTERS = 100;
const MIN_TEXT_PAGES = 0.25;
const MAX_JUNK = 0.1;
const MIN_CLUSTER = 4;
const CLUSTER_GAP = 1.4; // satır aralığının bu katından büyük boşluk paragrafları ayırır
const letters = (s) => (s.match(/\p{L}/gu) || []).length;

// ---------- Yazı katmanı işe yarar mı? ----------
// Taranmış dosyada yazı yoktur; bazı dosyalarda da harflerin karşılığı kayıptır (anlamsız işaretler çıkar)
export function hasUsableText(pages) {
  const texts = pages.map((p) => p.items.map((it) => it.str).join(''));
  const all = texts.join('');
  const junk = (all.match(/[\ufffd\ue000-\uf8ff]/g) || []).length;
  const count = letters(all);
  if (count < Math.min(MIN_LETTERS, pages.length * MIN_PAGE_LETTERS) || junk > count * MAX_JUNK) return false;
  const inked = texts.filter((t) => t.trim()).length;
  return texts.filter((t) => letters(t) >= MIN_PAGE_LETTERS).length >= Math.max(1, Math.max(inked, pages.length * 0.5) * MIN_TEXT_PAGES);
}

// Eski Türkçe yazı tiplerinde ğ, ş, ı harfleri başka harf olarak kayıtlıdır ("baþka" → "başka")
const OLD_TURKISH = { ð: 'ğ', þ: 'ş', ý: 'ı', Ð: 'Ğ', Þ: 'Ş', Ý: 'İ' };
const repairTurkish = (s) => s.replace(/[ðþýÐÞÝ]/g, (c) => OLD_TURKISH[c]);
function needsTurkishRepair(text) {
  if (/[ğşĞŞ]/.test(text) || !/þ/.test(text) || !/[ýð]/.test(text)) return false;
  return guessLanguage(repairTurkish(text)) === 'tr';
}

// ---------- Paragraflar ----------
const mostCommon = (values) => {
  const counts = new Map();
  for (const v of values) counts.set(Math.round(v / 2), [...(counts.get(Math.round(v / 2)) || []), v]);
  const best = [...counts.values()].sort((a, b) => b.length - a.length || a[0] - b[0])[0];
  return best ? Math.min(...best) : 0;
};
const isNear = (a, b, share = 0.12) => Math.abs(a - b) <= Math.max(a, b) * share;

// Yukarıdan aşağıya kesintisiz inen satırlar bir sütundur
function columnsOf(lines) {
  const columns = [];
  for (const line of lines) {
    const prev = columns.at(-1)?.at(-1);
    if (prev && line.y > prev.y - prev.size * 0.3 && line.x0 < prev.x1 + prev.size && line.x1 > prev.x0 - prev.size) columns.at(-1).push(line);
    else columns.push([line]);
  }
  return columns;
}

// Her satıra sütununun sol ve sağ kenarını ve satır aralığını ekler
function withEdges(pages) {
  const measure = (list) => ({ left: mostCommon(list.map((l) => l.x0)), right: Math.max(...list.map((l) => l.x1)) });
  // Sayfada az satır varsa kenarlar komşu (aynı yandaki) sayfalardan alınır
  const nearby = (i, line) => [i - 2, i, i + 2].flatMap((n) => pages[n]?.lines || [])
    .filter((l) => isNear(l.size, line.size) && l.x0 < line.x1 && l.x1 > line.x0);
  return pages.map((page, i) => columnsOf(page.lines).map((column) => {
    const gaps = column.slice(1).map((l, n) => l.y - column[n].y).filter((g) => g > 1);
    const lineGap = weightedMedian(gaps.map((g) => [g, 1])) || Infinity;
    // Boşlukla ayrılmış bir küme (özet, alıntı) sütundan dar olabilir: yeterince uzunsa kendi kenarları geçerlidir
    const clusters = column.reduce((all, line, n) => {
      if (n > 0 && line.y - column[n - 1].y <= lineGap * CLUSTER_GAP) all.at(-1).push(line);
      else all.push([line]);
      return all;
    }, []);
    return clusters.flatMap((cluster) => cluster.map((line) => {
      const isSame = (l) => isNear(l.size, line.size);
      const same = [cluster.filter(isSame), column.filter(isSame)].find((list) => list.length >= MIN_CLUSTER);
      return { ...line, page: i, lineGap, ...measure(same || nearby(i, line)) };
    }));
  }));
}

const LIST_ITEM = /^([•▪●‣◦]|\[\d+\]\s|\d{1,2}[.)]\s)/;
const isIndented = (line) => line.x0 > line.left + line.size * 0.7;
const endsSentence = (text) => /[.!?…:]["”’»')\]]*$/.test(text);
const isHyphenated = (a, b) => /\p{L}[-\u00ad]$/u.test(a) && /^\p{Ll}/u.test(b);

// first: açık paragrafın ilk satırı
function startsParagraph(prev, line, following, body, first = prev) {
  const isSameColumn = prev.page === line.page && line.y > prev.y - prev.size * 0.3 && line.x0 < prev.x1 + prev.size;
  const gap = line.y - prev.y;
  if (!isNear(prev.size, line.size, 0.2)) return true;
  if (prev.size >= body * HEADING_SCALE && line.size >= body * HEADING_SCALE) return !isSameColumn || gap > line.size * 2;
  if (isSameColumn && gap > prev.lineGap * CLUSTER_GAP && gap > line.size * CLUSTER_GAP) return true;
  if (isHyphenated(prev.text, line.text)) return false;
  if (LIST_ITEM.test(line.text) || (/^[-–—]\s?["“]?\p{Lu}/u.test(line.text) && endsSentence(prev.text))) return true;
  // Madde işaretinin altındaki satırlar içeriden başlar
  if (isIndented(line) && !LIST_ITEM.test(first.text)) {
    const isFirstLine = following && following.page === line.page && following.y > line.y && following.x0 < line.x0 - line.size * 0.5;
    if (isFirstLine || !isSameColumn || prev.x0 < line.x0 - line.size * 0.5) return true;
  }
  // Sonraki satırın ilk kelimesi bu satıra sığardı: satır bilerek bitirilmiş (paragraf sonu, şiir, liste)
  const word = line.text.split(' ', 1)[0].length * ((line.x1 - line.x0) / line.text.length);
  return prev.x1 + word + prev.size * 0.8 < prev.right;
}

// "want-" + "ed" → "wanted"; "well-" + "known" ise kitabın başka yerinde "well-known" geçiyorsa öyle kalır
function lineJoiner(texts) {
  const words = new Set(texts.flatMap((t) => t.toLowerCase().match(/[\p{L}-]+/gu) || []));
  return (a, b) => {
    if (/[\u3000-\u30ff\u3400-\u9fff\uff00-\uffef]$/.test(a) && /^[\u3000-\u30ff\u3400-\u9fff\uff00-\uffef]/.test(b)) return a + b;
    if (!isHyphenated(a, b)) return /\p{L}-$/u.test(a) || /[—–]$/.test(a) ? a + b : `${a} ${b}`;
    const head = /[\p{L}-]+$/u.exec(a.slice(0, -1))?.[0].toLowerCase() || '';
    const tail = /^\p{L}+/u.exec(b)[0].toLowerCase();
    const isCompound = words.has(`${head}-${tail}`) || (head.length > 3 && tail.length > 3 && words.has(head) && words.has(tail));
    const keep = a.endsWith('-') && isCompound && !words.has(head + tail);
    return (keep ? a : a.slice(0, -1)) + b;
  };
}

// Sayfanın altındaki küçük yazılar dipnottur: sayfadan sayfaya süren paragrafı bölmesin diye onun ardına konur
function splitNotes(columns, body) {
  const last = columns.at(-1) || [];
  let at = last.length;
  while (at > 0 && last[at - 1].size <= body * 0.92) at--;
  if (at === 0 || at === last.length) return { flow: columns.flat(), notes: [] };
  return { flow: [...columns.slice(0, -1).flat(), ...last.slice(0, at)], notes: last.slice(at) };
}

// → [{ text, page, y, size, isAlone } | { image, page }]
function toParagraphs(pages, body) {
  const out = [];
  let open = null;
  let waiting = [];
  const join = lineJoiner(pages.flatMap((p) => p.lines.map((l) => l.text)));
  const finish = (group) => ({
    text: group.map((l) => l.text).reduce(join).replace(/\u00ad/g, ''),
    page: group[0].page, y: group[0].y, size: weightedMedian(group.map((l) => [l.size, l.text.length])), lineCount: group.length,
  });
  const close = () => {
    if (open) out.push(finish(open));
    out.push(...waiting);
    open = null;
    waiting = [];
  };
  const group = (lines) => lines.reduce((groups, line, i) => {
    if (i === 0 || startsParagraph(lines[i - 1], line, lines[i + 1], body, groups.at(-1)[0])) groups.push([line]);
    else groups.at(-1).push(line);
    return groups;
  }, []);
  withEdges(pages).forEach((columns, i) => {
    const { flow, notes } = splitNotes(columns, body);
    flow.forEach((line, n) => {
      if (open && startsParagraph(open.at(-1), line, flow[n + 1], body, open[0])) close();
      if (open) open.push(line);
      else open = [line];
    });
    waiting.push(...group(notes).map(finish));
    if (pages[i].image) waiting.push({ image: pages[i].image, page: i });
    if (!open) close();
  });
  close();
  return out;
}

// ---------- Bölümler ----------
const plain = (s) => s.toLocaleLowerCase('tr').replace(/[^\p{L}\p{N}]+/gu, '');

// Dosyanın kendi içindekiler listesi: [{ title, page, y }] → [{ title, at }]
function outlineStarts(outline, items) {
  return outline.flatMap(({ title, page, y }) => {
    const onPage = items.flatMap((it, at) => (it.page === page && it.text ? [at] : []));
    const isTitleOf = (it) => {
      const [text, name] = [plain(it.text), plain(title)];
      return text.startsWith(name) || (text.length > 3 && name.endsWith(text)) || ((it.isLarge || it.heading) && text.endsWith(name));
    };
    const named = onPage.find((at) => isTitleOf(items[at]));
    const below = onPage.find((at) => items[at].y >= (y ?? 0) - 2);
    const at = named ?? below ?? items.findIndex((it) => it.page >= page);
    if (at < 0) return [];
    // Sayfadaki başlık daha doluysa ("1. BÖLÜM Yağmurdan Sonra") o kullanılır
    const heading = at === named && (items[at].isLarge || items[at].heading) && plain(items[at].text).endsWith(plain(title));
    return [{ title: heading ? items[at].text : title, at }];
  });
}

function markHeadings(items, body) {
  return items.map((it) => {
    if (!it.text) return it;
    const isLarge = it.size >= body * HEADING_SCALE && it.text.length <= MAX_HEADING && letters(it.text) > 0;
    const named = it.lineCount <= 2 ? headingOf(it.text) : null;
    return { ...it, isLarge, heading: named };
  });
}

// "CHAPTER ONE" satırının altındaki büyük yazı bölümün adıdır
function joinHeadingNames(items) {
  return items.reduce((out, it) => {
    const prev = out.at(-1);
    if (prev?.heading?.bare && !prev.hasName && it.isLarge && !it.heading && it.page === prev.page) {
      out[out.length - 1] = { ...prev, text: `${prev.text.replace(/[:\-–—]$/, '')} ${it.text}`, hasName: true };
    } else out.push(it);
    return out;
  }, []);
}

function chapterStarts(items, outline) {
  const fromOutline = outlineStarts(outline, items);
  const named = items.flatMap((it, at) => (it.heading ? [{ title: it.text, at }] : []));
  if (new Set(fromOutline.map((s) => s.at)).size >= Math.min(3, Math.max(2, named.length))) return fromOutline;
  if (named.length >= 2) return named;
  // Başlık kelimesi yoksa en az üç kez geçen en büyük yazı boyu bölüm adıdır
  const large = items.flatMap((it, at) => (it.isLarge ? [{ title: it.text, at, size: it.size }] : []));
  for (const size of [...new Set(large.map((l) => l.size))].sort((a, b) => b - a)) {
    const same = large.filter((l) => isNear(l.size, size, 0.04));
    if (same.length >= 3) return same.map(({ title, at }) => ({ title, at }));
  }
  return named;
}

// pages: [{ w, h, items, image? }] (image: yazısız sayfanın resim yolu); outline: [{ title, page, y }]
// → { lang, chapters: [{ title, blocks }] }
export function buildPdfBook(pages, { title, outline = [], lang = null } = {}) {
  const raw = pages.map((p) => p.items.map((it) => it.str).join(' ')).join('\n');
  const fix = needsTurkishRepair(raw) ? repairTurkish : (s) => s;
  const lined = pages.map(({ items, ...p }) => ({ ...p, lines: pageLines(items.map((it) => ({ ...it, str: fix(it.str) }))) }));
  const body = weightedMedian(lined.flatMap((p) => p.lines.map((l) => [l.size, l.text.length])));
  const paragraphs = toParagraphs(dropFurniture(lined, body), body);
  const items = resolveHeadings(joinHeadingNames(markHeadings(paragraphs, body)));
  const starts = chapterStarts(items, outline.map((o) => ({ ...o, title: fix(o.title) })));
  // Uzun paragraflar bölünür: başlangıç sıraları yeni listeye taşınır
  const blocks = [];
  const newAt = items.map((it) => {
    const at = blocks.length;
    if (it.image) blocks.push({ type: 'img', src: it.image });
    else for (const en of splitParagraph(it.text)) blocks.push({ type: 'p', en, ...(it.heading || it.isLarge ? { heading: true } : {}) });
    return at;
  });
  const moved = starts.map((s) => ({ title: s.title, at: newAt[s.at] }));
  return {
    lang: guessLanguage(blocks.map((b) => b.en || '').join('\n')) || lang,
    chapters: buildChapters(blocks, moved.length ? moved : [{ title, at: 0 }]),
  };
}
