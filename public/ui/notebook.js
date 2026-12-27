// Defter sekmesi: vurgular/notlar ve yer imleri; kitaba göre gruplu. Vurgular renge göre süzülebilir ve aranabilir.
import * as ann from '../lib/annotations.js';
import { getTargetLang } from '../lib/i18n.js';
import { confirmButton } from './library.js';

const el = (tag, props = {}) => Object.assign(document.createElement(tag), props);
const COLOR_LABELS = { all: 'Tümü', yellow: 'Sarı', green: 'Yeşil', blue: 'Mavi', pink: 'Pembe' };

// deps: { glossed, openChapterAt, openHighlight, onBookmarksChanged, toast }
export function createNotebook(root, deps) {
  let color = 'all';
  let query = '';
  let onlyNotes = false;
  let kind = null; // 'highlights' | 'bookmarks'; seçilmediyse dolu olan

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
    go.addEventListener('click', () => deps.openChapterAt(hl.chapterUrl, hl.bi, 0, hl));
    const edit = el('button', { type: 'button', className: 'tool', textContent: 'Düzenle' });
    edit.addEventListener('click', () => deps.openHighlight(hl));
    meta.append(go, edit);
    li.append(meta);
    return li;
  }

  function bookmarkItem(mark) {
    const lang = ann.itemLang(mark);
    const li = el('li', { className: 'nb-item nb-mark' });
    li.append(el('blockquote', { className: 'nb-quote', dir: 'auto', textContent: deps.glossed(mark.snippet, mark.novelUrl, lang) }));
    const meta = el('div', { className: 'nb-meta' });
    const date = new Date(mark.createdAt).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });
    meta.append(el('span', { textContent: `${deps.glossed(mark.chapterTitleTr || mark.chapterTitle, mark.novelUrl, lang)} · ${date}` }));
    const go = el('button', { type: 'button', className: 'tool', textContent: 'Git' });
    go.addEventListener('click', () => deps.openChapterAt(mark.chapterUrl, mark.bi, mark.ratio));
    const remove = confirmButton('Sil', async () => {
      try {
        await ann.deleteBookmarks([mark.id]);
        await deps.onBookmarksChanged();
        await render();
      } catch (err) {
        deps.toast(`Silinemedi: ${err.message}`);
      }
    }, 'tool');
    meta.append(go, remove);
    li.append(meta);
    return li;
  }

  // Vurgular | Yer imleri
  function kindSwitch(shown, counts) {
    const row = el('div', { className: 'shelf-chips nb-chips nb-kinds' });
    for (const [id, label] of [['highlights', 'Vurgular ve notlar'], ['bookmarks', 'Yer imleri']]) {
      const b = el('button', { type: 'button', textContent: `${label} · ${counts[id]}` });
      b.setAttribute('aria-checked', String(id === shown));
      b.addEventListener('click', () => {
        kind = id;
        render();
      });
      row.append(b);
    }
    return row;
  }

  // Kitaba göre grupla (en son eklenen üstte)
  function grouped(items, toItem) {
    const groups = new Map();
    for (const x of [...items].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))) {
      const key = x.novelUrl || x.chapterUrl;
      if (!groups.has(key)) groups.set(key, { title: x.novelTitle || 'Diğer', items: [] });
      groups.get(key).items.push(x);
    }
    return Array.from(groups.values()).flatMap((g) => {
      const ul = el('ul', { className: 'nb-list' });
      ul.append(...g.items.map(toItem));
      return [el('h2', { className: 'toc-group', textContent: `${g.title} · ${g.items.length}` }), ul];
    });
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
    const [all, marks] = await Promise.all([ann.getHighlights(), ann.getBookmarks()]);
    const view = kind || (all.length === 0 && marks.length ? 'bookmarks' : 'highlights');
    const q = query.trim().toLocaleLowerCase('tr');
    const shown = all
      .filter((h) => color === 'all' || h.color === color)
      .filter((h) => !onlyNotes || h.note)
      .filter((h) => !q || `${deps.glossed(h.quote, h.novelUrl, ann.itemLang(h))} ${h.note || ''}`.toLocaleLowerCase('tr').includes(q));

    const head = el('div', { className: 'library-head' });
    head.append(
      el('h1', { className: 'home-title', textContent: 'Defter' }),
      el('p', {
        className: 'home-sub',
        textContent: all.length || marks.length
          ? `${all.length} vurgu · ${all.filter((h) => h.note).length} not · ${marks.length} yer imi`
          : 'Okurken bir yeri seçip “Vurgula” ya da “Not”a dokun ya da üstteki yer imi düğmesine bas; hepsi burada toplanır.',
      }),
    );

    const kinds = kindSwitch(view, { highlights: all.length, bookmarks: marks.length });
    kinds.hidden = all.length + marks.length === 0;
    if (view === 'bookmarks') {
      const empty = el('p', { className: 'library-empty', textContent: 'Yer imi yok. Okurken üstteki yer imi düğmesine basarak koyabilirsin.' });
      root.replaceChildren(head, kinds, ...(marks.length ? grouped(marks, bookmarkItem) : [empty]));
      return;
    }

    const body = grouped(shown, item);
    if (all.length && shown.length === 0) body.push(el('p', { className: 'library-empty', textContent: 'Bu süzgeçle eşleşen vurgu yok.' }));
    root.replaceChildren(head, kinds, controls(all.length), ...body);
    if (keepFocus) {
      const input = root.querySelector('.nb-controls input');
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    }
  }

  return { render };
}
