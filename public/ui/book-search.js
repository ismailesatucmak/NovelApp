// Bölüm listesindeki "Bu kitapta ara" kutusu ve sonuçları
import { MIN_QUERY, findAll, searchChapters } from '../lib/book-search.js';
import { getSavedView } from '../lib/backend.js';
import { flattenToc, getNovelInfo } from '../lib/novels.js';
import { isBookUrl } from '../lib/parser.js';
import { paintRanges, textRange } from './text-range.js';

const $ = (sel) => document.querySelector(sel);
const el = (tag, props = {}) => Object.assign(document.createElement(tag), props);
const HIGHLIGHT = 'search-hit';

export const clearHits = () => paintRanges(HIGHLIGHT, []);

// Açılan bölümde aranan bütün yerleri işaretler; istenen eşleşmenin aralığını döndürür.
// Bölüm açılırken çevrildiyse aranan söz ekranda olmayabilir: o zaman paragrafın tamamı işaretlenir.
export function markHits(query, { bi, ratio }) {
  let target = null;
  let nearest = Infinity;
  const ranges = [];
  for (const para of document.querySelectorAll('#reader .para[data-bi]')) {
    const text = para.textContent;
    for (const [start, end] of findAll(text, query)) {
      const range = textRange(para, start, end);
      if (!range) continue;
      ranges.push(range);
      const distance = Math.abs(start / text.length - ratio);
      if (Number(para.dataset.bi) !== bi || distance >= nearest) continue;
      nearest = distance;
      target = range;
    }
  }
  const para = target ? null : document.querySelector(`#reader .para[data-bi="${bi}"]`);
  const whole = para && textRange(para, 0, para.textContent.length);
  paintRanges(HIGHLIGHT, whole ? [...ranges, whole] : ranges);
  return target;
}

// deps: { glosser(novelUrl) → metne sözlüğü uygulayan işlev, openHit(url, hit, query) }
export function createBookSearch({ glosser, openHit }) {
  const input = $('#bookSearchInput');
  const status = $('#bookSearchStatus');
  const results = $('#bookSearchResults');
  let novelUrl = null;
  let token = 0;
  let leftAt = 0; // sonuca dokunulduğunda listenin kaydırıldığı yer

  function setStatus(text) {
    status.textContent = text;
    status.hidden = !text;
  }

  // Arama açıkken bölüm listesi gizlenir: sonuçlar ekranın altında kalmasın
  function showResults(on) {
    results.hidden = !on;
    $('#tocList').hidden = on;
    $('#bookSearchClear').hidden = !on;
  }

  function clear() {
    token += 1;
    input.value = '';
    results.replaceChildren();
    setStatus('');
    showResults(false);
  }

  function hitButton(chapter, hit, query) {
    const btn = el('button', { type: 'button', className: 'search-hit' });
    btn.append(hit.before, el('mark', { textContent: hit.match }), hit.after);
    btn.addEventListener('click', () => {
      leftAt = window.scrollY;
      openHit(chapter.url, hit, query);
    });
    const li = el('li');
    li.append(btn);
    return li;
  }

  async function run(query) {
    const mine = ++token;
    leftAt = 0;
    results.replaceChildren();
    showResults(true);
    setStatus('Aranıyor…');
    const gloss = glosser(novelUrl);
    const urls = flattenToc(await getNovelInfo(novelUrl)).map((c) => c.url);
    const found = await searchChapters(urls, query, {
      getView: (url) => getSavedView(url),
      textOf: (block) => gloss(block.tr || block.en),
      isCancelled: () => mine !== token,
      onHits: (chapter, hits, index) => {
        const list = el('ul', { className: 'search-hits' });
        list.append(...hits.map((hit) => hitButton(chapter, hit, query)));
        // Aynı adlı bölümler ("CHAPTER IX") karışmasın diye kaçıncı bölüm olduğu da yazılır
        const heading = `${gloss(chapter.titleTr || chapter.title)} · ${index + 1}/${urls.length}`;
        results.append(el('h2', { className: 'toc-group', textContent: heading }), list);
      },
    });
    if (!found) return;
    // Web novel'da sadece indirilmiş bölümlerin metni telefondadır
    const scope = isBookUrl(novelUrl) ? '' : ` (telefondaki ${found.searched} bölümde arandı)`;
    if (!found.hits) setStatus(`“${query}” bulunamadı${scope}.`);
    else setStatus(found.isFull ? `İlk ${found.hits} sonuç gösteriliyor; daha uzun yazarak daralt.` : `${found.hits} sonuç${scope}`);
  }

  $('#bookSearchForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const query = input.value.trim();
    input.blur();
    if (!query) return clear();
    if (query.length < MIN_QUERY) return setStatus(`En az ${MIN_QUERY} harf yaz.`);
    return run(query).catch((err) => {
      console.warn('[kitapta ara]', err.message);
      setStatus('Arama yapılamadı; yeniden dene.');
    });
  });
  $('#bookSearchClear').addEventListener('click', clear);

  return {
    // Aynı kitaba dönülünce sonuçlar yerinde durur
    setNovel(url) {
      if (url === novelUrl) return;
      novelUrl = url;
      input.placeholder = isBookUrl(url) ? 'Bu kitapta ara' : 'İndirilen bölümlerde ara';
      input.setAttribute('aria-label', input.placeholder);
      clear();
    },
    // Bir sonuca bakıp dönünce liste kaldığı yerden sürer
    restoreScroll() {
      if (!results.hidden) window.scrollTo(0, leftAt);
    },
  };
}
