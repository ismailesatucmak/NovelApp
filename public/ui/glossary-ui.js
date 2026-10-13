// Sözlük arayüzü: çeviri değiştirme penceresi ve sözlük paneli.
import * as backend from '../lib/backend.js';
import { countMatches } from '../lib/glossary.js';
import { saveVocab } from '../lib/annotations.js';

const $ = (sel) => document.querySelector(sel);
const el = (tag, props = {}) => Object.assign(document.createElement(tag), props);

// ctx: { state, toast, rerenderChapter, stopAutoScroll, currentNovel }
export function createGlossaryUi(ctx) {
  const { state } = ctx;
  let editingId = null;
  let editingNovel = null;
  let editingContext = null; // seçimden açıldıysa kelimenin geçtiği cümle (kelime defteri için)

  async function refresh() {
    state.glossary = await backend.getGlossary();
    $('#glossaryCount').textContent = String(state.glossary.length);
    ctx.rerenderChapter();
    renderList();
  }

  function chapterTexts() {
    if (!state.chapter) return [];
    return [state.chapter.titleTr, ...state.chapter.blocks.filter((b) => b.type === 'p').map((b) => b.tr)];
  }

  function updateHint() {
    const from = $('#termFrom').value.trim();
    const hint = $('#termHint');
    if (!from || !state.chapter) {
      hint.textContent = '';
      return;
    }
    const n = countMatches(chapterTexts(), { from, matchSuffix: $('#termSuffix').checked }, state.prefs.targetLang);
    hint.textContent = n > 0
      ? `Bu bölümde ${n} yerde değişecek. Diğer bölümlere de uygulanır.`
      : 'Bu bölümün ham çevirisinde bu ifade bulunamadı (önceden değiştirilmiş olabilir).';
  }

  function open({ entry = null, from = '', context = null } = {}) {
    ctx.stopAutoScroll();
    editingId = entry?.id || null;
    editingContext = entry ? null : context;
    $('#termDialogTitle').textContent = entry ? 'Sözlük girdisini düzenle' : 'Çeviriyi değiştir';
    $('#termFrom').value = entry?.from ?? from;
    $('#termTo').value = entry?.to ?? '';
    $('#termSuffix').checked = entry?.matchSuffix ?? false;
    // Yeni girdiler okunan novel'a özel başlar (isimler genelde novel'a özgüdür); düzenlemede mevcut kapsam korunur
    editingNovel = entry?.novelUrl ? { url: entry.novelUrl, title: entry.novelTitle } : ctx.currentNovel();
    $('#termScopeRow').hidden = !editingNovel?.url;
    $('#termScope').checked = entry ? Boolean(entry.novelUrl) : Boolean(editingNovel?.url);
    $('#termScopeName').textContent = editingNovel?.title ? `(${editingNovel.title})` : '';
    $('#termDelete').hidden = !entry;
    $('#termError').hidden = true;
    updateHint();
    $('#termDialog').showModal();
    (entry || from ? $('#termTo') : $('#termFrom')).focus();
  }

  async function save(e) {
    e.preventDefault();
    const scoped = $('#termScope').checked;
    const payload = {
      id: editingId || undefined,
      from: $('#termFrom').value.trim(),
      to: $('#termTo').value.trim(),
      matchSuffix: $('#termSuffix').checked,
      novelUrl: scoped ? editingNovel?.url || null : null,
      novelTitle: scoped ? editingNovel?.title || null : null,
      lang: editingId ? state.glossary.find((g) => g.id === editingId)?.lang || 'tr' : state.prefs.targetLang,
    };
    try {
      await backend.saveGlossaryEntry(payload);
      // Okurken seçilip değiştirilen ifade, geçtiği cümleyle kelime defterine de eklenir
      if (editingContext) {
        await saveVocab({ ...editingContext, term: payload.to, note: `Çeviride “${payload.from}” yazıyordu` });
        ctx.onVocabChanged?.();
      }
      $('#termDialog').close();
      await refresh();
      ctx.toast(`“${payload.from}” → “${payload.to}” kaydedildi`);
    } catch (err) {
      $('#termError').textContent = err.message;
      $('#termError').hidden = false;
    }
  }

  async function remove(id) {
    try {
      await backend.deleteGlossaryEntry(id);
      await refresh();
      ctx.toast('Girdi silindi');
    } catch (err) {
      ctx.toast(err.message);
    }
  }

  function renderList() {
    const q = $('#glossarySearch').value.trim().toLocaleLowerCase('tr');
    const items = state.glossary
      .filter((g) => !q || `${g.from} ${g.to}`.toLocaleLowerCase('tr').includes(q))
      .sort((a, b) => a.from.localeCompare(b.from, 'tr'));
    if (items.length === 0) {
      const empty = el('li', {
        className: 'empty',
        textContent: state.glossary.length
          ? 'Aramayla eşleşen girdi yok.'
          : 'Henüz girdi yok. Okurken bir kelimeyi seç ve “Değiştir”e dokun.',
      });
      $('#glossaryList').replaceChildren(empty);
      return;
    }
    $('#glossaryList').replaceChildren(...items.map((g) => {
      const pair = el('div', { className: 'g-pair' });
      pair.append(
        el('span', { className: 'g-from', textContent: g.from }),
        el('span', { className: 'g-arrow', textContent: '→' }),
        el('span', { className: 'g-to', textContent: g.to }),
      );
      const meta = el('div', {
        className: 'g-meta',
        textContent: `${g.matchSuffix ? 'ekli halleri de' : 'tam kelime'} · ${g.novelUrl ? g.novelTitle || 'bir novel' : 'genel'} · ${(g.lang || 'tr').toUpperCase()}`,
      });
      const edit = el('button', { type: 'button', className: 'tool', textContent: 'Düzenle' });
      edit.addEventListener('click', () => open({ entry: g }));
      const del = el('button', { type: 'button', className: 'tool', textContent: 'Sil' });
      del.addEventListener('click', () => {
        if (del.classList.contains('confirm')) return remove(g.id);
        del.classList.add('confirm');
        del.textContent = 'Emin misin?';
        setTimeout(() => {
          del.classList.remove('confirm');
          del.textContent = 'Sil';
        }, 3000);
      });
      const actions = el('div', { className: 'g-actions' });
      actions.append(edit, del);
      const li = el('li');
      li.append(pair, actions, meta);
      return li;
    }));
  }

  function togglePanel(show) {
    if (show) ctx.stopAutoScroll();
    $('#glossaryPanel').hidden = !show;
    $('#scrim').hidden = !show;
    if (show) {
      renderList();
      $('#glossarySearch').focus();
    }
  }

  $('#termForm').addEventListener('submit', save);
  $('#termCancel').addEventListener('click', () => $('#termDialog').close());
  $('#termDelete').addEventListener('click', async () => {
    const id = editingId;
    $('#termDialog').close();
    if (id) await remove(id);
  });
  $('#termFrom').addEventListener('input', updateHint);
  $('#termSuffix').addEventListener('change', updateHint);
  $('#glossaryBtn').addEventListener('click', () => togglePanel(true));
  $('#glossaryClose').addEventListener('click', () => togglePanel(false));
  $('#scrim').addEventListener('click', () => togglePanel(false));
  $('#glossarySearch').addEventListener('input', renderList);
  $('#glossaryAdd').addEventListener('click', () => open());

  return { refresh, open, togglePanel, isDialogOpen: () => $('#termDialog').open };
}
