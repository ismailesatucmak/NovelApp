// Türkçe Vikikaynak: arama ve bir eseri kitaba çevirme (MediaWiki API).
// Uzun eserler alt sayfalara bölünmüştür ("Nutuk/1. bölüm/…"). Siteyi yormamak için sayfalar tek tek değil,
// bir istekte topluca alınır; istekler art arda gönderilir.
import { fetchJson } from './http.js';
import { buildChapters, pageToBlocks } from './epub.js';
import { PREVIEW_CHAPTERS, pickPreview } from './preview.js';

const SITE = 'https://tr.wikisource.org';
const LANG = 'tr';
const SEARCH_LIMIT = 100; // çoğu alt sayfadır; esere toplanınca liste kısalır
const MAX_PAGES = 2000;
const PREVIEW_PAGES = 6; // ön gösterim için en çok bu kadar alt sayfa istenir
const BATCH_PAGES = 20;
const BATCH_SOURCE_BYTES = 250000;
const BATCH_URL_CHARS = 5000;
const INDEX_MAX_CHARS = 300; // alt sayfası olan ve bundan kısa metin taşıyan sayfa sadece içindekiler listesidir
// Sitenin kendi süsleri: gezinme, uyarı ve telif kutuları, sayfa numaraları, düzenleme bağlantıları
const EXTRAS = 'style, .ws-noexport, .noprint, .noexport, [class*="mbox"], .metadata, .licenseContainer, .licensetpl, .mw-editsection, .mw-cite-backlink, .pagenum, .toc';

