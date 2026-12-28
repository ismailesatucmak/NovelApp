// "Ücretsiz kitap bul": Vikikaynak ve Project Gutenberg'de arama. Arama da indirme de sadece düğmeye basınca yapılır.
import { isNativeApp } from '../lib/http.js';
import { importFromSource } from '../lib/books.js';
import { createPreview } from './preview.js';

const $ = (sel) => document.querySelector(sel);
const el = (tag, props = {}) => Object.assign(document.createElement(tag), props);

const SOURCES = {
  vikikaynak: {
    label: 'Vikikaynak (Türkçe)',
    note: 'Gönüllülerin hazırladığı Türkçe eserler; bazıları eksik olabilir. Adına dokununca ilk bölümleri görürsün; kitap sadece “İndir”e basınca iner.',
    load: () => import('../lib/wikisource.js'),
  },
  gutenberg: {
    label: 'Project Gutenberg',
    note: 'Çoğu İngilizce klasikler; Türkçe kitap yoktur, okurken çevrilir. Telif durumu ABD’ye göredir, Türkiye’de farklı olabilir. Adına dokununca ilk bölümleri görürsün; kitap sadece “İndir”e basınca iner.',
    load: () => import('../lib/gutenberg.js'),
  },
};

function languageLabel(code) {
  try {
    return new Intl.DisplayNames(['tr'], { type: 'language' }).of(code);
  } catch {
    return code; // katalogda geçersiz dil kodu
  }
}

function sizeLabel(bytes) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toLocaleString('tr-TR', { maximumFractionDigits: 1 })} MB`;
}

// deps: { addBook(add, message) }
export function createDiscover({ addBook }) {
  if (!isNativeApp()) return; // tarayıcı sürümünde bu sitelere doğrudan istek atılamaz
  $('#discover').hidden = false;
  let current = 'vikikaynak';
  let searchToken = 0;
  let page = { query: '', next: null };

  const loaderOf = (item) => SOURCES[item.key.split(':')[0]].load;
  const download = (item) => addBook(
    async (options) => importFromSource(item, (await loaderOf(item)()).download, options),
    `“${item.title}” indiriliyor…`,
  );
  const preview = createPreview({ download });

  const setMessage = (text) => {
    $('#discoverStatus').textContent = text;
    $('#discoverStatus').hidden = !text;
  };

  function clear() {
    searchToken++;
    page = { query: '', next: null };
    $('#discoverList').replaceChildren();
    $('#discoverMore').hidden = true;
    setMessage('');
  }

  function renderSources() {
    $('#discoverSources').replaceChildren(...Object.entries(SOURCES).map(([id, source]) => {
      const chip = el('button', { type: 'button', textContent: source.label });
      chip.setAttribute('role', 'radio');
      chip.setAttribute('aria-checked', String(id === current));
      chip.addEventListener('click', () => {
        if (id === current) return;
        current = id;
        clear();
        renderSources();
      });
      return chip;
    }));
    $('#discoverNote').textContent = SOURCES[current].note;
  }

  function row(item) {
    const li = el('li', { className: 'discover-row' });
    li.dataset.key = item.key;
    const text = el('button', { type: 'button', className: 'discover-open' });
    text.append(el('p', { className: 'discover-title', textContent: item.title }));
    const meta = [item.author, item.lang && languageLabel(item.lang), item.size && sizeLabel(item.size)].filter(Boolean).join(' · ');
    if (meta) text.append(el('p', { className: 'discover-meta', textContent: meta }));
    text.append(el('p', { className: 'discover-peek', textContent: 'Ön gösterim ›' }));
    text.addEventListener('click', () => preview.open(item, [item.lang && languageLabel(item.lang), item.size && sizeLabel(item.size)].filter(Boolean).join(' · '), loaderOf(item)));
    const button = el('button', { type: 'button', className: 'btn btn-ghost', textContent: 'İndir' });
    button.setAttribute('aria-label', `${item.title}: indir`);
    button.addEventListener('click', () => download(item));
    li.append(text, button);
    return li;
  }

  async function run(query, next) {
    const token = ++searchToken;
    const source = SOURCES[current];
    $('#discoverMore').disabled = true;
    setMessage('Aranıyor…');
    try {
      const result = await (await source.load()).search(query, next);
      if (token !== searchToken) return;
      page = { query, next: result.next };
      const shown = new Set(Array.from($('#discoverList').children, (li) => li.dataset.key));
      const fresh = result.items.filter((item) => !shown.has(item.key));
      $('#discoverList').append(...fresh.map(row));
      $('#discoverMore').hidden = !result.next;
      setMessage($('#discoverList').children.length ? '' : 'Sonuç bulunamadı. Daha kısa yaz ya da yalnızca yazar adını dene.');
    } catch (err) {
      if (token !== searchToken) return;
      console.warn(`[kitap ara] ${err.stack || err.message}`);
      setMessage(err.isUserError ? err.message : 'Arama yapılamadı; biraz sonra yeniden dene.');
    } finally {
      if (token === searchToken) $('#discoverMore').disabled = false;
    }
  }

  $('#discoverForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const query = $('#discoverInput').value.trim();
    if (!query) return;
    clear();
    $('#discoverInput').blur();
    run(query, null);
  });
  $('#discoverMore').addEventListener('click', () => run(page.query, page.next));
  renderSources();
}
