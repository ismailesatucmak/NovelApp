// O7: Sayfalı okuma. Bölüm CSS sütunlarıyla ekran boyunda sayfalara bölünür; okuyucu kutusu yatay kaydırılarak
// sayfa çevrilir. Kenarlara dokunma ya da parmakla kaydırma sayfa değiştirir; son sayfadan sonra sonraki bölüme geçilir.

const EDGE_ZONE = 0.3; // ekranın sol/sağ %30'u sayfa çevirir, ortası paragraf aslını açar
const SWIPE_PX = 50;
const PAGE_GAP_PX = 48;
const BOTTOM_RESERVE_PX = 56; // sayfa altında ilerleme rozeti için boşluk

// deps: { readerEl, onTurn, onEdge(direction: 'next' | 'prev') }
export function createPager({ readerEl, onTurn, onEdge }) {
  let enabled = false;
  let stride = 1;
  let touch = null;

  function ensureEndMark() {
    if (readerEl.querySelector('.end-mark')) return;
    const end = document.createElement('div');
    end.className = 'end-mark';
    end.textContent = 'Bölüm sonu · sonraki bölüm için sağa dokun';
    readerEl.append(end);
  }

  function layout() {
    if (!enabled) return;
    const top = document.querySelector('.topbar').getBoundingClientRect().bottom;
    const height = Math.max(240, Math.floor(window.innerHeight - top - BOTTOM_RESERVE_PX));
    readerEl.style.setProperty('--page-h', `${height}px`);
    readerEl.style.setProperty('--page-gap', `${PAGE_GAP_PX}px`);
    readerEl.style.removeProperty('--page-w');
    const width = readerEl.clientWidth;
    readerEl.style.setProperty('--page-w', `${width}px`);
    stride = width + PAGE_GAP_PX;
    ensureEndMark();
  }

  const pages = () => Math.max(1, Math.round((readerEl.scrollWidth + PAGE_GAP_PX) / stride));
  const page = () => Math.min(pages() - 1, Math.round(readerEl.scrollLeft / stride));

  function goToPage(n) {
    const target = Math.max(0, Math.min(pages() - 1, n));
    readerEl.scrollLeft = target * stride;
    onTurn();
  }

  function next() {
    if (page() >= pages() - 1) onEdge('next');
    else goToPage(page() + 1);
  }
  function prev() {
    if (page() <= 0) onEdge('prev');
    else goToPage(page() - 1);
  }

  readerEl.addEventListener('touchstart', (e) => {
    if (enabled && e.touches.length === 1) touch = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  }, { passive: true });
  readerEl.addEventListener('touchend', (e) => {
    if (!enabled || !touch) return;
    const dx = e.changedTouches[0].clientX - touch.x;
    const dy = e.changedTouches[0].clientY - touch.y;
    touch = null;
    if (Math.abs(dx) < SWIPE_PX || Math.abs(dx) < Math.abs(dy) || String(document.getSelection()).trim()) return;
    e.preventDefault(); // kaydırma hareketi ardından gelen dokunmayı tetiklemesin
    if (dx < 0) next();
    else prev();
  });

  return {
    isEnabled: () => enabled,
    page,
    pages,
    goToPage,
    next,
    prev,
    pageOfRect(rect) {
      const left = readerEl.getBoundingClientRect().left;
      return Math.max(0, Math.floor((rect.left - left + readerEl.scrollLeft + 1) / stride));
    },
    // Kenar bölgesine dokunulduysa sayfayı çevirir ve true döner
    handleTap(e) {
      if (!enabled) return false;
      const x = e.clientX / window.innerWidth;
      if (x < EDGE_ZONE) prev();
      else if (x > 1 - EDGE_ZONE) next();
      else return false;
      return true;
    },
    enable() {
      enabled = true;
      document.body.classList.add('paged');
      layout();
    },
    disable() {
      enabled = false;
      document.body.classList.remove('paged');
      readerEl.querySelector('.end-mark')?.remove();
      readerEl.scrollLeft = 0;
    },
    layout,
  };
}
