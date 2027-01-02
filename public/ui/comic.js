// Çizgi roman okuma ekranı: sayfa sayfa (soldan sağa ya da manga gibi sağdan sola) ve uzun şerit.
// Bellekte sadece görünen sayfa ve komşuları açık tutulur; yüzlerce sayfalık dosyada da telefon zorlanmaz.
import { createGestures } from './comic-gestures.js';

const $ = (sel) => document.querySelector(sel);
const el = (tag, props = {}) => Object.assign(document.createElement(tag), props);
const FALLBACK_RATIO = 1.45; // boyu okunamayan sayfa için boy/en
const SAVE_DELAY_MS = 500;
const SCREEN_SHARE = 0.85; // şeritte ses tuşu ekranın bu kadarını ilerletir
const READ_LINE = 0.4; // şeritte ekranın bu yüksekliğindeki sayfa "okunan sayfa"dır
const MAX_STRIP_ZOOM = 3;

// Sayfalı okumada açık tutulacak sayfalar: bulunulan, bir önceki ve iki sonraki
export const pagesToKeep = (page, total) => [page, page + 1, page - 1, page + 2].filter((i) => i >= 0 && i < total);
// Bitmiş ya da hiç açılmamış bölüm baştan başlar
export function startPage(saved, total, target = null) {
  if (target) return Math.min(total - 1, Math.max(0, target.bi));
  return saved && saved.pct < 0.99 && Number.isInteger(saved.bi) ? Math.min(total - 1, Math.max(0, saved.bi)) : 0;
}

