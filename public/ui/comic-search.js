// Çizgi roman bölümündeki arama: izinli kaynaklarda okunabilen eserler ve popüler mangaların resmî okuma yerleri.
// İstek yalnızca "Ara"ya ya da "Okunabilenleri göster"e basınca atılır.
import { isNativeApp } from '../lib/http.js';
import { describeSeries, findSeries } from '../lib/comic-sources.js';
import { findOfficial } from '../lib/official-links.js';
import { getTargetLang, nativeName } from '../lib/i18n.js';

const $ = (sel) => document.querySelector(sel);
const el = (tag, props = {}) => Object.assign(document.createElement(tag), props);

export function languageLabel(code) {
  try {
    return new Intl.DisplayNames(['tr'], { type: 'language' }).of(code);
  } catch {
    return nativeName(code) || code;
  }
}
// "2014-05-10" → "10 Mayıs 2014"
export const dateLabel = (date) => new Date(`${date}T12:00:00`).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });

export function seriesSummary({ chapterCount, translatedCount, lang, firstDate, lastDate }) {
  const name = languageLabel(lang);
  const chapters = translatedCount === chapterCount ? `${chapterCount} bölüm · ${name}` : `${chapterCount} bölüm · ${translatedCount} tanesi ${name}`;
  return [chapters, firstDate && `İlk bölüm ${dateLabel(firstDate)} · Son bölüm ${dateLabel(lastDate)}`].filter(Boolean);
}

// deps: { openToc(url) }
export function createComicSearch({ openToc }) {
  if (!isNativeApp()) return; // tarayıcı sürümünde bu sitelere doğrudan istek atılamaz
  $('#comicFind').hidden = false;
  let token = 0;

  const line = (className, textContent) => el('p', { className, textContent });
  const heading = (text) => el('h3', { className: 'find-heading', textContent: text });

  function sourceCard(series, mine) {
    const li = el('li', { className: 'discover-row' });
    const button = el('button', { type: 'button', className: 'discover-open' });
    const info = el('div');
    info.append(line('discover-meta', 'Bölümler sayılıyor…'));
    button.append(line('discover-title', series.title), line('discover-meta', `${series.author} · Kaynak: ${series.sourceLabel} · ${series.licence}`), info, line('discover-peek', 'Bölümleri gör ›'));
    button.addEventListener('click', () => openToc(series.url));
    li.append(button);
    describeSeries(series.url, getTargetLang())
      .then((d) => seriesSummary(d), (err) => [err.isUserError ? err.message : 'Bölüm bilgisi alınamadı.'])
      .then((lines) => mine === token && info.replaceChildren(...lines.map((text) => line('discover-meta', text))));
    return li;
  }

  function officialCard(work) {
    const li = el('li', { className: 'discover-row find-official' });
    li.append(line('discover-title', work.title));
    if (work.otherTitle) li.append(line('discover-meta', work.otherTitle));
    li.append(line('discover-meta', [work.kind, work.years, work.state, work.chapters && `${work.chapters} bölüm`].filter(Boolean).join(' · ')));
    const links = el('div', { className: 'find-links' });
    const link = (url, text) => el('a', { className: 'chip-btn', href: url, target: '_blank', rel: 'noopener noreferrer', textContent: `${text} ↗` });
    links.append(...work.links.map((l) => link(l.url, l.lang ? `${l.site} (${languageLabel(l.lang)})` : l.site)));
    if (work.page) links.append(link(work.page, 'AniList'));
    if (!work.links.length) li.append(line('discover-meta', 'Resmî okuma yeri kayıtlı değil.'));
    li.append(links);
    return li;
  }

  const list = (nodes) => {
    const ul = el('ul', { className: 'discover-list' });
    ul.append(...nodes);
    return ul;
  };

  async function showOfficial(query, box, mine) {
    box.replaceChildren(heading('Resmî okuma yerleri'), line('discover-status', 'AniList’te aranıyor…'));
    try {
      const works = await findOfficial(query, getTargetLang());
      if (mine !== token) return;
      box.replaceChildren(heading('Resmî okuma yerleri'), works.length ? list(works.map(officialCard)) : line('discover-status', 'AniList’te bu adla bir eser bulunamadı.'));
    } catch (err) {
      if (mine !== token) return;
      console.warn(`[manga ara] ${err.stack || err.message}`);
      box.replaceChildren(heading('Resmî okuma yerleri'), line('discover-status', err.isUserError ? err.message : 'AniList’e ulaşılamadı. İnternet bağlantını kontrol et.'));
    }
  }

  function run(query) {
    const mine = ++token;
    const found = findSeries(query);
    const nodes = [heading('Uygulamada okunabilir'), found.length ? list(found.map((s) => sourceCard(s, mine))) : line('discover-status', 'Bu eser uygulamanın izinli kaynaklarında yok.')];
    const official = el('div');
    $('#comicFindResults').replaceChildren(...nodes, official);
    if (query) showOfficial(query, official, mine);
  }

  $('#comicFindForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const query = $('#comicFindInput').value.trim();
    if (!query) return;
    $('#comicFindInput').blur();
    run(query);
  });
  $('#comicFindAll').addEventListener('click', () => run(''));
}
