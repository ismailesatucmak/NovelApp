// Ayarlar → Çeviri → DeepL: anahtar girme/silme, kalan kota ve "≈ kaç bölüm" gösterimi.
import { DEEPL_KEY_PAGE } from '../lib/deepl.js';
import { isNativeApp } from '../lib/http.js';
import { askConfirm } from './confirm.js';

const $ = (sel) => document.querySelector(sel);
const fmt = (n) => new Intl.NumberFormat('tr-TR').format(n);

// Kalan kota ve yaklaşık bölüm sayısı (ortalama bölüm uzunluğuna göre)
export function quotaText(usage, chapterChars) {
  const left = Math.max(0, usage.limit - usage.count);
  const chapters = chapterChars > 0 ? Math.floor(left / chapterChars) : 0;
  return { left, chapters, ratio: usage.limit ? left / usage.limit : 0 };
}

// deepl: backend.deepl ({ setKey, usage, getState }); averageChars: () → Promise<number>
// onChange(hasKey): anahtar eklenince/silinince (özet ve ön yükleme ayarı güncellensin)
export function createDeepLSettings({ deepl, averageChars, onChange }) {
  const status = $('#deeplStatus');
  const input = $('#deeplKey');
  const save = $('#deeplSave');
  const remove = $('#deeplRemove');
  $('#deeplGetKey').href = DEEPL_KEY_PAGE;

  const say = (html, tone = '') => {
    status.dataset.tone = tone;
    status.innerHTML = html;
  };

  // live: DeepL'den az önce mi alındı, yoksa telefonda kayıtlı son bilgi mi
  async function renderUsage(usage, state, live = false) {
    if (state.exhausted) {
      say('Kotan bitti. Çeviriler Google ile devam ediyor; yeni anahtar girersen DeepL tekrar kullanılır.', 'error');
      return;
    }
    if (!usage) {
      say('Anahtar kayıtlı. Kalan kota şu an alınamadı (internet yok olabilir).');
      return;
    }
    const q = quotaText(usage, await averageChars());
    const when = live ? 'DeepL hesabından az önce alındı' : `Son bilgi: ${new Date(usage.at).toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' })}`;
    say(
      `Kalan: <strong>${fmt(q.left)}</strong> karakter (≈ ${fmt(q.chapters)} bölüm)` +
        `<span class="quota-bar" aria-hidden="true"><span style="width:${Math.round(q.ratio * 100)}%"></span></span>` +
        `<span class="quota-meta">Kullanılan ${fmt(usage.count)} / ${fmt(usage.limit)} · ${when}</span>`,
      'ok',
    );
  }

  // Ayarlar sayfası açıldıkça çağrılır: kayıtlı durumu gösterir, internet varsa kotayı tazeler
  async function refresh() {
    if (!isNativeApp()) {
      say('DeepL sadece telefon uygulamasında kullanılabilir.');
      input.disabled = true;
      save.disabled = true;
      return;
    }
    const state = await deepl.getState();
    const hasKey = Boolean(state.key);
    remove.hidden = !hasKey;
    input.placeholder = hasKey ? `Kayıtlı anahtar: ••••${state.key.slice(-6)}` : 'DeepL API anahtarını yapıştır';
    if (!hasKey) {
      say('');
      return;
    }
    await renderUsage(state.usage, state);
    try {
      await renderUsage(await deepl.usage(), await deepl.getState(), true);
    } catch { /* çevrimdışı: kayıtlı değer gösterilmeye devam eder */ }
  }

  $('#deeplForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const key = input.value.trim();
    if (!key) return;
    save.disabled = true;
    say('Anahtar deneniyor…');
    try {
      const usage = await deepl.setKey(key);
      input.value = '';
      await refresh();
      if (usage) onChange(true);
    } catch (err) {
      const msg = err.reason === 'bad-key'
        ? 'Bu anahtar kabul edilmedi. DeepL hesabındaki anahtarı tam olarak kopyaladığından emin ol.'
        : err.reason === 'network'
          ? 'DeepL\'e bağlanılamadı. İnternet bağlantını kontrol et.'
          : `Anahtar denenemedi: ${err.message}`;
      say(msg, 'error');
    } finally {
      save.disabled = false;
    }
  });

  remove.addEventListener('click', async () => {
    const yes = await askConfirm({
      title: 'DeepL anahtarı silinsin mi?',
      message: 'Anahtar bu telefondan silinir. DeepL ile çevrilmiş bölümler silinmez.',
      ok: 'Sil',
      danger: true,
    });
    if (!yes) return;
    await deepl.setKey('');
    await refresh();
    onChange(false);
  });

  return { refresh };
}
