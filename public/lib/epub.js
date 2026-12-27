// EPUB → uygulamanın bölüm biçimi (blocks: p / hr / img). Kitabın stil ve kodları hiç kullanılmaz;
// sadece metin ve resimler alınır. Böylece çeviri, sözlük, vurgu ve okuma modları kitaplarda da aynen çalışır.
import { unzipSync, strFromU8 } from '../vendor/fflate.js';
import { OWN_FILE, readOwnRecord } from './book-file.js';
import { closeStanzas, joinRuns, splitByMarks, withMarks } from './format.js';

const MAX_TEXT_BYTES = 100 * 1024 * 1024;
const MAX_IMAGE_BYTES = 300 * 1024 * 1024;
export const MAX_CHAPTER_CHARS = 30000; // daha uzun bölümler parçalara ayrılır (çeviri bekletmesin)

const IMAGE_TYPES = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml' };
const BINARY = /\.(jpe?g|png|gif|webp|svg|bmp|tiff?|ttf|otf|woff2?|mp3|m4a|mp4|ogg|css|js)$/i;
// Yazı tipi gizleme şifre değildir; bunların dışındaki şifreleme kitap korumasıdır (DRM)
const FONT_OBFUSCATION = ['http://www.idpf.org/2008/embedding', 'http://ns.adobe.com/pdf/enc#RC'];

const BLOCK_TAGS = new Set(('address article aside blockquote body caption center dd details div dl dt fieldset figcaption figure footer '
  + 'form h1 h2 h3 h4 h5 h6 header li main nav ol p pre section summary table tbody td tfoot th thead tr ul').split(' '));