// deps: { loadImage(src, { isWanted }) → Blob | null | undefined (artık istenmiyor), savePosition(url, pos), saveView(eser adresi, görünüm), onRead(url, pos, info),
//         canRetry(src): sayfa internetten mi geliyor, onLeave(), onChapter(yön): başka bölüm yoksa false, onChange(): sayfa ya da pencere değişti, toast }
export function createComic({ loadImage, canRetry = () => false, savePosition, saveView, onRead, onLeave, onChapter, onChange, toast }) {
  const view = $('#comicView');
  const stage = $('#comicStage');
  const track = $('#comicTrack');
  const slider = $('#comicSlider');
  let chapter = null;
  let slots = []; // [{ el, img, src, url, w, h }]
  let page = 0;
  let look = { mode: 'paged', isRtl: false };
  let saveTimer = null;
  let observer = null;
  let stripZoom = 1;
  let isJump = true; // sıradaki bildirim okuma değil, bir yere gitme

  const isOpen = () => !view.hidden;
  const isPaged = () => look.mode === 'paged';
  const visualSign = () => (look.isRtl ? -1 : 1);

  // ---------- Sayfa resimleri ----------
  async function load(slot) {
    if (slot.url) return;
    slot.isWanted = true;
    slot.el.classList.add('is-loading');
    if (slot.isLoading) return;
    slot.isLoading = true;
    // PDF sayfası sırayla çizilir: sırası gelene kadar uzaklaşılan sayfa hiç çizilmez (undefined döner)
    const blob = await loadImage(slot.src, { isWanted: () => slot.isWanted && slots.includes(slot) }).catch(() => null);
    slot.isLoading = false;
    if (!slot.isWanted || !slots.includes(slot)) return;
    if (blob === undefined) return load(slot);
    slot.el.classList.remove('is-loading');
    if (!blob) return showMissing(slot);
    slot.url = URL.createObjectURL(blob);
    slot.img = el('img', { alt: `Sayfa ${slots.indexOf(slot) + 1}`, draggable: false });
    slot.img.addEventListener('load', () => {
      if (slot.h) return;
      Object.assign(slot, { w: slot.img?.naturalWidth, h: slot.img?.naturalHeight });
      sizeSlot(slot);
    });
    slot.img.addEventListener('error', () => slot.url && showMissing(slot));
    slot.img.src = slot.url;
    slot.el.replaceChildren(slot.img);
  }

  function showMissing(slot) {
    unload(slot);
    if (canRetry(slot.src)) return showRetry(slot);
    slot.el.replaceChildren(el('p', { className: 'comic-missing', textContent: 'Bu sayfa açılamadı. Kitaplıktan dosyayı kaldırıp yeniden ekle; kaldığın yer korunur.' }));
  }

  function showRetry(slot) {
    const box = el('div', { className: 'comic-missing' });
    const button = el('button', { type: 'button', className: 'btn btn-primary', textContent: 'Yeniden dene' });
    button.addEventListener('click', () => {
      slot.el.replaceChildren();
      load(slot);
    });
    box.append(el('p', { textContent: 'Sayfa siteden alınamadı. İnternet bağlantını kontrol et.' }), button);
    slot.el.replaceChildren(box);
  }

  function unload(slot) {
    slot.isWanted = false;
    slot.el.classList.remove('is-loading');
    if (!slot.url) return;
    URL.revokeObjectURL(slot.url);
    slot.url = null;
    slot.img = null;
    slot.el.replaceChildren();
  }

  function sizeSlot(slot) {
    slot.el.style.aspectRatio = isPaged() ? '' : `${slot.w || 1} / ${slot.h || FALLBACK_RATIO}`;
  }

  function loadAround() {
    const keep = new Set(pagesToKeep(page, slots.length));
    slots.forEach((slot, i) => { if (!keep.has(i)) unload(slot); });
    for (const i of keep) load(slots[i]);
  }

  // ---------- Yerleşim ----------
  function moveTrack(dx = 0, animate = false) {
    track.style.transition = animate ? 'transform 0.22s cubic-bezier(0.2, 0.8, 0.3, 1)' : 'none';
    track.style.transform = `translate3d(calc(${-page * visualSign() * 100}% + ${dx}px), 0, 0)`;
  }

  function layout({ ratio = 0 } = {}) {
    observer?.disconnect();
    observer = null;
    gestures.reset();
    stripZoom = 1;
    track.style.width = '';
    view.dataset.mode = look.mode;
    slider.dir = look.isRtl && isPaged() ? 'rtl' : 'ltr';
    slots.forEach((slot, i) => {
      slot.el.style.left = isPaged() ? `${i * visualSign() * 100}%` : '';
      sizeSlot(slot);
    });
    if (isPaged()) {
      stage.scrollTo(0, 0);
      moveTrack();
      loadAround();
      return;
    }
    track.style.transform = '';
    track.style.transition = '';
    scrollToPage(page, ratio);
    observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        const slot = slots[Number(entry.target.dataset.page)];
        if (entry.isIntersecting) load(slot);
        else unload(slot);
      }
    }, { root: stage, rootMargin: '150% 0px' });
    for (const slot of slots) observer.observe(slot.el);
  }

  const scrollToPage = (i, ratio = 0) => stage.scrollTo({ top: slots[i].el.offsetTop + ratio * slots[i].el.offsetHeight });

  // Şeritte okunan sayfa ve sayfanın ne kadarının geçildiği
  function stripPosition() {
    const line = stage.scrollTop + stage.clientHeight * READ_LINE;
    const i = Math.max(0, slots.findLastIndex((s) => s.el.offsetTop <= line));
    const { offsetTop, offsetHeight } = slots[i].el;
    return { bi: i, ratio: Math.min(1, Math.max(0, (stage.scrollTop - offsetTop) / (offsetHeight || 1))) };
  }

  function position() {
    const pos = isPaged() ? { bi: page, ratio: 0 } : stripPosition();
    const isEnd = isPaged() ? page === slots.length - 1 : stage.scrollTop + stage.clientHeight >= stage.scrollHeight - 40;
    const pct = isEnd ? 1 : (pos.bi + pos.ratio) / slots.length;
    return { bi: pos.bi, ratio: Number(pos.ratio.toFixed(3)), pct: Number(pct.toFixed(3)) };
  }

  // ---------- Bulunulan yer ----------
  function flushSave() {
    clearTimeout(saveTimer);
    if (!saveTimer || !chapter) return;
    saveTimer = null;
    savePosition(chapter.url, position()).catch((err) => console.warn('[konum kaydı]', err.message));
  }

  function report() {
    $('#comicCount').textContent = `${page + 1} / ${slots.length}`;
    slider.value = String(page + 1);
    onRead(chapter.url, { ...position(), wordsDone: 0 }, { jump: isJump });
    isJump = false;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flushSave, SAVE_DELAY_MS);
    onChange();
  }

  function goTo(target, { animate = false, jump = false } = {}) {
    if (target < 0 || target >= slots.length) return;
    isJump = jump;
    page = target;
    gestures.reset();
    if (isPaged()) {
      moveTrack(0, animate);
      loadAround();
    } else scrollToPage(page);
    report();
  }

  // direction: 1 ileri, -1 geri (okuma sırasına göre; sağdan sola okumada da "ileri" sonraki sayfadır)
  function turn(direction) {
    if (!isPaged()) {
      const atEnd = direction > 0 ? stage.scrollTop + stage.clientHeight >= stage.scrollHeight - 4 : stage.scrollTop <= 0;
      if (atEnd) return changeChapter(direction);
      stage.scrollBy({ top: direction * stage.clientHeight * SCREEN_SHARE, behavior: 'smooth' });
      return;
    }
    const target = page + direction;
    if (target >= 0 && target < slots.length) return goTo(target, { animate: true });
    moveTrack(0, true);
    changeChapter(direction);
  }

  function changeChapter(direction) {
    if (!onChapter(direction)) toast(direction > 0 ? 'Son sayfadasın' : 'İlk sayfadasın');
  }

  const gestures = createGestures({
    stage,
    isActive: () => isOpen() && isPaged(),
    getPage: () => {
      const img = slots[page]?.img;
      return img ? { el: img, w: img.offsetWidth, h: img.offsetHeight } : null;
    },
    onDrag: (dx, animate = false) => moveTrack(dx, animate),
    onSwipe: (side) => turn(side * visualSign()),
    onEdge: (side) => turn(side * visualSign()),
    onTap: () => toggleBars(),
  });

  // ---------- Uzun şerit: çift dokunma ve iki parmakla yakınlaştırma sayfa genişliğini büyütür ----------
  function zoomStrip(next, cx, cy) {
    const zoom = Math.min(MAX_STRIP_ZOOM, Math.max(1, next));
    const k = zoom / stripZoom;
    const [left, top] = [(stage.scrollLeft + cx) * k - cx, (stage.scrollTop + cy) * k - cy];
    stripZoom = zoom;
    track.style.width = zoom > 1.01 ? `${zoom * 100}%` : '';
    stage.scrollTo(left, top);
  }
  let pinch = null;
  const spread = ([a, b]) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1;
  stage.addEventListener('touchstart', (e) => {
    pinch = !isPaged() && e.touches.length === 2 ? { distance: spread(e.touches), zoom: stripZoom } : null;
  }, { passive: true });
  stage.addEventListener('touchmove', (e) => {
    if (!pinch || e.touches.length !== 2) return;
    e.preventDefault();
    const [a, b] = e.touches;
    const top = stage.getBoundingClientRect().top;
    zoomStrip(pinch.zoom * (spread(e.touches) / pinch.distance), (a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2 - top);
  }, { passive: false });

  let clickTimer = null;
  stage.addEventListener('click', (e) => {
    if (e.target.closest('button')) return;
    clearTimeout(clickTimer);
    if (isPaged()) {
      // Parmakla dokunma comic-gestures.js'te işlenir; burası sadece fare içindir
      if (e.pointerType === 'touch') return;
      const share = e.clientX / stage.clientWidth;
      if (share < 0.3 || share > 0.7) turn((share < 0.5 ? -1 : 1) * visualSign());
      else toggleBars();
      return;
    }
    if (e.detail === 2) return zoomStrip(stripZoom > 1 ? 1 : 2, e.clientX, e.clientY - stage.getBoundingClientRect().top);
    clickTimer = setTimeout(() => toggleBars(), 260);
  });

  let isScrollPending = false;
  stage.addEventListener('scroll', () => {
    if (!isOpen() || isPaged() || !chapter || isScrollPending) return;
    isScrollPending = true;
    requestAnimationFrame(() => {
      isScrollPending = false;
      if (!isOpen() || isPaged()) return;
      page = stripPosition().bi;
      report();
    });
  }, { passive: true });

  // ---------- Çubuklar ve görünüm penceresi ----------
  function toggleBars(on = view.classList.contains('bars-hidden')) {
    view.classList.toggle('bars-hidden', !on);
    if (!on) closeSheet();
  }

  function renderSheet() {
    for (const btn of view.querySelectorAll('#comicSheet [data-mode]')) btn.setAttribute('aria-checked', String(btn.dataset.mode === look.mode));
    for (const btn of view.querySelectorAll('#comicSheet [data-rtl]')) btn.setAttribute('aria-checked', String((btn.dataset.rtl === '1') === look.isRtl));
    $('#comicDirection').hidden = !isPaged();
  }

  function closeSheet() {
    if ($('#comicSheet').hidden) return false;
    $('#comicSheet').hidden = true;
    $('#comicLook').setAttribute('aria-expanded', 'false');
    onChange();
    return true;
  }

  function setLook(patch) {
    const pos = position();
    look = { ...look, ...patch };
    page = pos.bi;
    isJump = true;
    layout({ ratio: pos.ratio });
    renderSheet();
    report();
    saveView(chapter.novel.url, look).catch((err) => console.warn('[çizgi roman]', err.message));
  }

  $('#comicLook').addEventListener('click', () => {
    if (closeSheet()) return;
    renderSheet();
    $('#comicSheet').hidden = false;
    $('#comicLook').setAttribute('aria-expanded', 'true');
    onChange();
  });
  for (const btn of view.querySelectorAll('#comicSheet [data-mode]')) btn.addEventListener('click', () => setLook({ mode: btn.dataset.mode }));
  for (const btn of view.querySelectorAll('#comicSheet [data-rtl]')) btn.addEventListener('click', () => setLook({ isRtl: btn.dataset.rtl === '1' }));
  $('#comicBack').addEventListener('click', onLeave);
  $('#comicPrev').addEventListener('click', () => changeChapter(-1));
  $('#comicNext').addEventListener('click', () => changeChapter(1));
  $('#comicEnd').addEventListener('click', () => changeChapter(1));
  slider.addEventListener('input', () => { $('#comicCount').textContent = `${slider.value} / ${slots.length}`; });
  slider.addEventListener('change', () => goTo(Number(slider.value) - 1, { jump: true }));

  // Ekran dönünce aynı sayfada kal
  let resizeRatio = 0;
  new ResizeObserver(() => {
    if (!isOpen() || !chapter || !slots.length) return;
    gestures.reset();
    if (isPaged()) moveTrack();
    else scrollToPage(page, resizeRatio);
  }).observe(stage);
  stage.addEventListener('scroll', () => { if (!isPaged() && slots.length) resizeRatio = stripPosition().ratio; }, { passive: true });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushSave();
  });
  document.addEventListener('keydown', (e) => {
    if (!isOpen() || e.target.closest?.('input, dialog')) return;
    const side = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (side) turn(isPaged() ? side * visualSign() : side);
    else if (e.key === ' ') turn(1);
  });

  return {
    isOpen,
    isSheetOpen: () => !$('#comicSheet').hidden,
    closeSheet,
    turn,
    capture: () => ({ bi: page, ratio: 0 }),
    isOnScreen: (pos) => pos.bi === page,

    // Bölümü gösterir. target: { bi } istenen sayfa (yer imi, bölüm geçişi); yoksa kaldığın yer. Kaldığın yere gittiyse true.
    open(next, { saved = null, target = null, savedLook = null } = {}) {
      flushSave();
      slots.forEach(unload);
      const isSame = chapter?.novel?.url === next.novel.url && isOpen();
      chapter = next;
      if (!isSame) look = { mode: 'paged', isRtl: false, ...savedLook };
      slots = chapter.blocks.map((b, i) => {
        const node = el('div', { className: 'comic-page' });
        node.dataset.page = String(i);
        return { el: node, img: null, src: b.src, url: null, w: b.w, h: b.h };
      });
      page = startPage(saved, slots.length, target);
      track.replaceChildren(...slots.map((s) => s.el));
      $('#comicTitle').textContent = chapter.novel.title;
      $('#comicChapter').textContent = chapter.title === chapter.novel.title ? '' : chapter.title;
      slider.max = String(slots.length);
      $('#comicPrev').hidden = !chapter.prev;
      $('#comicNext').hidden = !chapter.next;
      $('#comicEnd').hidden = !chapter.next;
      view.hidden = false;
      document.body.classList.add('comic-open');
      if (!isSame) toggleBars(true);
      closeSheet();
      isJump = true;
      const isResumed = !target && page > 0;
      layout({ ratio: isResumed ? saved.ratio || 0 : 0 });
      report();
      return isResumed;
    },

    close() {
      if (!isOpen()) return;
      flushSave();
      observer?.disconnect();
      observer = null;
      slots.forEach(unload);
      slots = [];
      track.replaceChildren();
      chapter = null;
      closeSheet();
      view.hidden = true;
      document.body.classList.remove('comic-open');
    },
  };
}
