// PDF sayfasındaki yazı parçalarını satırlara çevirir; üst/alt bilgi ve sayfa numaralarını ayıklar.
// PDF'te paragraf ya da satır yoktur: sadece "şu yazı şu noktada" bilgisi vardır. Okuma sırası dosyadaki sıradır
// (iki sütunlu sayfada konuma göre sıralamak sütunları birbirine karıştırırdı); konum satır ve paragraf bulmak içindir.
//   Yazı parçası: { str, x, y, w, size } — y aşağı doğru artar, yazının taban çizgisidir
//   Satır: { text, x0, x1, y, size }

const BAND = 0.16; // sayfanın üstündeki ve altındaki bu pay üst/alt bilgi olabilir
const NEAR_PAGES = 8; // üst bilgi bölümden bölüme değişir: tekrarı yakındaki sayfalarda aranır
const MIN_REPEATS = 2;
const COMBINING = { '¨': '\u0308', '´': '\u0301', '˜': '\u0303', '¸': '\u0327', '˘': '\u0306', '˙': '\u0307', 'ˇ': '\u030c' };

const multiply = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];

// pdf.js'in yazı parçaları → { w, h, items }. Sayfada yazının çoğu hangi yöndeyse o yön "düz" sayılır; ötekiler
// (kenardaki dik damgalar, filigranlar) atılır. viewport: { width, height, transform }
export function readPageItems(textItems, { width, height, transform }) {
  const placed = textItems.filter((it) => it.str).map((it) => {
    const m = multiply(transform, it.transform);
    const angle = Math.atan2(m[1], m[0]) / (Math.PI / 2);
    return { str: it.str, w: it.width, size: Math.hypot(m[2], m[3]), x: m[4], y: m[5], turn: Math.abs(angle - Math.round(angle)) < 0.1 ? (Math.round(angle) + 4) % 4 : null };
  });
  const share = [0, 1, 2, 3].map((t) => placed.reduce((sum, it) => sum + (it.turn === t ? it.str.length : 0), 0));
  const main = share.indexOf(Math.max(...share));
  const upright = {
    0: ({ x, y }) => ({ x, y }),
    1: ({ x, y }) => ({ x: y, y: width - x }),
    2: ({ x, y }) => ({ x: width - x, y: height - y }),
    3: ({ x, y }) => ({ x: height - y, y: x }),
  }[main];
  const items = placed.filter((it) => it.turn === main).map(({ str, w, size, ...at }) => ({ str, w, size, ...upright(at) }));
  return main % 2 ? { w: height, h: width, items } : { w: width, h: height, items };
}

// eslint-disable-next-line no-control-regex
const clean = (s) => s.replace(/[\u0000-\u001f\u007f-\u009f\u200b\ufeff]/g, '').replace(/[\u00a0\u2000-\u200a\u202f]/g, ' ');

// Eski LaTeX dosyalarında aksan ayrı harftir: "na¨ıve" → "naïve", "¸s" → "ş"
function joinAccents(text) {
  const compose = (letter, accent, all) => {
    const joined = ((letter === 'ı' ? 'i' : letter) + COMBINING[accent]).normalize('NFC');
    return joined.length === 1 ? joined : all;
  };
  return text
    .replace(/([cCsS]) ?(¸)/g, (all, letter, accent) => compose(letter, accent, all))
    .replace(/([¨´˜¸˘˙ˇ]) ?([\p{L}])/gu, (all, accent, letter) => compose(letter, accent, all));
}

export function pageLines(items) {
  const lines = [];
  let line = null;
  let hasSpace = false;
  for (const it of items) {
    const str = clean(it.str);
    if (!str.trim()) {
      if (str) hasSpace = true;
      continue;
    }
    const size = line ? Math.max(line.size, it.size) : it.size;
    const gap = line ? it.x - line.x1 : 0;
    // Süslü baş harf yanındaki satırdan çok büyüktür; ona yapışmasın (bkz. joinDropCaps)
    const reach = line && size > Math.min(line.size, it.size) * 1.8 ? 1 : size * 0.55;
    const isSameLine = line && Math.abs(it.y - line.y) < reach && gap > -size && gap < size * 3;
    if (isSameLine) {
      const needsSpace = (hasSpace || gap > size * 0.15) && !/\s$/.test(line.text) && !/^\s/.test(str);
      line.text += (needsSpace ? ' ' : '') + str;
      line.x1 = Math.max(line.x1, it.x + it.w);
      line.sizes.push([it.size, str.length]);
      if (it.size > line.size * 1.3) Object.assign(line, { y: it.y, size: it.size }); // satır üst simgeyle başlamış
    } else {
      line = { text: str, x0: it.x, x1: it.x + it.w, y: it.y, size: it.size, sizes: [[it.size, str.length]] };
      lines.push(line);
    }
    hasSpace = false;
  }
  return joinDropCaps(lines.map(({ sizes, text, ...l }) => ({ ...l, text: joinAccents(text.replace(/\s+/g, ' ').trim()), size: weightedMedian(sizes) })));
}

