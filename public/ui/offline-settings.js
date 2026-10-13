// Ayarlar → Çeviri → Çevrimdışı yedek: yedek dilleri seç, model durumunu gör (Hazır / İniyor / Wi-Fi bekleniyor), sil.
import { MLKIT_LANGS, toMlkitLang } from '../lib/mlkit.js';
import { isNativeApp } from '../lib/http.js';
import { askConfirm } from './confirm.js';

const $ = (sel) => document.querySelector(sel);
const mb = (bytes) => `${Math.round(bytes / (1024 * 1024))} MB`;
const el = (tag, props = {}) => Object.assign(document.createElement(tag), props);

const STATUS_TEXT = {
  ready: 'Hazır',
  downloading: 'İniyor…',
  'waiting-wifi': 'Wi-Fi bekleniyor…',
  failed: 'İnemedi; tekrar denenecek',
};

// mlkit: backend.mlkit; name(code): dilin kendi adı; getTargetLang(): seçili çeviri dili; toast(text)
export function createOfflineSettings({ mlkit, name, getTargetLang, toast }) {
  const card = $('#offlineSetting');
  card.hidden = !isNativeApp();

  async function render() {
    if (card.hidden) return;
    const wanted = await mlkit.getWanted();
    const rows = await Promise.all(
      wanted.map(async (code) => {
        const status = await mlkit.status(code);
        const bytes = status === 'ready' ? await mlkit.size(code) : null;
        const li = el('li');
        const label = el('span', { className: 'ol-status', textContent: bytes ? `${STATUS_TEXT[status]} · ${mb(bytes)}` : STATUS_TEXT[status] });
        label.dataset.status = status;
        const remove = el('button', { type: 'button', className: 'chip-btn', textContent: 'Sil' });
        remove.setAttribute('aria-label', `${name(code)} yedeğini sil`);
        remove.addEventListener('click', async () => {
          const yes = await askConfirm({
            title: `${name(code)} silinsin mi?`,
            message: bytes ? `Çevrimdışı yedek silinir ve ${mb(bytes)} yer açılır.` : 'Çevrimdışı yedek silinir.',
            ok: 'Sil',
            danger: true,
          });
          if (!yes) return;
          await mlkit.removeLanguage(code);
          render();
        });
        li.append(el('span', { className: 'ol-name', textContent: name(code) }), label, remove);
        return li;
      }),
    );
    $('#offlineLangs').replaceChildren(...rows);

    // Eklenebilecek diller: seçili çeviri dili önde, diğerleri ada göre
    const target = toMlkitLang(getTargetLang());
    const options = MLKIT_LANGS.filter((c) => c !== 'en' && !wanted.includes(c))
      .map((code) => ({ code, label: name(code) }))
      .sort((a, b) => (a.code === target ? -1 : b.code === target ? 1 : a.label.localeCompare(b.label, 'tr')));
    $('#offlineAdd').replaceChildren(...options.map((o) => el('option', { value: o.code, textContent: o.label })));
    $('#offlineAddBtn').disabled = options.length === 0;
  }

  $('#offlineAddBtn').addEventListener('click', async () => {
    const code = $('#offlineAdd').value;
    if (!code) return;
    const ready = await mlkit.addLanguage(code);
    toast(ready ? `Çevrimdışı çeviri hazır: ${name(code)}` : `${name(code)} yedeği Wi-Fi'da indirilecek`);
    render();
  });

  // İndirme bitince haber ver; ayarlar açıksa listeyi tazele
  mlkit.onChange((event) => {
    if (event.done && event.code !== 'en') toast(`Çevrimdışı çeviri hazır: ${name(event.code)}`);
    render();
  });

  return { refresh: render };
}