const SKIP_TAGS = new Set('head script style template noscript audio video iframe object math'.split(' '));
const HEADING = /^h[1-6]$/;
const ITALIC_TAGS = new Set(['i', 'em', 'cite', 'dfn', 'var']);
const BOLD_TAGS = new Set(['b', 'strong']);
const POEM_NAME = /(^|[\s:_-])(poem|poetry|stanza|strophe|verse)s?($|[\s_-])/i;
const MAX_POEM_LINE = 90; // kitap "şiir" dese de daha uzun satırlar düz yazıdır
const MAX_SHORT_LINE = 60; // şiir olduğu yazmıyorsa: <br> ile elle bölünmüş düz yazı satırları bundan uzundur
const ORNAMENT = /^[\s*·•⁂~=_\-–—#]+$/;

const bookError = (message) => Object.assign(new Error(message), { isUserError: true });
const localName = (el) => String(el.localName || el.tagName || '').split(':').pop().toLowerCase();
const byName = (root, name) => Array.from(root.querySelectorAll('*')).filter((el) => localName(el) === name);
const clean = (text) => String(text || '').replace(/\s+/g, ' ').trim();
const attrNamed = (el, name) => el.getAttribute(name) || el.getAttribute(`xlink:${name}`);

// "OEBPS/text/" + "../img/a%20b.jpg#x" → { path: "OEBPS/img/a b.jpg", hash: "x" }
export function resolvePath(basePath, href) {
  try {
    const url = new URL(href, `http://kitap/${basePath.split('/').map(encodeURIComponent).join('/')}`);
    if (url.host !== 'kitap') return null;
    return { path: decodeURIComponent(url.pathname.slice(1)), hash: decodeURIComponent(url.hash.slice(1)) };
  } catch {
    return null;
  }
}

function unzipLimited(bytes, want, limit) {
  let total = 0;
  return unzipSync(bytes, {
    filter: (file) => {
      if (!want(file.name)) return false;
      total += file.originalSize;
      if (total > limit) throw bookError('Kitap dosyası çok büyük; açılamadı.');
      return true;
    },
  });
}

const defaultParse = (text, type) => new DOMParser().parseFromString(text, type);

// Bölümler düzgün XHTML değilse tarayıcının hoşgörülü HTML ayrıştırıcısına düşülür
function parsePage(text, parse) {
  const doc = parse(text, 'application/xhtml+xml');
  const broken = !doc?.documentElement || byName(doc, 'parsererror').length > 0 || byName(doc, 'body').length === 0;
  return broken ? parse(text, 'text/html') : doc;
}

// Eğik/kalın yazı ve şiir, etiketten ve sınıf adından anlaşılır; kitabın stil dosyası okunmaz
function styleOf(el, tag, ctx) {
  const names = `${el.getAttribute('class') || ''} ${el.getAttribute('epub:type') || ''}`;
  const style = el.getAttribute('style') || '';
  const poem = POEM_NAME.test(names);
  const on = (tags, name, css, inherited) => {
    const own = css.exec(style);
    if (own) return !/normal|lighter|[1-5]00/.test(own[1]);
    return inherited || tags.has(tag) || name.test(names);
  };
  return {
    heading: ctx.heading || HEADING.test(tag),
    i: on(ITALIC_TAGS, /(^|\s)italics?(\s|$)/i, /font-style\s*:\s*(\w+)/i, ctx.i),
    b: on(BOLD_TAGS, /(^|\s)bold(\s|$)/i, /font-weight\s*:\s*(\w+)/i, ctx.b),
    poem: ctx.poem || poem,
    endsStanza: poem && (!/line/i.test(names) || /poem-end/.test(names)),
  };
}

function splitLines(runs) {
  const lines = [[]];
  for (const run of runs) {
    if (run.br) lines.push([]);
    else lines.at(-1).push(run);
  }
  return lines;
}

// Bir paragrafın satırları (<br> ile ayrılmış) → bloklar
function lineBlocks(lines, { heading, poem }) {
  const full = lines.filter((l) => l.text);
  if (!full.length) return [];
  const long = full.some((l) => l.text.length > (poem ? MAX_POEM_LINE : MAX_SHORT_LINE));
  if (heading || long || (full.length === 1 && !poem)) {
    const { text, marks } = joinRuns(full.flatMap((l) => [{ text: ' ' }, ...splitByMarks(l.text, l.marks)]));
    return [withMarks(heading ? { type: 'p', en: text, heading: true } : { type: 'p', en: text }, marks)];
  }
  if (full.length > 1 && full.every((l) => ORNAMENT.test(l.text))) return [{ type: 'hr' }];
  // Boş satır kıtayı bitirir
  return lines.flatMap((l, n) => {
    if (!l.text) return [];
    const isEnd = full.length > 1 && !lines[n + 1]?.text;
    return [withMarks({ type: 'p', en: l.text, verse: isEnd ? 2 : 1 }, l.marks)];
  });
}

// Sayfayı sırayla gezip blok üretir; id → blok numarası (içindekiler sayfa içindeki bir yeri gösterebilir)
export function pageToBlocks(doc, resolveImage) {
  const blocks = [];
  const anchors = new Map();
  let runs = []; // [{ text, i, b } | { br: true }]

  const flush = (ctx) => {
    const lines = splitLines(runs).map(joinRuns);
    runs = [];
    blocks.push(...lineBlocks(lines, ctx));
  };
  const image = (el, ctx) => {
    const alt = clean(el.getAttribute('alt'));
    // Süslü ilk harf resmi: cümlenin parçasıdır
    if (alt.length === 1) {
      runs.push({ text: alt });
      return;
    }
    const src = resolveImage(attrNamed(el, 'src') || attrNamed(el, 'href') || '');
    if (!src) return;
    flush({ ...ctx, heading: false });
    blocks.push({ type: 'img', src });
  };
  const walk = (node, ctx) => {
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === 3 || child.nodeType === 4) {
        runs.push({ text: child.nodeValue, i: ctx.i, b: ctx.b });
        continue;
      }
      if (child.nodeType !== 1) continue;
      const tag = localName(child);
      if (SKIP_TAGS.has(tag) || child.getAttribute('hidden') != null || /pagebreak/.test(child.getAttribute('epub:type') || '')) continue;
      const isBlock = BLOCK_TAGS.has(tag);
      const inner = styleOf(child, tag, ctx);
      if (isBlock) flush(ctx);
      const id = child.getAttribute('id') || (tag === 'a' ? child.getAttribute('name') : null);
      if (id && !anchors.has(id)) anchors.set(id, blocks.length);
      if (tag === 'br') runs.push({ br: true });
      else if (tag === 'hr') {
        flush(ctx);
        blocks.push({ type: 'hr' });
      } else if (tag === 'img' || tag === 'image') image(child, ctx);
      else walk(child, inner);
      if (isBlock) flush(inner);
      if (inner.endsStanza && blocks.at(-1)?.verse) blocks.push({ ...blocks.pop(), verse: 2 });
    }
  };
  const start = { heading: false, i: false, b: false, poem: false };
  const body = byName(doc, 'body')[0];
  if (body) walk(body, start);
  flush(start);
  return { blocks: closeStanzas(blocks), anchors };
}

