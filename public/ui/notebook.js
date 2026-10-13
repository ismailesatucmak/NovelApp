// Defter sekmesi: tüm vurgular ve notlar; novel'a göre gruplu, renge göre süzülebilir, aranabilir.
import * as ann from '../lib/annotations.js';
import { getTargetLang } from '../lib/i18n.js';

const el = (tag, props = {}) => Object.assign(document.createElement(tag), props);
const COLOR_LABELS = { all: 'Tümü', yellow: 'Sarı', green: 'Yeşil', blue: 'Mavi', pink: 'Pembe' };

// deps: { glossed, openChapterAt, openHighlight, toast }
export function createNotebook(root, deps) {
  let color = 'all';
  let query = '';
  let onlyNotes = false;

  function item(hl) {
    const li = el('li', { className: `nb-item nb-${hl.color}` });
    const quote = el('blockquote', { className: 'nb-quote', textContent: deps.glossed(hl.quote, hl.novelUrl, ann.itemLang(hl)) });
    li.append(quote);
    if (hl.note) li.append(el('p', { className: 'nb-note', textContent: hl.note }));
    const meta = el('div', { className: 'nb-meta' });
    const date = new Date(hl.createdAt).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });
    meta.append(el('span', { textContent: `${deps.glossed(hl.chapterTitleTr || hl.chapterTitle, hl.novelUrl, ann.itemLang(hl))} · ${date}` }));
    if (ann.itemLang(hl) !== getTargetLang()) meta.append(el('span', { className: 'item-lang', textContent: ann.itemLang(hl) }));
    const go = el('button', { type: 'button', className: 'tool', textContent: 'Git' });
    go.addEventListener('click', () => deps.openChapterAt(hl.chapterUrl, hl.bi));
    const edit = el('button', { type: 'button', className: 'tool', textContent: 'Düzenle' });
    edit.addEventListener('click', () => deps.openHighlight(hl));
    meta.append(go, edit);
    li.append(meta);
    return li;
  }

  function controls(total) {
    const bar = el('div', { className: 'nb-controls' });
    const search = el('input', { type: 'search', placeholder: 'Vurgu ve notlarda ara…', value: query });
    search.addEventListener('input', () => {
      query = search.value;
      render({ keepFocus: true });
    });
    const chips = el('div', { className: 'shelf-chips nb-chips' });
    for (const c of Object.keys(COLOR_LABELS)) {
      const b = el('button', { type: 'button', textContent: COLOR_LABELS[c] });
      b.setAttribute('aria-checked', String(c === color));
      if (c !== 'all') b.prepend(el('span', { className: `nb-dot nb-${c}` }));
      b.addEventListener('click', () => {
        color = c;
        render();
      });
      chips.append(b);
    }
    const notes = el('button', { type: 'button', textContent: 'Sadece notlar' });
    notes.setAttribute('aria-checked', String(onlyNotes));
    notes.addEventListener('click', () => {
      onlyNotes = !onlyNotes;
      render();
    });
    chips.append(notes);
    bar.append(search, chips);
    bar.hidden = total === 0;
    return bar;
  }

  async function render({ keepFocus = false } = {}) {
    const all = await ann.getHighlights();
    const q = query.trim().toLocaleLowerCase('tr');
    const shown = all
      .filter((h) => color === 'all' || h.color === color)
      .filter((h) => !onlyNotes || h.note)
      .filter((h) => !q || `${deps.glossed(h.quote, h.novelUrl, ann.itemLang(h))} ${h.note || ''}`.toLocaleLowerCase('tr').includes(q))
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));

    const head = el('div', { className: 'library-head' });
    head.append(
      el('h1', { className: 'home-title', textContent: 'Defter' }),
      el('p', {
        className: 'home-sub',
        textContent: all.length
          ? `${all.length} vurgu · ${all.filter((h) => h.note).length} not`
          : 'Okurken bir yeri seçip “Vurgula” ya da “Not”a dokun; hepsi burada toplanır.',
      }),
    );

    // Novel'a göre grupla (en son vurgulanan novel üstte)
    const groups = new Map();
    for (const h of shown) {
      const key = h.novelUrl || h.chapterUrl;
      if (!groups.has(key)) groups.set(key, { title: h.novelTitle || 'Diğer', items: [] });
      groups.get(key).items.push(h);
    }
    const body = [];
    for (const g of groups.values()) {
      body.push(el('h2', { className: 'toc-group', textContent: `${g.title} · ${g.items.length}` }));
      const ul = el('ul', { className: 'nb-list' });
      ul.append(...g.items.map(item));
      body.push(ul);
    }
    if (all.length && shown.length === 0) body.push(el('p', { className: 'library-empty', textContent: 'Bu süzgeçle eşleşen vurgu yok.' }));

    root.replaceChildren(head, controls(all.length), ...body);
    if (keepFocus) {
      const input = root.querySelector('.nb-controls input');
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    }
  }

  return { render };
}
