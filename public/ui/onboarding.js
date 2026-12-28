// "Nasıl kullanılır?": Ayarlar → Yardım'dan açılan kısa, adım adım anlatım.
const el = (tag, props = {}) => Object.assign(document.createElement(tag), props);
const svg = (paths) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;

const SLIDES = [
  {
    icon: svg('<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>'),
    title: 'Kitap ya da bölüm aç',
    body: `Telefonundaki kitapları (EPUB, PDF, TXT) ve çizgi romanları (CBZ) Kitaplık'taki "Dosya seç" düğmesiyle ekle ya da dosyaya dokunup "Novel Çeviri" ile aç. Web novel için Re:Library'de bir bölümün bağlantısını kopyala, Kitaplık'taki Novel'lar bölümünde kutuya yapıştır.`,
  },
  {
    icon: svg('<path d="M12 20h9"/><path d="M16.4 3.6a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4z"/>'),
    title: 'Kelimeyi düzelt',
    body: `Beğenmediğin bir kelimeyi basılı tutup seç, "Değiştir"e dokun ve yeni karşılığını yaz. Bu düzeltme o novel'ın bütün bölümlerinde geçerli olur. Aynı yerden kelimenin anlamına bakabilir ya da oradan itibaren dinleyebilirsin.`,
  },
  {
    icon: svg('<path d="m9 11-6 6v3h9l3-3"/><path d="m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4"/>'),
    title: 'Not al, kelime biriktir',
    body: `Seçtiğin yeri vurgulayabilir, not ekleyebilir ya da kelime defterine atabilirsin. Üstteki yer imi düğmesi okuduğun yeri işaretler. Hepsini Defter ve Kelimeler sekmelerinde bulursun.`,
  },
  {
    icon: svg('<path d="m5 8 6 6"/><path d="m4 14 6-6 2-3"/><path d="M2 5h12"/><path d="M7 2h1"/><path d="m22 22-5-10-5 10"/><path d="M14 18h6"/>'),
    title: 'İngilizcesine bak',
    body: `Bir paragrafa dokununca İngilizce aslı hemen altında açılır. Tüm paragrafların aslını görmek için üstteki EN düğmesine bas.`,
  },
  {
    icon: svg('<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/>'),
    title: 'İnternetsiz oku',
    body: `Bölüm listesinden sonraki bölümleri internet varken önceden indir; indirdiklerini internet olmadan okursun.`,
  },
  {
    icon: svg('<path d="M12.2 2h-.4a2 2 0 0 0-2 2v.2a2 2 0 0 1-1 1.7l-.4.3a2 2 0 0 1-2 0l-.2-.1a2 2 0 0 0-2.7.7l-.2.4a2 2 0 0 0 .7 2.7l.2.1a2 2 0 0 1 1 1.7v.5a2 2 0 0 1-1 1.7l-.2.1a2 2 0 0 0-.7 2.7l.2.4a2 2 0 0 0 2.7.7l.2-.1a2 2 0 0 1 2 0l.4.3a2 2 0 0 1 1 1.7v.2a2 2 0 0 0 2 2h.4a2 2 0 0 0 2-2v-.2a2 2 0 0 1 1-1.7l.4-.3a2 2 0 0 1 2 0l.2.1a2 2 0 0 0 2.7-.7l.2-.4a2 2 0 0 0-.7-2.7l-.2-.1a2 2 0 0 1-1-1.7v-.5a2 2 0 0 1 1-1.7l.2-.1a2 2 0 0 0 .7-2.7l-.2-.4a2 2 0 0 0-2.7-.7l-.2.1a2 2 0 0 1-2 0l-.4-.3a2 2 0 0 1-1-1.7V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>'),
    title: 'Ayarlar',
    body: `Dişli düğmesinden dil, çeviri yöntemi (Google ya da DeepL), tema, yazı ve okuma şekli değişir. Verilerini Ayarlar → Verilerim'den yedekle: uygulamayı silersen yedeklenmemiş veriler gider.`,
  },
];

// deps: { onDone() }
export function createOnboarding(deps) {
  let index = 0;
  let dialog = null;

  function render() {
    const s = SLIDES[index];
    const last = index === SLIDES.length - 1;
    const body = el('div', { className: 'ob-body' });
    body.append(
      Object.assign(el('div', { className: 'ob-icon' }), { innerHTML: s.icon }),
      el('h2', { className: 'ob-title', textContent: s.title }),
      el('p', { className: 'ob-text', textContent: s.body }),
    );
    const dots = el('div', { className: 'ob-dots', ariaHidden: 'true' });
    SLIDES.forEach((_, i) => dots.append(el('span', { className: i === index ? 'is-on' : '' })));

    const actions = el('div', { className: 'dialog-actions' });
    const skip = el('button', { type: 'button', className: 'btn btn-ghost', textContent: 'Kapat' });
    skip.hidden = last;
    skip.addEventListener('click', () => close(false));
    const next = el('button', { type: 'button', className: 'btn btn-primary', textContent: last ? 'Tamam' : 'İleri' });
    next.addEventListener('click', () => {
      if (last) return close(false);
      index++;
      render();
    });
    const prev = el('button', { type: 'button', className: 'btn btn-ghost', textContent: 'Geri' });
    prev.hidden = index === 0;
    prev.addEventListener('click', () => {
      index--;
      render();
    });
    actions.append(prev, el('span', { className: 'spacer' }), skip, next);

    dialog.querySelector('.ob-wrap').replaceChildren(dots, body, actions);
    next.focus();
  }

  function close(tryExample) {
    dialog.close();
    deps.onDone(tryExample);
  }

  return {
    open() {
      if (!dialog) {
        dialog = el('dialog', { className: 'dialog onboarding' });
        dialog.setAttribute('aria-label', 'Nasıl kullanılır?');
        dialog.append(el('div', { className: 'ob-wrap dialog-body' }));
        // Esc ile kapatmak da "tamam" sayılır
        dialog.addEventListener('cancel', () => deps.onDone(false));
        document.body.append(dialog);
      }
      index = 0;
      dialog.showModal();
      render(); // showModal ilk düğmeye odaklanır; render sonra "İleri"ye odaklasın
    },
  };
}
