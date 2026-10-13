// İlk açılış kurulumu: tercihleri bir kez sorar (dil, çeviri yöntemi, çevrimdışı yedek, görünüm).
// Hepsi sonra Ayarlar'dan değişir. Android geri tuşu bir önceki adıma döner.
import { DEEPL_KEY_PAGE } from '../lib/deepl.js';
import { MODEL_MB, toMlkitLang } from '../lib/mlkit.js';
import { isNativeApp } from '../lib/http.js';

const el = (tag, props = {}) => Object.assign(document.createElement(tag), props);
const svg = (paths) =>
  `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
const ICONS = {
  welcome: svg('<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>'),
  lang: svg('<path d="m5 8 6 6"/><path d="m4 14 6-6 2-3"/><path d="M2 5h12"/><path d="M7 2h1"/><path d="m22 22-5-10-5 10"/><path d="M14 18h6"/>'),
  engine: svg('<path d="M12 3l1.9 5.8H20l-4.9 3.6 1.9 5.8-5-3.6-5 3.6 1.9-5.8L4 8.8h6.1z"/>'),
  prefetch: svg('<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/>'),
  offline: svg('<path d="M2 8.8a15 15 0 0 1 20 0"/><path d="M5 12.9a10 10 0 0 1 14 0"/><path d="M8.5 16.4a5 5 0 0 1 7 0"/><path d="M12 20h.01"/>'),
  look: svg('<polyline points="4 7 4 4 20 4 20 7"/><line x1="9" x2="15" y1="20" y2="20"/><line x1="12" x2="12" y1="4" y2="20"/>'),
  done: svg('<path d="M20 6 9 17l-5-5"/>'),
};
const THEMES = [
  ['system', 'Otomatik'],
  ['light', 'Açık'],
  ['sepia', 'Sepya'],
  ['dark', 'Koyu'],
  ['black', 'Siyah'],
];

// deps: { getPrefs, update(patch), pickLanguage() → Promise, languageName(code), deepl, mlkit, toast, onDone(tryExample) }
export function createSetup(deps) {
  let dialog = null;
  let steps = [];
  let index = 0;
  let choice = {}; // { engine, offline }
  let firstRun = true;

  // Bir seçenek kartı (radyo gibi davranır)
  function optionCard({ title, text, selected, onPick }) {
    const btn = el('button', { type: 'button', className: 'setup-option' });
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-checked', String(selected));
    btn.append(el('span', { className: 'so-title', textContent: title }), el('span', { className: 'so-text', textContent: text }));
    btn.addEventListener('click', () => {
      onPick();
      render();
    });
    return btn;
  }

  function radioGroup(label, cards) {
    const group = el('div', { className: 'setup-options' });
    group.setAttribute('role', 'radiogroup');
    group.setAttribute('aria-label', label);
    group.append(...cards);
    return group;
  }

  const STEP_VIEWS = {
    welcome: () => ({
      title: 'Hoş geldin',
      body: [
        el('p', { textContent: 'Novel Çeviri, Re:Library\'deki İngilizce bölümleri senin dilinde okumanı sağlar. Çeviriler telefonunda saklanır; beğenmediğin bir kelimeyi bir kez düzeltirsin, bütün bölümlerde düzelir.' }),
        el('p', { className: 'setup-muted', textContent: 'Birkaç kısa soru soracağım. Hepsini sonra Ayarlar\'dan değiştirebilirsin.' }),
      ],
    }),

    lang: () => {
      const code = deps.getPrefs().targetLang;
      const btn = el('button', { type: 'button', className: 'lang-current setup-lang' });
      btn.append(el('span', { textContent: deps.languageName(code) }), el('span', { className: 'lang-code', textContent: code }), el('span', { ariaHidden: 'true', textContent: '›' }));
      btn.addEventListener('click', async () => {
        await deps.pickLanguage();
        render();
      });
      return {
        title: 'Hangi dilde okumak istersin?',
        body: [el('p', { className: 'setup-muted', textContent: 'Bölümler bu dile çevrilir. Değiştirmek için dokun.' }), btn],
      };
    },

    engine: () => {
      const body = [
        radioGroup('Çeviri yöntemi', [
          optionCard({
            title: 'Google Çeviri',
            text: 'Ücretsiz, hiçbir şey gerekmez. Çoğu okur için yeterli.',
            selected: choice.engine !== 'deepl',
            onPick: () => { choice.engine = 'google'; },
          }),
          optionCard({
            title: 'DeepL',
            text: 'Daha akıcı ve doğal çeviri. Ücretsiz bir DeepL API anahtarı gerekir.',
            selected: choice.engine === 'deepl',
            onPick: () => { choice.engine = 'deepl'; },
          }),
        ]),
      ];
      if (choice.engine === 'deepl') body.push(deeplKeyForm());
      return { title: 'Hangi yöntemle çevrilsin?', body };
    },

    prefetch: () => ({
      title: 'Sonraki bölümler nasıl hazırlansın?',
      body: [
        el('p', { className: 'setup-muted', textContent: 'Okurken sıradaki bölüm arka planda hazırlanır; toplu indirme de bu yöntemi kullanır.' }),
        radioGroup('Ön yükleme yöntemi', [
          optionCard({
            title: 'Google ile hazırla (önerilen)',
            text: 'DeepL kotan sadece gerçekten açtığın bölümlere harcanır. Açınca DeepL ile çevrilir.',
            selected: deps.getPrefs().prefetchEngine !== 'deepl',
            onPick: () => deps.update({ prefetchEngine: 'google' }),
          }),
          optionCard({
            title: 'DeepL ile hazırla',
            text: 'Bölüm açılınca beklemezsin, ama tek seferlik kotan okumadığın bölümlere de gider.',
            selected: deps.getPrefs().prefetchEngine === 'deepl',
            onPick: () => deps.update({ prefetchEngine: 'deepl' }),
          }),
        ]),
      ],
    }),

    offline: () => {
      const code = toMlkitLang(deps.getPrefs().targetLang);
      const body = [
        el('p', { className: 'setup-muted', textContent: 'İnternet yokken de bölümler telefonun içinde çevrilebilir. Kalitesi Google\'dan düşüktür ama okumaya yeter.' }),
      ];
      if (!code) {
        body.push(el('p', { className: 'setup-note', textContent: `Seçtiğin dil (${deps.languageName(deps.getPrefs().targetLang)}) çevrimdışı çeviride yok. Bu adımı geçebilirsin.` }));
        return { title: 'Çevrimdışı yedek', body };
      }
      body.push(
        radioGroup('Çevrimdışı yedek', [
          optionCard({
            title: 'Evet, açılsın',
            text: `Wi-Fi'a bağlanınca yaklaşık ${MODEL_MB * 2} MB indirilir (İngilizce + ${deps.languageName(code)}). Mobil veri kullanılmaz.`,
            selected: choice.offline !== false,
            onPick: () => { choice.offline = true; },
          }),
          optionCard({
            title: 'Şimdilik hayır',
            text: 'Sonra Ayarlar → Çeviri → Çevrimdışı yedek\'ten açabilirsin.',
            selected: choice.offline === false,
            onPick: () => { choice.offline = false; },
          }),
        ]),
      );
      return { title: 'İnternetsiz de çevrilsin mi?', body };
    },

    look: () => {
      const p = deps.getPrefs();
      const themes = el('div', { className: 'segmented swatches' });
      themes.setAttribute('role', 'radiogroup');
      themes.setAttribute('aria-label', 'Tema');
      for (const [value, label] of THEMES) {
        const b = el('button', { type: 'button' });
        b.setAttribute('role', 'radio');
        b.setAttribute('aria-checked', String(p.theme === value));
        b.append(el('span', { className: `sw sw-${value}` }), label);
        b.addEventListener('click', () => {
          deps.update({ theme: value });
          render();
        });
        themes.append(b);
      }
      return {
        title: 'Nasıl görünsün?',
        body: [
          el('p', { className: 'look-preview-text setup-preview', textContent: 'Fener yeniden yandığında köydeki herkes kıyıya koştu. Yaşlı balıkçı, uzun zamandır beklediği geminin döndüğünü anladı.' }),
          el('span', { className: 'setup-label', textContent: 'Tema' }),
          themes,
          el('span', { className: 'setup-label', textContent: 'Okuma şekli' }),
          radioGroup('Okuma şekli', [
            optionCard({
              title: 'Kaydırarak',
              text: 'Bölüm tek uzun sayfa; parmağınla kaydırırsın.',
              selected: p.readingMode !== 'paged',
              onPick: () => deps.update({ readingMode: 'scroll' }),
            }),
            optionCard({
              title: 'Sayfa sayfa',
              text: 'Kitap gibi; ekranın kenarına dokunarak sayfa çevirirsin.',
              selected: p.readingMode === 'paged',
              onPick: () => deps.update({ readingMode: 'paged' }),
            }),
          ]),
        ],
      };
    },

    done: () => ({
      title: 'Hazırsın',
      body: [
        el('p', { textContent: 'Re:Library\'de okuduğun bir bölümün ya da novel\'ın bağlantısını kopyala, kitaplıktaki kutuya yapıştır ve "Aç"a bas.' }),
        el('p', { className: 'setup-muted', textContent: 'Bir kelimeyi beğenmezsen basılı tutup seç ve "Değiştir"e dokun. Yardım her zaman Ayarlar → Yardım\'da.' }),
      ],
    }),
  };

  // DeepL anahtarı: gir, dene, kalan kotayı göster
  function deeplKeyForm() {
    const wrap = el('div', { className: 'setup-deepl' });
    const form = el('form', { className: 'deepl-key-row' });
    const input = el('input', { type: 'password', placeholder: 'DeepL API anahtarını yapıştır', autocomplete: 'off', spellcheck: false });
    input.setAttribute('aria-label', 'DeepL API anahtarı');
    input.setAttribute('autocapitalize', 'off');
    const save = el('button', { type: 'submit', className: 'btn btn-primary', textContent: 'Dene' });
    form.append(input, save);
    const status = el('p', { className: 'deepl-status' });
    status.setAttribute('aria-live', 'polite');
    const get = el('a', { className: 'btn btn-ghost', href: DEEPL_KEY_PAGE, target: '_blank', rel: 'noopener noreferrer', textContent: 'API anahtarı al ↗' });

    if (choice.deeplOk) {
      status.dataset.tone = 'ok';
      status.textContent = 'Anahtar kabul edildi. DeepL hazır.';
    } else if (!isNativeApp()) {
      status.textContent = 'DeepL sadece telefon uygulamasında kullanılabilir.';
    }
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const key = input.value.trim();
      if (!key) return;
      save.disabled = true;
      status.dataset.tone = '';
      status.textContent = 'Anahtar deneniyor…';
      try {
        const usage = await deps.deepl.setKey(key);
        choice.deeplOk = true;
        status.dataset.tone = 'ok';
        const left = usage ? Math.max(0, usage.limit - usage.count).toLocaleString('tr-TR') : '?';
        status.textContent = `Anahtar kabul edildi. Kalan kota: ${left} karakter.`;
        updateNav();
      } catch (err) {
        status.dataset.tone = 'error';
        status.textContent = err.reason === 'bad-key' ? 'Bu anahtar kabul edilmedi. Tam olarak kopyaladığından emin ol.' : `Denenemedi: ${err.message}`;
      } finally {
        save.disabled = false;
      }
    });
    wrap.append(
      el('p', { className: 'setup-muted', textContent: 'DeepL hesabından ücretsiz "API anahtarı" alabilirsin. Anahtar sadece bu telefonda saklanır.' }),
      form,
      status,
      get,
    );
    return wrap;
  }

  function buildSteps() {
    return [
      'welcome',
      'lang',
      'engine',
      ...(choice.engine === 'deepl' && choice.deeplOk ? ['prefetch'] : []),
      ...(isNativeApp() ? ['offline'] : []),
      'look',
      'done',
    ];
  }

  const $d = (sel) => dialog.querySelector(sel);

  // DeepL seçilip anahtar doğrulanmadıysa ilerlenmez (Google'a dönülebilir)
  function updateNav() {
    const key = steps[index];
    const last = index === steps.length - 1;
    const blocked = key === 'engine' && choice.engine === 'deepl' && !choice.deeplOk;
    $d('#setupNext').disabled = blocked;
    $d('#setupNext').textContent = last ? 'Başla' : 'İleri';
    $d('#setupBack').hidden = index === 0;
    $d('#setupExample').hidden = !last;
    $d('#setupSkip').hidden = last;
  }

  function render() {
    steps = buildSteps();
    index = Math.min(index, steps.length - 1);
    const key = steps[index];
    const view = STEP_VIEWS[key]();
    const card = el('section', { className: 'setup-card' });
    const icon = el('div', { className: 'setup-icon' });
    icon.innerHTML = ICONS[key];
    const h = el('h2', { className: 'setup-title', textContent: view.title, id: 'setupTitle' });
    card.append(icon, h, ...view.body);
    $d('.setup-content').replaceChildren(card);
    $d('.setup-bar > span').style.transform = `scaleX(${(index + 1) / steps.length})`;
    $d('.setup-count').textContent = `${index + 1} / ${steps.length}`;
    updateNav();
  }

  function go(delta) {
    index = Math.max(0, Math.min(steps.length - 1, index + delta));
    render();
    $d('.setup-content').scrollTop = 0;
    $d('.setup-title')?.focus({ preventScroll: true });
  }

  async function finish(tryExample) {
    // Seçimleri uygula: varsayılan motor ve çevrimdışı yedek
    deps.update({ defaultEngine: choice.engine === 'deepl' && choice.deeplOk ? 'deepl' : 'google' });
    const code = toMlkitLang(deps.getPrefs().targetLang);
    if (isNativeApp() && code && choice.offline !== false) {
      deps.mlkit.addLanguage(code).catch((err) => console.warn(`[Çevrimdışı] ${err.message}`));
    }
    dialog.close();
    deps.onDone(tryExample);
  }

  function create() {
    dialog = el('dialog', { className: 'setup' });
    dialog.setAttribute('aria-labelledby', 'setupTitle');
    dialog.innerHTML = `
      <div class="setup-inner">
        <div class="setup-top"><div class="setup-bar" aria-hidden="true"><span></span></div><span class="setup-count"></span></div>
        <div class="setup-content"></div>
        <div class="setup-actions">
          <button type="button" class="btn btn-ghost" id="setupBack">Geri</button>
          <span class="spacer"></span>
          <button type="button" class="btn btn-ghost" id="setupSkip">Hepsini geç</button>
          <button type="button" class="btn btn-ghost" id="setupExample" hidden>Örnekle dene</button>
          <button type="button" class="btn btn-primary" id="setupNext">İleri</button>
        </div>
      </div>`;
    // Esc / geri: bir önceki adım (kurulum yanlışlıkla kapanmasın)
    dialog.addEventListener('cancel', (e) => {
      e.preventDefault();
      back();
    });
    $d('#setupBack').addEventListener('click', () => go(-1));
    $d('#setupNext').addEventListener('click', () => (index === steps.length - 1 ? finish(false) : go(1)));
    $d('#setupExample').addEventListener('click', () => finish(true));
    // "Hepsini geç": ilk açılışta varsayılanlarla bitir (Google, çevrimdışı yedek kapalı);
    // "Kurulumu yeniden yap"ta hiçbir ayarı değiştirmeden kapat
    $d('#setupSkip').addEventListener('click', () => {
      if (!firstRun) {
        dialog.close();
        return;
      }
      choice = { engine: 'google', offline: false };
      finish(false);
    });
    document.body.append(dialog);
  }

  function back() {
    if (index > 0) go(-1);
  }

  return {
    // firstRun: false → Ayarlar'dan yeniden açıldı ("Hepsini geç" ayarlara dokunmaz)
    open({ firstRun: first = true } = {}) {
      firstRun = first;
      if (!dialog) create();
      choice = { engine: deps.getPrefs().defaultEngine === 'deepl' ? 'deepl' : 'google' };
      deps.deepl
        .getState()
        .then((s) => {
          choice.deeplOk = Boolean(s.key);
          if (dialog.open) render();
        })
        .catch(() => {});
      index = 0;
      dialog.showModal();
      render();
    },
    isOpen: () => Boolean(dialog?.open),
    back,
  };
}