// İçindekiler: EPUB 3 nav belgesi, yoksa EPUB 2 NCX → [{ title, path, hash }]
function readToc(files, manifest, spineTocId, parse) {
  const entry = (basePath, href, title) => {
    const target = href ? resolvePath(basePath, href) : null;
    return target && clean(title) ? { title: clean(title), ...target } : null;
  };
  const nav = manifest.find((m) => /(^|\s)nav(\s|$)/.test(m.properties));
  if (nav && files[nav.path]) {
    const doc = parsePage(strFromU8(files[nav.path]), parse);
    const navs = byName(doc, 'nav');
    const toc = navs.find((n) => /(^|\s)toc(\s|$)/.test(n.getAttribute('epub:type') || '')) || navs[0];
    const list = toc ? byName(toc, 'a').map((a) => entry(nav.path, a.getAttribute('href'), a.textContent)).filter(Boolean) : [];
    if (list.length) return list;
  }
  const ncx = manifest.find((m) => m.id === spineTocId) || manifest.find((m) => /dtbncx/.test(m.type));
  if (!ncx || !files[ncx.path]) return [];
  const doc = parse(strFromU8(files[ncx.path]), 'application/xml');
  return byName(doc, 'navpoint').map((point) => {
    const kids = Array.from(point.children);
    const label = kids.find((k) => localName(k) === 'navlabel');
    const content = kids.find((k) => localName(k) === 'content');
    return entry(ncx.path, content?.getAttribute('src'), label?.textContent);
  }).filter(Boolean);
}

const textLength = (blocks) => blocks.reduce((n, b) => n + (b.en?.length || 0), 0);
const comparable = (text) => clean(text).toLocaleLowerCase('en').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

function trimRules(blocks) {
  const first = blocks.findIndex((b) => b.type !== 'hr');
  const last = blocks.findLastIndex((b) => b.type !== 'hr');
  return first === -1 ? [] : blocks.slice(first, last + 1);
}

// Başlık ayrıca gösterildiği için bölümün başındaki aynı başlık satırları atılır
function dropRepeatedTitle(blocks, title) {
  const wanted = ` ${comparable(title)} `;
  let i = 0;
  while (blocks[i]?.heading && wanted.includes(` ${comparable(blocks[i].en)} `)) i++;
  return blocks.slice(i);
}

function splitLong(chapter, maxChars) {
  if (textLength(chapter.blocks) <= maxChars) return [chapter];
  const parts = [[]];
  let size = 0;
  for (const block of chapter.blocks) {
    const n = block.en?.length || 0;
    if (size > 0 && size + n > maxChars) {
      parts.push([]);
      size = 0;
    }
    parts.at(-1).push(block);
    size += n;
  }
  return parts.map((blocks, i) => ({ title: i === 0 ? chapter.title : `${chapter.title} (${i + 1})`, blocks: trimRules(blocks) }));
}

// Tüm kitabın bloklarını içindekilerin gösterdiği yerlerden böler
// starts: [{ title, at }] blok numarasına göre
export function buildChapters(blocks, starts, { maxChars = MAX_CHAPTER_CHARS } = {}) {
  const merged = [];
  for (const s of [...starts].sort((a, b) => a.at - b.at)) {
    const prev = merged.at(-1);
    if (prev?.at !== s.at) merged.push({ ...s });
    else if (!prev.title.includes(s.title)) merged[merged.length - 1] = { ...prev, title: `${prev.title} · ${s.title}` };
  }
  if (!merged.length || merged[0].at > 0) merged.unshift({ title: 'Başlangıç', at: 0, isLead: true });

  const chapters = [];
  let prefix = ''; // sadece başlıktan oluşan kısım ("Birinci Kitap") sonraki bölümün adına eklenir
  merged.forEach((s, i) => {
    const title = [prefix, s.title].filter(Boolean).join(' · ');
    const own = trimRules(dropRepeatedTitle(trimRules(blocks.slice(s.at, merged[i + 1]?.at)), title));
    const hasText = own.some((b) => b.type === 'p');
    if (!hasText && (s.isLead || own.length === 0)) {
      if (!s.isLead) prefix = title;
      return;
    }
    prefix = '';
    chapters.push(...splitLong({ title, blocks: own }, maxChars));
  });
  return chapters;
}

function readImages(bytes, wanted) {
  const imageFiles = unzipLimited(bytes, (name) => wanted.has(name) && Boolean(IMAGE_TYPES[name.split('.').pop().toLowerCase()]), MAX_IMAGE_BYTES);
  return new Map(Object.entries(imageFiles).map(([path, data]) => [path, { bytes: data, type: IMAGE_TYPES[path.split('.').pop().toLowerCase()] }]));
}

// Bu uygulamadan indirilmiş kitap: bölümler yeniden bulunmaz, kayıttaki haliyle alınır (id: kitabın eski kimliği)
function readOwnBook(bytes, json) {
  const record = readOwnRecord(json);
  if (!record) return null;
  const { imageNames, coverName, ...book } = record;
  const all = readImages(bytes, new Set([...imageNames, coverName]));
  if (imageNames.some((name) => !all.has(name))) return null;
  return { ...book, cover: all.get(coverName) || null, images: new Map([...all].filter(([name]) => name !== coverName)) };
}

