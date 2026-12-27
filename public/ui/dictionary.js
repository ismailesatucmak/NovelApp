// "Anlamı" penceresi: seçilen kelimenin sözlük karşılığı
import { lookUp, shortMeaning, cleanWord } from '../lib/dictionary.js';

const $ = (sel) => document.querySelector(sel);
const el = (tag, props = {}) => Object.assign(document.createElement(tag), props);

function groupNodes({ label, items }) {
  const list = el('ol', { className: 'dic-items' });
  list.append(...items.map((text) => el('li', { textContent: text })));
  return [label ? el('h3', { className: 'dic-pos', textContent: label }) : null, list].filter(Boolean);
}

function entryNodes(entry) {
  const nodes = [];
  if (entry.isGuess) nodes.push(el('p', { className: 'hint', textContent: `“${entry.word}” sözlükte yok; en yakın sözcük “${entry.root}” gösteriliyor.` }));
  else if (entry.root) nodes.push(el('p', { className: 'hint', textContent: `Asıl sözcük: ${entry.root}` }));
  if (entry.translation) nodes.push(el('p', { className: 'dic-translation', textContent: entry.translation }));
  nodes.push(...entry.groups.flatMap(groupNodes));
  if (entry.definitions.length) nodes.push(el('h3', { className: 'dic-section', textContent: 'Kendi dilinde tanımı' }), ...entry.definitions.flatMap(groupNodes));
  return nodes;
}

function sourceNodes({ label, url }) {
  if (!url) return [`Kaynak: ${label}`];
  return ['Kaynak: ', el('a', { href: url, target: '_blank', rel: 'noopener noreferrer', textContent: label })];
}

// deps: { saveWord(word, meaning, context), toast, onOpen }
export function createDictionary(deps) {
  const dialog = $('#dicDialog');
  const input = $('#dicWord');
  let current = null; // { from, to, context }
  let entry = null;
  let token = 0;

  function show(nodes) {
    $('#dicBody').replaceChildren(...nodes);
    $('#dicSource').replaceChildren(...(entry ? sourceNodes(entry.source) : []));
    $('#dicSave').disabled = !entry;
  }

  async function search(text) {
    const mine = ++token;
    entry = null;
    show([el('p', { className: 'hint', textContent: 'Aranıyor…' })]);
    try {
      const found = await lookUp(text, current);
      if (mine !== token) return;
      entry = found;
      show(found ? entryNodes(found) : [el('p', { textContent: 'Bu kelime sözlükte bulunamadı. Yukarıda kök halini yazıp yeniden arayabilirsin.' })]);
    } catch (err) {
      if (mine !== token) return;
      if (!err.isUserError) console.warn('[sözlük]', err.message);
      show([el('p', { textContent: err.isUserError ? err.message : 'Sözlük beklenmeyen bir yanıt verdi. Biraz sonra yeniden dene.' })]);
    }
  }

  $('#dicForm').addEventListener('submit', (e) => {
    e.preventDefault();
    input.blur();
    if (input.value.trim()) search(input.value);
  });
  $('#dicClose').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => { token += 1; });
  $('#dicSave').addEventListener('click', async () => {
    if (!entry) return;
    try {
      await deps.saveWord(entry.word, shortMeaning(entry), current.context);
      dialog.close();
      deps.toast(`“${entry.word}” anlamıyla kelime defterine eklendi`);
    } catch (err) {
      deps.toast(err.message);
    }
  });

  return {
    // context: kelimenin geçtiği cümle ve yer (Kelimeler sayfası için)
    open({ text, from, to, context }) {
      deps.onOpen();
      current = { from, to, context };
      input.value = cleanWord(text, from);
      dialog.showModal();
      dialog.scrollTop = 0;
      search(text);
    },
  };
}