const userError = (message) => Object.assign(new Error(message), { isUserError: true });
const rootOf = (title) => title.split('/')[0];
const lastPart = (title) => title.slice(title.lastIndexOf('/') + 1);
const naturally = (a, b) => a.localeCompare(b, LANG, { numeric: true });
const defaultParse = (html) => new DOMParser().parseFromString(html, 'text/html');
// Gizli heceleme işaretleri atılır: sözlük eşleşmesini ve aramayı bozar
const withoutSoftHyphens = (text) => text.replace(/\u00ad|&shy;|&#173;/g, '');

async function api(request, params) {
  const query = new URLSearchParams({ format: 'json', formatversion: '2', ...params });
  const data = await request(`${SITE}/w/api.php?${query}`);
  if (data?.error) throw userError(data.error.code === 'missingtitle' ? 'Bu eser Vikikaynak’ta bulunamadı.' : 'Vikikaynak isteği yerine getiremedi; biraz sonra yeniden dene.');
  return data;
}

// Alt sayfada bulunan sonuç, ait olduğu esere bağlanır; her eser bir kez görünür
export async function search(query, next = null, { request = fetchJson } = {}) {
  const data = await api(request, {
    action: 'query', list: 'search', srsearch: query, srnamespace: '0', srlimit: String(SEARCH_LIMIT), srprop: 'wordcount', ...(next ? { sroffset: String(next) } : {}),
  });
  const titles = [...new Set((data.query?.search || []).map((r) => rootOf(r.title)))];
  return {
    items: titles.map((title) => ({ key: `vikikaynak:${LANG}:${title}`, title, author: null, lang: null, size: null })),
    next: data.continue?.sroffset ?? null,
  };
}

async function listSubpages(request, root) {
  const pages = [];
  let more = {};
  do {
    const data = await api(request, {
      action: 'query', generator: 'allpages', gapprefix: `${root}/`, gapnamespace: '0', gaplimit: '500', gapfilterredir: 'nonredirects', prop: 'info', ...more,
    });
    pages.push(...(data.query?.pages || []).map((p) => ({ title: p.title, length: p.length || 0 })));
    more = data.continue;
  } while (more && pages.length <= MAX_PAGES);
  if (pages.length > MAX_PAGES) throw userError('Bu eser telefona indirmek için çok büyük.');
  return pages;
}

export function batches(pages) {
  const out = [];
  let size = 0;
  let chars = 0;
  for (const page of pages) {
    const url = encodeURIComponent(page.title).length + 60;
    const full = !out.length || out.at(-1).length >= BATCH_PAGES || size + page.length > BATCH_SOURCE_BYTES || chars + url > BATCH_URL_CHARS;
    if (full) {
      out.push([]);
      size = 0;
      chars = 0;
    }
    out.at(-1).push(page.title);
    size += page.length;
    chars += url;
  }
  return out;
}

const parseParams = { action: 'parse', prop: 'text', disableeditsection: '1', disablelimitreport: '1' };

async function fetchPage(request, parse, title) {
  const data = await api(request, { ...parseParams, page: title, redirects: '1' });
  return { title: data.parse.title, body: parse(withoutSoftHyphens(data.parse.text)).querySelector('.mw-parser-output') };
}

// Birden çok sayfa tek istekte → Map(ad → gövde)
async function fetchPages(request, parse, root, titles) {
  if (titles.length === 1) return new Map([[titles[0], (await fetchPage(request, parse, titles[0])).body]]);
  const text = titles.map((t, i) => `<div class="nc-sayfa" id="nc-${i}">\n{{:${t}}}\n</div>`).join('\n');
  const data = await api(request, { ...parseParams, title: root, contentmodel: 'wikitext', text });
  const doc = parse(withoutSoftHyphens(data.parse.text));
  const out = new Map();
  // Sondan başa: kapatılmamış bir etiket yüzünden sonraki sayfa öncekinin içine düşmüşse ayrılır
  for (let i = titles.length - 1; i >= 0; i--) {
    const body = doc.querySelector(`#nc-${i}`);
    body?.remove();
    // Sınır aşılınca site metin yerine sayfanın bağlantısını koyar: o sayfa tek başına istenir
    const isLinkOnly = !body || body.textContent.trim().replace(/^:/, '') === titles[i];
    out.set(titles[i], isLinkOnly ? (await fetchPage(request, parse, titles[i])).body : body);
  }
  return out;
}

const linkedTitle = (a) => a.getAttribute('title') || '';

// Bir sayfanın alt sayfaları: önce kendi listesindeki sırayla, listede olmayanlar ada göre sona
function childrenOf(title, body, all) {
  const under = `${title}/`;
  const linked = Array.from(body.querySelectorAll('a'), linkedTitle).filter((t) => t.startsWith(under));
  return [...linked, ...all.filter((t) => t.startsWith(under)).sort(naturally)];
}

// Sıra: her sayfanın kendi içindekiler listesindeki sıra; listede olmayanlar ada göre sona
export function orderPages(root, bodies) {
  const all = [...bodies.keys()];
  const placed = new Set();
  const visit = (title) => {
    if (placed.has(title) || !bodies.has(title)) return;
    placed.add(title);
    childrenOf(title, bodies.get(title), all).forEach(visit);
  };
  visit(root);
  return [...placed];
}

function pageBlocks(title, body, hasChildren) {
  for (const el of Array.from(body.querySelectorAll(EXTRAS))) el.remove();
  if (hasChildren) {
    const own = body.cloneNode(true);
    for (const a of Array.from(own.querySelectorAll('a'))) if (linkedTitle(a).startsWith(`${title}/`)) a.remove();
    if (own.textContent.replace(/\s+/g, ' ').trim().length < INDEX_MAX_CHARS) return [];
  }
  return pageToBlocks(null, () => null, body).blocks; // resimler alınmaz
}

function authorOf(body) {
  const el = body.querySelector('#header_author_text') || body.querySelector('#ws-author') || body.querySelector('a[title^="Kişi:"]');
  return el?.textContent.replace(/\s+/g, ' ').trim() || null;
}

const parentsOf = (subpages) => new Set(subpages.map((p) => p.title.slice(0, p.title.lastIndexOf('/'))));

// Eserin ilk bölümleri: bütün eser alınmaz, sırayla yeterince metin bulunana kadar sayfa istenir
export async function preview(item, { request = fetchJson, parse = defaultParse, isCancelled = () => false } = {}) {
  const first = await fetchPage(request, parse, item.title);
  const author = authorOf(first.body);
  const subpages = await listSubpages(request, first.title);
  const titles = subpages.map((p) => p.title);
  const parents = parentsOf(subpages);
  const seen = new Set();
  const chapters = [];
  let asked = 0;
  const visit = async (title, loaded) => {
    if (seen.has(title) || chapters.length >= PREVIEW_CHAPTERS || asked >= PREVIEW_PAGES || isCancelled()) return;
    seen.add(title);
    if (!loaded) asked += 1;
    const body = loaded || (await fetchPage(request, parse, title)).body;
    const children = childrenOf(title, body, titles).filter((t) => titles.includes(t));
    const blocks = pageBlocks(title, body, parents.has(title));
    if (blocks.some((b) => b.type === 'p')) chapters.push({ title: withoutSoftHyphens(lastPart(title)), blocks });
    for (const child of children) await visit(child);
  };
  await visit(first.title, first.body);
  if (isCancelled()) return null;
  if (!chapters.length) throw userError('Bu eserin başında gösterilecek metin bulunamadı.');
  return { author, chapters: pickPreview(chapters) };
}

// item → parseEpub ile aynı biçimde kitap. onProgress(yüzde 0–1), isCancelled(): kullanıcı ekrandan çıktıysa durur
export async function download(item, { request = fetchJson, parse = defaultParse, onProgress = () => {}, isCancelled = () => false } = {}) {
  const first = await fetchPage(request, parse, item.title);
  const root = first.title;
  const author = authorOf(first.body);
  const subpages = await listSubpages(request, root);
  const bodies = new Map([[root, first.body]]);
  // İçindekiler sayfalarındaki göreli bağlantılar toplu istekte yanlış yere bağlanır; onlar tek tek alınır
  const parents = parentsOf(subpages);
  const isIndex = (p) => parents.has(p.title);
  const groups = [...subpages.filter(isIndex).map((p) => [p.title]), ...batches(subpages.filter((p) => !isIndex(p)))];
  for (const [n, titles] of groups.entries()) {
    if (isCancelled()) return null;
    onProgress(n / groups.length);
    for (const [title, body] of await fetchPages(request, parse, root, titles)) bodies.set(title, body);
  }

  const blocks = [];
  const starts = [];
  for (const title of orderPages(root, bodies)) {
    const own = pageBlocks(title, bodies.get(title), parents.has(title));
    if (title !== root || own.length) starts.push({ title: withoutSoftHyphens(lastPart(title)), at: blocks.length });
    blocks.push(...own);
  }
  const chapters = buildChapters(blocks, starts);
  if (!chapters.length) throw userError('Bu eserin metni Vikikaynak’ta henüz yok ya da boş.');
  const address = `${SITE}/wiki/${encodeURIComponent(root.replace(/ /g, '_'))}`;
  return {
    book: {
      title: root, author, lang: LANG, cover: null, images: new Map(), chapters,
      summary: `Kaynak: Vikikaynak, ${address} · Metin CC BY-SA 4.0 lisansıyla paylaşılmıştır.`,
    },
  };
}
