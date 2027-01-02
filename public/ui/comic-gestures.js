// Çizgi roman sayfasında parmak hareketleri: kaydırarak sayfa çevirme, iki parmakla ya da çift dokunarak yakınlaştırma,
// yakınken sürükleme. WebView'ın kendi yakınlaştırması kapalıdır; buradaki sadece sayfayı büyütür.
const EDGE_ZONE = 0.3;
const TAP_PX = 10;
const TAP_MS = 350;
const DOUBLE_TAP_MS = 260;
const TURN_SHARE = 0.18; // ekranın bu kadarı sürüklenince sayfa çevrilir
const FLICK_PX_PER_MS = 0.45;
export const MAX_ZOOM = 5;
export const DOUBLE_TAP_ZOOM = 2.5;

const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

// Ekranın (cx, cy) noktası yerinde kalacak biçimde yeni ölçek. Koordinatlar sahnenin ortasına göredir.
export function zoomAround(view, scale, cx, cy) {
  const next = clamp(scale, 1, MAX_ZOOM);
  const k = next / view.scale;
  return { scale: next, x: cx - (cx - view.x) * k, y: cy - (cy - view.y) * k };
}

// Büyütülmüş sayfa ekrandan taşan kısmı kadar sürüklenebilir; boşluğa çekilemez
export function clampPan(view, page, stage) {
  const limitX = Math.max(0, (page.w * view.scale - stage.w) / 2);
  const limitY = Math.max(0, (page.h * view.scale - stage.h) / 2);
  return { ...view, x: clamp(view.x, -limitX, limitX), y: clamp(view.y, -limitY, limitY) };
}

// Bırakınca hangi yöne sayfa çevrilir: 1 sağdaki, -1 soldaki, 0 yerinde kal
export function swipeDirection(dx, dy, ms, width) {
  if (Math.abs(dx) < TAP_PX || Math.abs(dx) < Math.abs(dy)) return 0;
  const isFlick = Math.abs(dx) / Math.max(1, ms) > FLICK_PX_PER_MS && Math.abs(dx) > TAP_PX * 3;
  if (!isFlick && Math.abs(dx) < width * TURN_SHARE) return 0;
  return dx < 0 ? 1 : -1;
}

// deps: { stage, isActive(), getPage() → { el, w, h } ekrana sığdırılmış sayfa, onDrag(dx), onSwipe(yön), onEdge(yön), onTap() }
export function createGestures({ stage, isActive, getPage, onDrag, onSwipe, onEdge, onTap }) {
  const IDLE = { scale: 1, x: 0, y: 0 };
  let view = IDLE;
  let gesture = null;
  let tapTimer = null;
  let lastTap = null;

  const box = () => ({ w: stage.clientWidth, h: stage.clientHeight });
  const point = (t) => {
    const rect = stage.getBoundingClientRect();
    return { x: t.clientX - rect.left - rect.width / 2, y: t.clientY - rect.top - rect.height / 2 };
  };

  function apply(next, animate = false) {
    const page = getPage();
    view = page && next.scale > 1.01 ? clampPan(next, page, box()) : IDLE;
    if (!page) return;
    page.el.style.transition = animate ? 'transform 0.2s ease-out' : 'none';
    page.el.style.transform = view === IDLE ? '' : `translate(${view.x}px, ${view.y}px) scale(${view.scale})`;
  }

  function begin(touches) {
    const points = Array.from(touches, point);
    if (points.length >= 2) {
      const [a, b] = points;
      return { kind: 'pinch', start: view, distance: Math.hypot(a.x - b.x, a.y - b.y) || 1, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
    }
    return { kind: 'drag', start: view, from: points[0], at: performance.now(), moved: false };
  }

  function tap(p) {
    const now = performance.now();
    const share = p.x / stage.clientWidth + 0.5;
    const isDouble = lastTap && now - lastTap.at < DOUBLE_TAP_MS && Math.hypot(p.x - lastTap.x, p.y - lastTap.y) < 40;
    clearTimeout(tapTimer);
    if (isDouble) {
      lastTap = null;
      return apply(view.scale > 1 ? IDLE : zoomAround(view, DOUBLE_TAP_ZOOM, p.x, p.y), true);
    }
    if (view.scale === 1 && (share < EDGE_ZONE || share > 1 - EDGE_ZONE)) return onEdge(share < 0.5 ? -1 : 1);
    lastTap = { ...p, at: now };
    tapTimer = setTimeout(onTap, DOUBLE_TAP_MS); // ikinci dokunma gelirse yakınlaştırmadır
  }

  stage.addEventListener('touchstart', (e) => {
    if (!isActive()) return;
    // Sayfadaki düğme ("Yeniden dene") kendi dokunuşunu alır
    if (e.target.closest?.('button')) {
      gesture = null;
      return;
    }
    if (gesture?.kind === 'drag' && e.touches.length > 1) onDrag(0);
    gesture = begin(e.touches);
  }, { passive: true });

  stage.addEventListener('touchmove', (e) => {
    if (!isActive() || !gesture) return;
    e.preventDefault();
    if (gesture.kind === 'pinch') {
      if (e.touches.length < 2) return;
      const [a, b] = Array.from(e.touches, point);
      const zoomed = zoomAround(gesture.start, gesture.start.scale * (Math.hypot(a.x - b.x, a.y - b.y) / gesture.distance), gesture.cx, gesture.cy);
      apply({ ...zoomed, x: zoomed.x + (a.x + b.x) / 2 - gesture.cx, y: zoomed.y + (a.y + b.y) / 2 - gesture.cy });
      return;
    }
    const p = point(e.touches[0]);
    const [dx, dy] = [p.x - gesture.from.x, p.y - gesture.from.y];
    gesture.moved ||= Math.hypot(dx, dy) > TAP_PX;
    if (!gesture.moved) return;
    if (view.scale > 1) apply({ ...gesture.start, x: gesture.start.x + dx, y: gesture.start.y + dy });
    else if (gesture.start.scale === 1) onDrag(Math.abs(dx) > Math.abs(dy) ? dx : 0);
  }, { passive: false });

  stage.addEventListener('touchend', (e) => {
    if (!isActive() || !gesture) return;
    e.preventDefault(); // ardından gelen sahte tıklama ikinci dokunma sayılmasın
    const done = gesture;
    if (e.touches.length) {
      // Bir parmak kalktı: kalan parmakla sürüklemeye devam edilir, sayfa çevrilmez
      gesture = { ...begin(e.touches), moved: true, isAfterPinch: true };
      return;
    }
    gesture = null;
    if (done.kind === 'pinch' || done.isAfterPinch) return;
    const p = point(e.changedTouches[0]);
    if (!done.moved) {
      if (performance.now() - done.at < TAP_MS) tap(p);
      return;
    }
    if (view.scale > 1 || done.start.scale > 1) return;
    const direction = swipeDirection(p.x - done.from.x, p.y - done.from.y, performance.now() - done.at, stage.clientWidth);
    if (direction) onSwipe(direction);
    else onDrag(0, true);
  });

  stage.addEventListener('touchcancel', () => {
    gesture = null;
    if (isActive()) onDrag(0, true);
  });

  return {
    reset() {
      clearTimeout(tapTimer);
      gesture = null;
      lastTap = null;
      const page = getPage();
      if (page) page.el.style.transform = '';
      view = IDLE;
    },
    isZoomed: () => view.scale > 1,
  };
}
