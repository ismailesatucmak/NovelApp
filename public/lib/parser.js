// Re:Library bölüm sayfası ayrıştırıcı. Tarayıcının DOMParser'ı ile çalışır;
// testlerde linkedom'un DOMParser'ı verilir.

export const ALLOWED_HOSTS = ['re-library.com'];

// Telefondaki kitap dosyalarının adresi (bkz. books.js): kitap:<16 haneli parmak izi>/ ya da kitap:<parmak izi>/<sıra>/
const BOOK_URL = /^kitap:[0-9a-f]{16}\/(\d+\/)?$/;
export const isBookUrl = (url) => BOOK_URL.test(String(url || ''));
export const bookUrl = (id, chapter) => `kitap:${id}/${chapter ? `${chapter}/` : ''}`;
// Çizgi romanlar (bkz. comics.js) aynı biçimde ama ayrı adresle saklanır
const COMIC_URL = /^cizgi:[0-9a-f]{16}\/(\d+\/)?$/;
export const isComicUrl = (url) => COMIC_URL.test(String(url || ''));
export const comicUrl = (id, chapter) => `cizgi:${id}/${chapter ? `${chapter}/` : ''}`;
// Sayfa olarak eklenmiş PDF (bkz. pdf-import.js): çizgi roman gibi sayfa sayfa okunur ama kitaplıkta kitaptır
const PDF_URL = /^sayfa:[0-9a-f]{16}\/(\d+\/)?$/;
export const isPdfUrl = (url) => PDF_URL.test(String(url || ''));
export const pdfUrl = (id, chapter) => `sayfa:${id}/${chapter ? `${chapter}/` : ''}`;
// İzinli bir siteden okunan çizgi roman (bkz. comic-sources.js): kaynak:<site>/<eser>/<bölüm>/. Sayfaları telefona kaydedilmez
const SOURCE_URL = /^kaynak:[a-z0-9]+\/[a-z0-9-]+\/([a-z0-9-]+\/)?$/;
export const isSourceUrl = (url) => SOURCE_URL.test(String(url || ''));
// Metni olmayan, sayfa resimlerinden oluşan eser: çevrilmez, aranmaz, sayfa okuyucuda açılır
export const isPagedUrl = (url) => isComicUrl(url) || isPdfUrl(url) || isSourceUrl(url);
// Dosyadan eklenmiş eser: güncellenecek bir internet sayfası yoktur
export const isLocalUrl = (url) => isBookUrl(url) || isComicUrl(url) || isPdfUrl(url);

// URL'yi doğrular ve önbellek anahtarı olarak kullanılabilecek tek bir biçime getirir.
export function normalizeChapterUrl(input) {
  if (isLocalUrl(input) || isSourceUrl(input)) return String(input);
  let url;
  try {
    url = new URL(String(input || '').trim());
  } catch {
    throw new Error('Geçersiz bağlantı.');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('Sadece http/https bağlantıları desteklenir.');
  const host = url.hostname.toLowerCase();
  const allowed = ALLOWED_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
  if (!allowed) throw new Error(`Şimdilik sadece şu siteler destekleniyor: ${ALLOWED_HOSTS.join(', ')}`);
  url.protocol = 'https:';
  url.hash = '';
  url.search = '';
  if (!url.pathname.endsWith('/')) url.pathname += '/';
  return url.toString();
}

function cleanText(text) {
  return (text || '').replace(/ /g, ' ').replace(/[ \t]*\n[ \t]*/g, ' ').replace(/\s{2,}/g, ' ').trim();
}

function safeLink(doc, selector, baseUrl) {
  const href = doc.querySelector(selector)?.getAttribute('href');
  if (!href) return null;
  try {
    return normalizeChapterUrl(new URL(href, baseUrl).toString());
  } catch {
    return null;
  }
}

// Gezinme bağlantısı olmayan sayfalarda novel'ı adresten bulur: /translations/<novel>/<bölüm>/
function indexFromChapterUrl(url) {
  const parts = new URL(url).pathname.split('/').filter(Boolean);
  if (parts.length < 3 || parts[0] !== 'translations') return null;
  return normalizeChapterUrl(new URL(`/${parts[0]}/${parts[1]}/`, url).toString());
}

// İçindekiler bağlantısından okunabilir bir novel adı üretir (yedek yöntem)
export function novelFromIndexUrl(indexUrl) {
  if (!indexUrl) return null;
  const slug = new URL(indexUrl).pathname.split('/').filter(Boolean).pop() || '';
  const title = slug
    .split('-')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
  return { url: indexUrl, title: title || indexUrl };
}

// "&#8211;" gibi HTML varlıklarını çözer
function decodeEntities(text, parse) {
  return cleanText(parse(`<!doctype html><html><body>${text}</body></html>`).body.textContent);
}

// Novel adını sayfadaki breadcrumb (JSON-LD) verisinden alır; bulamazsa bağlantıdan üretir
function parseNovel(doc, indexUrl, parse) {
  if (!indexUrl) return null;
  for (const el of doc.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      const data = JSON.parse(el.textContent);
      const graph = Array.isArray(data['@graph']) ? data['@graph'] : [data];
      const crumbs = graph.find((n) => n?.['@type'] === 'BreadcrumbList')?.itemListElement || [];
      const match = crumbs.find((c) => {
        try { return normalizeChapterUrl(c?.item?.['@id']) === indexUrl; } catch { return false; }
      });
      if (match?.item?.name) return { url: indexUrl, title: decodeEntities(match.item.name, parse) };
    } catch { /* bozuk JSON-LD — sonrakine bak */ }
  }
  return novelFromIndexUrl(indexUrl);
}

