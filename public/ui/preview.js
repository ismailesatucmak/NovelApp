// Arama sonucundaki kitabın ön gösterimi: üstte kapak, altında ilk bölümler. Hiçbir şey telefona kaydedilmez.
import { spineColor } from './library.js';
import { wrapRange } from './highlights.js';

const $ = (sel) => document.querySelector(sel);
const el = (tag, props = {}) => Object.assign(document.createElement(tag), props);
const KEEP = 5; // yeniden açınca siteye bir daha sorulmasın diye bellekte tutulan son ön gösterim sayısı

function blockNode(b) {
  if (b.type === 'hr') return el('hr', { className: 'scene-break' });
  const verse = b.verse ? ` verse${b.verse === 2 ? ' verse-end' : ''}` : '';
  const p = el('p', { className: `para${b.heading ? ' para-heading' : ''}${verse}`, dir: 'auto', textContent: b.en });
  for (const [start, end, kind] of b.marks || []) wrapRange(p, start, end, () => el(kind === 'b' ? 'strong' : 'em'));
  return p;
}

function chapterNode({ title, blocks, isCut }) {
  const section = el('section', { className: 'preview-chapter' });
  section.append(el('h3', { className: 'preview-chapter-title', textContent: title }), ...blocks.map(blockNode));
  if (isCut) section.append(el('p', { className: 'preview-cut', textContent: '… devamı kitapta' }));
  return section;
}

// deps: { download(item) }
export function createPreview({ download }) {
  const dialog = $('#previewDialog');
  const cache = new Map(); // key → { chapters, author, cover }
  let token = 0;
  let current = null;
  let coverUrl = null;

  function showCover(blob) {
    coverUrl = URL.createObjectURL(blob);
    const img = el('img', { src: coverUrl, alt: '' });
    img.addEventListener('load', () => $('#previewCover').replaceChildren(img));
  }

  function showText({ chapters, author }, item) {
    if (author) $('#previewAuthor').textContent = author;
    $('#previewText').replaceChildren(
      ...chapters.map(chapterNode),
      el('p', { className: 'preview-end', textContent: 'Ön gösterim burada bitiyor. Okumaya devam etmek için kitabı indir.' }),
    );
    $('#previewText').lang = item.lang || 'tr';
  }

  function remember(key, part) {
    cache.set(key, { ...cache.get(key), ...part });
    if (cache.size > KEEP) cache.delete(cache.keys().next().value);
  }

  // Kapak gelmezse çizilmiş kapak kalır; metni bekletmez
  async function loadCover(item, source, mine) {
    try {
      const blob = cache.get(item.key)?.cover || (await source.loadCover?.(item));
      if (!blob) return;
      remember(item.key, { cover: blob });
      if (mine === token) showCover(blob);
    } catch (err) {
      console.warn('[ön gösterim] kapak:', err.message);
    }
  }

  async function loadText(item, source, mine) {
    const known = cache.get(item.key);
    if (known?.chapters) return showText(known, item);
    $('#previewText').replaceChildren(el('div', { className: 'spinner' }), el('p', { className: 'preview-end', textContent: 'İlk bölümler getiriliyor…' }));
    try {
      const result = await source.preview(item, { isCancelled: () => mine !== token });
      if (mine !== token || !result) return;
      remember(item.key, result);
      showText(result, item);
    } catch (err) {
      if (mine !== token) return;
      console.warn('[ön gösterim]', err.message);
      const reason = err.isUserError ? err.message : 'Bu kitabın ön gösterimi hazırlanamadı.';
      $('#previewText').replaceChildren(el('p', { className: 'preview-end', textContent: `${reason} Kitabı yine de indirebilirsin.` }));
    }
  }

  dialog.addEventListener('close', () => {
    token += 1;
    if (coverUrl) URL.revokeObjectURL(coverUrl);
    coverUrl = null;
    $('#previewText').replaceChildren();
  });
  $('#previewClose').addEventListener('click', () => dialog.close());
  $('#previewDownload').addEventListener('click', () => {
    const item = current;
    dialog.close();
    download(item);
  });

  return {
    // meta: "İngilizce · 185 KB"; source: { preview, loadCover? }
    async open(item, meta, load) {
      const mine = ++token;
      current = item;
      $('#previewCover').style.background = spineColor(item.title);
      $('#previewCover').replaceChildren(el('span', { className: 'cover-title', textContent: item.title }), el('span', { className: 'cover-author', textContent: item.author || '' }));
      $('#previewTitle').textContent = item.title;
      $('#previewAuthor').textContent = item.author || '';
      $('#previewMeta').textContent = meta;
      dialog.showModal();
      $('#previewScroll').scrollTop = 0;
      const source = await load();
      if (mine !== token) return;
      await Promise.all([loadCover(item, source, mine), loadText(item, source, mine)]);
    },
  };
}