export function weightedMedian(pairs) {
  const sorted = [...pairs].sort((a, b) => a[0] - b[0]);
  const half = sorted.reduce((sum, [, n]) => sum + n, 0) / 2;
  let seen = 0;
  for (const [value, n] of sorted) {
    seen += n;
    if (seen >= half) return value;
  }
  return 0;
}

// Bölüm başındaki süslü büyük harf ayrı satır sayılır: "I" + "n my younger" → "In my younger"
function joinDropCaps(lines) {
  const out = [];
  let cap = null;
  for (const line of lines) {
    const isBeside = cap && line.x0 > cap.x0 && line.size * 1.8 < cap.size && line.y > cap.y - cap.size * 1.3 && line.y <= cap.y + line.size * 0.5;
    if (isBeside) {
      // Harfin yanındaki satırlar içeriden başlar; bu bir paragraf girintisi değildir
      if (out.at(-1) === cap) out[out.length - 1] = { ...line, x0: cap.x0, text: cap.text + line.text };
      else out.push({ ...line, x0: cap.x0 });
      continue;
    }
    cap = /^["“'‘«]?\p{Lu}$/u.test(line.text) ? line : null;
    out.push(line);
  }
  return out;
}

// ---------- Üst bilgi, alt bilgi ve sayfa numarası ----------
const isPageNumber = (text) => /^[\s\-–—|.[\]()]*(\d(?: ?\d){0,3}|[ivxlc]{1,7})[\s\-–—|.[\]()]*$/i.test(text);
const furnitureKey = (text) => text.toLocaleLowerCase('tr').replace(/\d+/g, '#').replace(/[^\p{L}#]+/gu, '');

// Sayfanın en üstteki ve en alttaki ikişer satırı (yan yana duranlar aynı satırdır)
function bandLines(page) {
  const rows = [...new Set(page.lines.map((l) => Math.round(l.y)))].sort((a, b) => a - b);
  const top = rows.filter((y) => y < page.h * BAND).slice(0, 2);
  const bottom = rows.filter((y) => y > page.h * (1 - BAND)).slice(-2);
  return page.lines.flatMap((line) => {
    const y = Math.round(line.y);
    if (top.includes(y)) return [{ line, isOuter: y === top[0] }];
    if (bottom.includes(y)) return [{ line, isOuter: y === bottom.at(-1) }];
    return [];
  });
}

// pages: [{ w, h, lines }] → üst/alt bilgisi atılmış aynı sayfalar
export function dropFurniture(pages, bodySize) {
  const bands = pages.map(bandLines);
  const seen = new Map(); // anahtar → [{ sayfa, y }]
  bands.forEach((band, page) => band.forEach(({ line }) => {
    const key = furnitureKey(line.text);
    if (key) seen.set(key, [...(seen.get(key) || []), { page, y: line.y }]);
  }));
  const isRepeated = (line, page, isOuter) => {
    const others = (seen.get(furnitureKey(line.text)) || [])
      .filter((o) => o.page !== page && Math.abs(o.page - page) <= NEAR_PAGES && Math.abs(o.y - line.y) < bodySize * (isOuter ? 3 : 1)); // taranmış sayfalar biraz kaymış olur
    return new Set(others.map((o) => o.page)).size >= MIN_REPEATS;
  };
  return pages.map((page, i) => {
    const dropped = new Set(bands[i]
      .filter(({ line, isOuter }) => (isPageNumber(line.text) ? isOuter && line.size <= bodySize * 1.25 : isRepeated(line, i, isOuter)))
      .map(({ line }) => line));
    return { ...page, lines: page.lines.filter((l) => !dropped.has(l)) };
  });
}
