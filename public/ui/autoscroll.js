// O9: Otomatik kaydırma. Hız "dakikada satır" olarak tutulur; böylece yazı boyutu değişse de okuma hızı aynı kalır.
// Sadece kaydırmalı okuma modunda çalışır.

const $ = (sel) => document.querySelector(sel);
const STEP = 2; // +/- düğmelerinin hız adımı (satır/dk)

// px/sn = satır/dk × satır yüksekliği (px) / 60
export const pixelsPerSecond = (linesPerMinute, fontSize, lineHeight) => (linesPerMinute * fontSize * lineHeight) / 60;

// deps: { getPrefs, update, toast, isReading, canRun }
export function createAutoScroll(deps) {
  let running = false;
  let rafId = 0;
  let lastTs = 0;
  let carry = 0; // küçük adımlar yuvarlanınca kaybolmasın diye kesirli pikselleri biriktir
  let swallowClickUntil = 0; // kaydırmayı durduran dokunuştan sonra gelen tıklama başka iş yapmasın

  const box = $('#autoScroll');
  const toggleBtn = $('#autoScrollToggle');
  const speedOut = $('#autoScrollSpeed');

  function renderControls() {
    const visible = deps.isReading() && deps.canRun();
    box.hidden = !visible;
    box.classList.toggle('is-running', running);
    toggleBtn.textContent = running ? '❚❚' : '▶';
    toggleBtn.setAttribute('aria-label', running ? 'Otomatik kaydırmayı durdur' : 'Otomatik kaydırmayı başlat');
    speedOut.textContent = `${deps.getPrefs().autoScrollSpeed} satır/dk`;
  }

  function frame(ts) {
    if (!running) return;
    const dt = lastTs ? Math.min(0.1, (ts - lastTs) / 1000) : 0;
    lastTs = ts;
    const { autoScrollSpeed, fontSize, lineHeight } = deps.getPrefs();
    carry += pixelsPerSecond(autoScrollSpeed, fontSize, lineHeight) * dt;
    const step = Math.floor(carry);
    if (step >= 1) {
      carry -= step;
      window.scrollBy(0, step);
    }
    const atEnd = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
    if (atEnd) {
      stop();
      deps.toast('Bölüm sonuna gelindi');
      return;
    }
    rafId = requestAnimationFrame(frame);
  }

  function start() {
    if (running || !deps.canRun()) return;
    running = true;
    lastTs = 0;
    carry = 0;
    rafId = requestAnimationFrame(frame);
    renderControls();
  }

  function stop() {
    if (!running) return;
    running = false;
    cancelAnimationFrame(rafId);
    renderControls();
  }

  const changeSpeed = (delta) => {
    deps.update({ autoScrollSpeed: deps.getPrefs().autoScrollSpeed + delta });
    renderControls();
  };

  toggleBtn.addEventListener('click', () => (running ? stop() : start()));
  $('#autoScrollSlower').addEventListener('click', () => changeSpeed(-STEP));
  $('#autoScrollFaster').addEventListener('click', () => changeSpeed(STEP));

  // Kullanıcı metne dokunursa, metin seçerse ya da uygulama arka plana geçerse dur
  $('#reader').addEventListener('pointerdown', () => {
    if (!running) return;
    swallowClickUntil = Date.now() + 600;
    stop();
  });
  document.addEventListener('selectionchange', () => {
    if (running && String(document.getSelection()).trim()) stop();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') stop();
  });
  window.addEventListener('wheel', stop, { passive: true });

  return {
    isRunning: () => running,
    // Bu tıklama kaydırmayı durdurmak için yapıldıysa true döner (ve tüketir)
    consumeClick() {
      const swallow = Date.now() < swallowClickUntil;
      swallowClickUntil = 0;
      return swallow;
    },
    stop,
    // Görünüm değişince (bölüm açıldı, mod değişti, panel açıldı) çağrılır
    refresh() {
      if (!deps.isReading() || !deps.canRun()) stop();
      renderControls();
    },
  };
}