// bytes → { title, author, lang, summary, cover: { bytes, type } | null, chapters: [{ title, blocks }],
//           images: Map(yol → { bytes, type }) }. Resim bloklarında src, images içindeki yoldur.
export function parseEpub(bytes, { parse = defaultParse } = {}) {
  let files;
  try {
    files = unzipLimited(bytes, (name) => !BINARY.test(name), MAX_TEXT_BYTES);
  } catch (err) {
    if (err.isUserError) throw err;
    throw bookError('Dosya açılamadı; bozuk ya da EPUB değil.');
  }
  const own = files[OWN_FILE] && readOwnBook(bytes, strFromU8(files[OWN_FILE]));
  if (own) return own;
  const xml = (path) => parse(strFromU8(files[path]), 'application/xml');
  if (!files['META-INF/container.xml']) throw bookError('Bu dosya bir EPUB kitabı değil.');
  if (files['META-INF/encryption.xml']) {
    const methods = byName(xml('META-INF/encryption.xml'), 'encryptionmethod').map((m) => m.getAttribute('Algorithm'));
    if (methods.some((m) => !FONT_OBFUSCATION.includes(m))) throw bookError('Bu kitap kopya korumalı (DRM); açılamaz.');
  }
  const opfPath = byName(xml('META-INF/container.xml'), 'rootfile')[0]?.getAttribute('full-path');
  if (!opfPath || !files[opfPath]) throw bookError('Kitabın içeriği okunamadı (paket dosyası yok).');
  const opf = xml(opfPath);
  const meta = byName(opf, 'metadata')[0] || opf;
  const metaText = (name) => clean(byName(meta, name)[0]?.textContent) || null;

  const manifest = byName(opf, 'item').map((el) => ({
    id: el.getAttribute('id'),
    path: resolvePath(opfPath, el.getAttribute('href') || '')?.path,
    type: el.getAttribute('media-type') || '',
    properties: el.getAttribute('properties') || '',
  }));
  const byId = new Map(manifest.map((m) => [m.id, m]));
  const spine = byName(opf, 'itemref')
    .map((el) => byId.get(el.getAttribute('idref')))
    .filter((m) => m && files[m.path] && !/(^|\s)nav(\s|$)/.test(m.properties));

  const used = new Set();
  const blocks = [];
  const positions = new Map(); // "yol" ve "yol#id" → blok numarası
  const pageStarts = [];
  for (const { path } of spine) {
    if (positions.has(path)) continue;
    const page = pageToBlocks(parsePage(strFromU8(files[path]), parse), (href) => {
      const target = resolvePath(path, href)?.path;
      if (!target || !IMAGE_TYPES[target.split('.').pop().toLowerCase()]) return null;
      used.add(target);
      return target;
    });
    const at = blocks.length;
    positions.set(path, at);
    for (const [id, i] of page.anchors) positions.set(`${path}#${id}`, at + i);
    const heading = page.blocks.find((b) => b.heading)?.en;
    if (page.blocks.some((b) => b.type === 'p')) pageStarts.push({ title: heading || `Bölüm ${pageStarts.length + 1}`, at });
    blocks.push(...page.blocks);
  }
  if (!blocks.some((b) => b.type === 'p')) throw bookError('Kitapta okunabilir metin bulunamadı.');

  const spineItem = byName(opf, 'spine')[0];
  const starts = readToc(files, manifest, spineItem?.getAttribute('toc'), parse)
    .map((t) => ({ title: t.title, at: (t.hash && positions.get(`${t.path}#${t.hash}`)) ?? positions.get(t.path) }))
    .filter((t) => Number.isInteger(t.at));
  const chapters = buildChapters(blocks, starts.length ? starts : pageStarts);

  const coverId = byName(meta, 'meta').find((m) => m.getAttribute('name') === 'cover')?.getAttribute('content');
  const coverPath = (manifest.find((m) => /cover-image/.test(m.properties)) || byId.get(coverId))?.path;
  const wanted = new Set([...used, coverPath]);
  const images = readImages(bytes, wanted);
  const summary = metaText('description');

  return {
    title: metaText('title') || 'Adsız kitap',
    author: metaText('creator'),
    lang: metaText('language')?.split('-')[0].toLowerCase() || null,
    summary: summary && clean(summary.replace(/<[^>]*>/g, ' ')),
    cover: images.get(coverPath) || null,
    chapters: chapters.map((c) => ({ ...c, blocks: c.blocks.filter((b) => b.type !== 'img' || images.has(b.src)) })),
    images: new Map([...images].filter(([path]) => used.has(path))),
  };
}
