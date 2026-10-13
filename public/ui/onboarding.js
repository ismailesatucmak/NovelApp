// İlk açılışta kısa karşılama: uygulamanın nasıl çalıştığını 4 adımda anlatır.
const el = (tag, props = {}) => Object.assign(document.createElement(tag), props);

const SLIDES = [
  {
    icon: '⇢',
    title: 'Bağlantıyı yapıştır',
    body: 'Re:Library’de okuduğun bir bölümün bağlantısını yapıştır. Bölüm çekilir ve seçtiğin dile (başta Türkçe) çevrilir; novel kendiliğinden kitaplığına eklenir. Dili Aa → Çeviri dili’nden değiştirebilirsin.',
  },
  {
    icon: '✎',
    title: 'Çeviriyi sen düzelt',
    body: 'Bir kelimeyi basılı tutup seç. “Değiştir” ile karşılığını düzelt: bu değişiklik okuduğun ve okuyacağın tüm bölümlere uygulanır. Aynı çubuktan vurgulayabilir, not alabilir ya da kelime defterine ekleyebilirsin.',
  },
  {
    icon: '☰',
    title: 'Kitaplık ve çevrimdışı okuma',
    body: 'Kaldığın yer, bölüm listesi, yeni bölüm rozetleri ve raflar kitaplıkta. Bölüm listesinden sonraki bölümleri önceden indirip internetsiz okuyabilirsin. Bir paragrafa dokununca İngilizce aslı açılır.',
  },
  {
    icon: 'Aa',
    title: 'Sana göre ayarla',
    body: 'Aa düğmesinden tema, yazı tipi, sayfa sayfa okuma ve otomatik kaydırma ayarlanır. Verilerini aynı panelden yedekleyebilirsin; uygulamayı silersen yedeksiz veriler kaybolur.',
  },
];

// deps: { onDone(tryExample: boolean) }
export function createOnboarding(deps) {
  let index = 0;
  let dialog = null;

  function render() {
    const s = SLIDES[index];
    const last = index === SLIDES.length - 1;
    const body = el('div', { className: 'ob-body' });
    body.append(
      el('div', { className: 'ob-icon', textContent: s.icon, ariaHidden: 'true' }),
      el('h2', { className: 'ob-title', textContent: s.title }),
      el('p', { className: 'ob-text', textContent: s.body }),
    );
    const dots = el('div', { className: 'ob-dots', ariaHidden: 'true' });
    SLIDES.forEach((_, i) => dots.append(el('span', { className: i === index ? 'is-on' : '' })));

    const actions = el('div', { className: 'dialog-actions' });
    const skip = el('button', { type: 'button', className: 'btn btn-ghost', textContent: last ? 'Örnekle dene' : 'Geç' });
    skip.addEventListener('click', () => close(last));
    const next = el('button', { type: 'button', className: 'btn btn-primary', textContent: last ? 'Başla' : 'İleri' });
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
        dialog.setAttribute('aria-label', 'Hoş geldin');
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