const SKIP_SELECTOR = '.code-block, script, style, table, ins, .sharedaddy, .wpulike, .post-views';
const isNav = (el) => el.matches('.PageLink') || el.querySelector('.PageLink') !== null;
const isMoreMarker = (el) => el.matches('span[id^="more-"]') || el.querySelector('span[id^="more-"]') !== null;

function toBlock(el) {
  if (el.matches(SKIP_SELECTOR)) return null;
  if (el.matches('hr')) return { type: 'hr' };
  const text = cleanText(el.textContent);
  const img = el.matches('img') ? el : el.querySelector('img');
  if (img && text === '') {
    const src = img.getAttribute('src');
    return src && /^https?:\/\//.test(src) ? { type: 'img', src } : null;
  }
  if (!el.matches('p, blockquote, h2, h3, h4, div')) return null;
  // Sadece bir buton/bağlantıdan oluşan paragrafları atla
  const kids = Array.from(el.children);
  if (kids.length === 1 && kids[0].matches('a') && text === cleanText(kids[0].textContent)) return null;
  return text ? { type: 'p', en: text } : null;
}

const defaultParse = (html) => new DOMParser().parseFromString(html, 'text/html');

// Hikaye `span#more-*` içeren paragraftan (yoksa üstteki gezinme bloğundan) sonra başlar
// ve metinden sonraki ilk gezinme (.PageLink) bloğunda biter.
export function parseChapter(html, url, parse = defaultParse) {
  const doc = parse(html);
  const content = doc.querySelector('.entry-content');
  if (!content) throw new Error('Bölüm içeriği bulunamadı (.entry-content yok).');

  const rawTitle = doc.querySelector('h1.entry-title')?.textContent || (doc.querySelector('title')?.textContent || '').split('|')[0];
  const title = cleanText(rawTitle);

  let started = content.querySelector('span[id^="more-"]') === null;
  let blocks = [];
  for (const el of Array.from(content.children)) {
    if (!started) {
      started = isMoreMarker(el);
      continue;
    }
    // Gezinme bloğu: metinden önceyse atla, metinden sonraysa hikaye bitti demektir
    if (isNav(el)) {
      if (blocks.some((b) => b.type === 'p')) break;
      blocks = [];
      continue;
    }
    const block = toBlock(el);
    if (block) blocks.push(block);
  }

  // Baştaki ve sondaki ayırıcıları temizle
  const first = blocks.findIndex((b) => b.type !== 'hr');
  const last = blocks.findLastIndex((b) => b.type !== 'hr');
  blocks = first === -1 ? [] : blocks.slice(first, last + 1);

  if (!blocks.some((b) => b.type === 'p')) throw new Error('Bölüm metni bulunamadı; sayfa yapısı farklı olabilir.');

  const index = safeLink(doc, '.PageLink:not(.prevPageLink):not(.nextPageLink) a', url) || indexFromChapterUrl(url);
  return {
    url,
    title,
    prev: safeLink(doc, '.prevPageLink a', url),
    next: safeLink(doc, '.nextPageLink a', url),
    index,
    novel: parseNovel(doc, index, parse),
    blocks,
  };
}

// ---------- Novel içindekiler sayfası ----------
const NO_COVER = /no-image\.(png|jpe?g|webp)$/i;

function parseCover(doc) {
  const og = doc.querySelector('meta[property="og:image"]')?.getAttribute('content');
  const first = doc.querySelector('.entry-content table img, .entry-content img')?.getAttribute('src');
  const src = [og, first].find((u) => u && /^https?:\/\//.test(u) && !NO_COVER.test(u));
  return src || null;
}

function parseSummary(doc) {
  const box = Array.from(doc.querySelectorAll('.su-box')).find((b) =>
    /synopsis|summary/i.test(b.querySelector('.su-box-title')?.textContent || ''),
  );
  const paras = box ? Array.from(box.querySelectorAll('.su-box-content p')).map((p) => cleanText(p.textContent)) : [];
  const text = paras.filter(Boolean).join('\n') || cleanText(box?.querySelector('.su-box-content')?.textContent || '');
  return text || cleanText(doc.querySelector('meta[property="og:description"]')?.getAttribute('content') || '') || null;
}

// İçindekiler: `ul.rl-subpages` listeleri; her biri bir arc/cilt başlığının (.su-spoiler) altında olabilir.
// Not: Bazı sayfalarda liste .entry-content dışına taşabildiği için tüm belgede aranır.
export function parseNovelIndex(html, url, parse = defaultParse) {
  const doc = parse(html);
  const groups = [];
  const seen = new Set();
  for (const list of doc.querySelectorAll('ul.rl-subpages')) {
    const spoilerTitle = list.closest('.su-spoiler')?.querySelector('.su-spoiler-title')?.textContent;
    const chapters = [];
    for (const a of list.querySelectorAll('a[href]')) {
      let chapterUrl;
      try {
        chapterUrl = normalizeChapterUrl(new URL(a.getAttribute('href'), url).toString());
      } catch {
        continue;
      }
      if (seen.has(chapterUrl) || chapterUrl === url) continue;
      seen.add(chapterUrl);
      chapters.push({ url: chapterUrl, title: cleanText(a.textContent) || chapterUrl });
    }
    if (chapters.length) groups.push({ title: cleanText(spoilerTitle || '') || null, chapters });
  }
  const rawTitle = doc.querySelector('h1.entry-title')?.textContent || (doc.querySelector('title')?.textContent || '').split('|')[0];
  return {
    url,
    title: cleanText(rawTitle) || novelFromIndexUrl(url).title,
    cover: parseCover(doc),
    summary: parseSummary(doc),
    groups,
    chapterCount: seen.size,
  };
}
