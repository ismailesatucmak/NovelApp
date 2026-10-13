// "İstediğin dile çevir": Google'ın desteklediği tüm dillerden çeviri dili seçimi.
// Diller kendi adlarıyla gösterilir (Deutsch, 日本語…); arama yerel ad, İngilizce ad ya da kodla yapılır.
import * as db from '../lib/db.js';
import { loadLanguages, languageName, filterLanguages, FALLBACK_LANGUAGES } from '../lib/i18n.js';
import { toDeeplLang } from '../lib/deepl.js';

const $ = (sel) => document.querySelector(sel);
const el = (tag, props = {}) => Object.assign(document.createElement(tag), props);
const MAX_RECENT = 6;

// deps: { getPrefs, onChange(lang), stopAutoScroll, getDeepLLangs() → Promise<string[]> (anahtar yoksa []) }
export function createLanguagePicker(deps) {
  let list = FALLBACK_LANGUAGES;
  let deeplLangs = [];
  // DeepL anahtarı varsa DeepL'in de çevirebildiği diller işaretlenir (kaynak dil İngilizce hariç)
  const deeplSupports = (code) => !/^en(-|$)/.test(code) && Boolean(toDeeplLang(code, deeplLangs));

  function renderCurrent() {
    const code = deps.getPrefs().targetLang;
    $('#langName').textContent = languageName(list, code);
    $('#langCode').textContent = code;
  }

  function option(code, english, current) {
    const btn = el('button', { type: 'button' });
    btn.setAttribute('aria-current', String(code === current));
    btn.append(el('span', { className: 'lang-native', textContent: languageName(list, code) }));
    btn.append(el('span', { className: 'lang-en', textContent: english && english !== languageName(list, code) ? `${english} · ${code}` : code }));
    if (deeplSupports(code)) btn.append(el('span', { className: 'lang-deepl', textContent: 'DeepL' }));
    btn.addEventListener('click', () => choose(code));
    const li = el('li');
    li.append(btn);
    return li;
  }

  function renderList() {
    const current = deps.getPrefs().targetLang;
    const query = $('#langSearch').value;
    const matches = filterLanguages(list, query);
    const nodes = [];
    if (!query.trim()) {
      const recent = [current, ...deps.getPrefs().recentLangs.filter((c) => c !== current)].filter((c) => list[c] || c === current).slice(0, MAX_RECENT);
      nodes.push(el('li', { className: 'lang-section', textContent: 'Son kullanılanlar' }));
      nodes.push(...recent.map((c) => option(c, list[c], current)));
      nodes.push(el('li', { className: 'lang-section', textContent: `Tüm diller · ${matches.length}` }));
    }
    nodes.push(...matches.map((l) => option(l.code, l.english, current)));
    if (matches.length === 0) nodes.push(el('li', { className: 'empty', textContent: 'Eşleşen dil yok.' }));
    $('#langList').replaceChildren(...nodes);
  }

  function choose(code) {
    const prefs = deps.getPrefs();
    // Önce kaydet, sonra kapat: kapanmayı bekleyen (kurulum sihirbazı) yeni dili görsün
    if (code !== prefs.targetLang) deps.onChange(code, [code, ...prefs.recentLangs.filter((c) => c !== code)].slice(0, MAX_RECENT));
    $('#langDialog').close();
  }

  async function open() {
    deps.stopAutoScroll();
    $('#langSearch').value = '';
    $('#langHint').textContent = 'Bölümler bu dile çevrilir. Daha önce çevrilmiş diller cihazda kalır; geri döndüğünde tekrar çevrilmez.';
    renderList();
    $('#langDialog').showModal();
    deeplLangs = await deps.getDeepLLangs().catch(() => []);
    list = await loadLanguages(db);
    if (list === FALLBACK_LANGUAGES) $('#langHint').textContent = 'İnternet olmadığı için kısa liste gösteriliyor.';
    renderList();
    renderCurrent();
  }

  $('#langBtn').addEventListener('click', open);
  $('#langClose').addEventListener('click', () => $('#langDialog').close());
  $('#langSearch').addEventListener('input', renderList);

  // Açılışta cihazdaki listeyi yükle (yoksa arka planda Google'dan)
  loadLanguages(db)
    .then((l) => {
      list = l;
      renderCurrent();
    })
    .catch(() => {});
  renderCurrent();

  // Kurulum sihirbazı için: seçici kapanınca biten söz
  const pick = () => {
    const closed = new Promise((resolve) => $('#langDialog').addEventListener('close', resolve, { once: true }));
    open();
    return closed;
  };

  return { refresh: renderCurrent, name: (code) => languageName(list, code), pick };
}
