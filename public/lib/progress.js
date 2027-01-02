// Okuma ilerlemesi: kaldığın yeri kaydet/geri getir, ilerleme çubuğu, kalan süre ve odak modu.
// Konum piksel olarak değil "hangi blok + bloğun yüzde kaçı" olarak tutulur; böylece yazı boyutu
// değişse bile aynı cümleye dönülür.

const SAVE_DELAY_MS = 700;
const SPEED_SAMPLE_MS = 4000;
const IDLE_MS = 90000;
const MIN_WPM = 60;
const MAX_WPM = 1000;
const FINISHED_PCT = 0.98;
const FOCUS_THRESHOLD_PX = 10;
const ROUNDING_PX = 3;
const READ_LINE_PX = 72; // ekranın üstünden bu kadar aşağıdaki çizgi "okunan yer" sayılır

export const countWords = (text) => (text ? text.trim().split(/\s+/).filter(Boolean).length : 0);

// Sıralı blok başlangıçları içinde, verilen çizgiyi içeren son bloğu bulur (ikili arama)
export function findBlockIndex(tops, line) {
  let lo = 0;
  let hi = tops.length - 1;
  let found = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (tops[mid] <= line) {
      found = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return found;
}

export function formatTimeLeft(words, wpm) {
  if (words <= 0) return 'Bölüm bitti';
  const minutes = Math.round(words / wpm);
  return minutes < 1 ? '1 dk’dan az kaldı' : `~${minutes} dk kaldı`;
}

// Okuma hızı ölçümü: kısa aralıklarla ileri doğru okunan kelimelerden yumuşatılmış ortalama
export function nextWpm(current, wordsRead, elapsedMs) {
  if (wordsRead <= 0 || elapsedMs <= 0 || elapsedMs > IDLE_MS) return current;
  const instant = wordsRead / (elapsedMs / 60000);
  if (instant < MIN_WPM || instant > MAX_WPM) return current; // hızlı göz atma ya da duraklama
  return Math.round(current * 0.85 + instant * 0.15);
}

export function createProgress({ getPrefs, update, savePosition, isAutoScrolling = () => false, onRead = () => {} }) {
  const bar = document.querySelector('#progress');
  const fill = document.querySelector('#progressFill');
  const pill = document.querySelector('#timeLeft');
  const body = document.body;

  let active = null; // { url, blocks: [{ el, bi, words }], tops, wordsBefore, totalWords }
  let saveTimer = null;
  let rafPending = false;
  let lastScrollY = window.scrollY;
  let sample = null;
  let pager = null; // sayfalı modda { page(), pages(), pageOfRect(rect), goToPage(n) }
  // Çapa: yerleşim değişikliğinden sonra dönülen konum. Kullanıcı sayfa çevirene ya da kaydırana kadar korunur;
  // böylece art arda yapılan ayar değişikliklerinde okunan yer bir sayfa geriye kaymaz.
  let anchor = null;
  let anchorScrollY = 0;
  let suppressTurn = false;
  let jumpPending = false; // bir sonraki ilerleme kullanıcı okuması değil (bölüm açıldı / konuma dönüldü)

  function measure() {
    if (!active || pager) return;
    active.tops = active.blocks.map((b) => b.el.getBoundingClientRect().top + window.scrollY);
  }

  // Sayfalı mod: bulunulan sayfada parçası olan ilk blok. Oran, bloğun önceki sayfalarda kalan kısmıdır.
  function pagedCurrent() {
    const p = pager.page();
    const pages = pager.pages();
    for (let i = 0; i < active.blocks.length; i++) {
      const block = active.blocks[i];
      const rects = Array.from(block.el.getClientRects());
      if (rects.length === 0) continue;
      const fragPages = rects.map((r) => pager.pageOfRect(r));
      if (Math.max(...fragPages) < p) continue;
      const total = rects.reduce((sum, r) => sum + r.height, 0) || 1;
      const before = rects.reduce((sum, r, k) => sum + (fragPages[k] < p ? r.height : 0), 0);
      const ratio = Math.min(1, before / total);
      const pct = pages > 1 ? p / (pages - 1) : 1;
      return { i, bi: block.bi, ratio, pct, wordsDone: active.wordsBefore[i] + Math.round(block.words * ratio) };
    }
    const last = active.blocks.length - 1;
    return { i: last, bi: active.blocks[last].bi, ratio: 1, pct: 1, wordsDone: active.totalWords };
  }

  function pageForPosition(block, ratio) {
    const rects = Array.from(block.el.getClientRects());
    if (rects.length === 0) return 0;
    const target = ratio * rects.reduce((sum, r) => sum + r.height, 0);
    let acc = 0;
    for (const r of rects) {
      acc += r.height;
      // Parçanın tam bittiği yer sonraki sayfanın başıdır (kayıtlı oran yuvarlandığı için küçük pay bırakılır)
      if (acc > target + ROUNDING_PX) return pager.pageOfRect(r);
    }
    return pager.pageOfRect(rects[rects.length - 1]);
  }

  function current() {
    if (!active || active.blocks.length === 0) return null;
    if (pager) return pagedCurrent();
    const line = window.scrollY + READ_LINE_PX;
    const i = findBlockIndex(active.tops, line);
    const block = active.blocks[i];
    const height = block.el.offsetHeight || 1;
    const ratio = Math.min(1, Math.max(0, (line - active.tops[i]) / height));
    const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
    const pct = maxScroll > 0 ? Math.min(1, window.scrollY / maxScroll) : 1;
    const wordsDone = active.wordsBefore[i] + Math.round(block.words * ratio);
    return { i, bi: block.bi, ratio, pct, wordsDone };
  }

  // Kaydedilecek/korunacak konum: çapa varsa o, yoksa ekrandaki konum
  function position() {
    const pos = current();
    return pos && anchor ? { ...pos, bi: anchor.bi, ratio: anchor.ratio } : pos;
  }

  function flushSave() {
    clearTimeout(saveTimer);
    saveTimer = null;
    const pos = position();
    if (!active || !pos) return;
    savePosition(active.url, { bi: pos.bi, ratio: Number(pos.ratio.toFixed(3)), pct: Number(pos.pct.toFixed(3)) }).catch(
      (err) => console.warn('[konum kaydı]', err.message),
    );
  }

  function updateSpeed(pos) {
    // Otomatik kaydırma sırasında ölçülen hız kullanıcının değil, kaydırmanın hızıdır
    if (isAutoScrolling()) {
      sample = null;
      return;
    }
    const now = Date.now();
    if (!sample) {
      sample = { t: now, words: pos.wordsDone };
      return;
    }
    if (now - sample.t < SPEED_SAMPLE_MS) return;
    const prefs = getPrefs();
    const wpm = nextWpm(prefs.wpm, pos.wordsDone - sample.words, now - sample.t);
    if (Math.abs(wpm - prefs.wpm) >= 3) update({ wpm });
    sample = { t: now, words: pos.wordsDone };
  }

  function render() {
    rafPending = false;
    const y = window.scrollY;
    const dy = y - lastScrollY;
    lastScrollY = y;
    if (anchor && !pager && Math.abs(y - anchorScrollY) > 4) anchor = null; // kullanıcı kaydırdı

    // Odak modu: aşağı kaydırınca gizle, yukarı kaydırınca ya da en üstteyken göster (sayfalı modda sayfa yüksekliği sabit kalmalı)
    if (getPrefs().focusMode && active && !pager) {
      if (y < 80 || dy < -FOCUS_THRESHOLD_PX) body.classList.remove('chrome-hidden');
      else if (dy > FOCUS_THRESHOLD_PX) body.classList.add('chrome-hidden');
    }

    const pos = current();
    if (!pos) return;
    fill.style.transform = `scaleX(${pos.pct})`;
    const remaining = Math.max(0, active.totalWords - pos.wordsDone);
    const where = pager ? `${pager.page() + 1}/${pager.pages()}` : `%${Math.round(pos.pct * 100)}`;
    pill.textContent = `${where} · ${formatTimeLeft(pos.pct >= FINISHED_PCT ? 0 : remaining, getPrefs().wpm)}`;
    updateSpeed(pos);
    onRead(active.url, pos, { jump: jumpPending });
    jumpPending = false;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flushSave, SAVE_DELAY_MS);
  }

  const onScroll = () => {
    if (active && !rafPending) {
      rafPending = true;
      requestAnimationFrame(render);
    }
  };
  const onResize = () => {
    measure();
    onScroll();
  };

  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onResize);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushSave();
    sample = null; // arka planda geçen süre okuma hızını bozmasın
  });

  function scrollToPosition(pos) {
    const block = active?.blocks.find((b) => b.bi === pos.bi);
    if (!block) return false;
    if (pager) {
      pager.goToPage(pageForPosition(block, pos.ratio));
      return true;
    }
    const top = block.el.getBoundingClientRect().top + window.scrollY + pos.ratio * block.el.offsetHeight - READ_LINE_PX;
    window.scrollTo({ top: Math.max(0, top) });
    return true;
  }

  return {
    // Bölüm ekrana çizildikten sonra çağrılır. Kayıtlı konum varsa oraya gider, gittiyse true döner.
    attach(url, readerEl, saved) {
      if (active && active.url !== url) flushSave();
      const blocks = Array.from(readerEl.querySelectorAll('[data-bi]')).map((el) => ({
        el,
        bi: Number(el.dataset.bi),
        words: Number(el.dataset.words) || 0,
      }));
      const wordsBefore = [];
      let total = 0;
      for (const b of blocks) {
        wordsBefore.push(total);
        total += b.words;
      }
      if (!suppressTurn) anchor = null;
      jumpPending = true;
      active = { url, blocks, tops: [], wordsBefore, totalWords: total };
      sample = null;
      bar.hidden = false;
      pill.hidden = false;
      body.classList.remove('chrome-hidden');
      measure();
      let restored = false;
      if (saved && saved.pct < FINISHED_PCT && saved.pct > 0.01) restored = scrollToPosition(saved);
      else if (pager) pager.goToPage(0);
      else window.scrollTo({ top: 0 });
      lastScrollY = window.scrollY;
      // Görseller yüklendikçe yerleşim değişir; ölçümleri tazele
      for (const img of readerEl.querySelectorAll('img')) img.addEventListener('load', onResize, { once: true });
      render();
      return restored;
    },

    // Ekran kapalıyken kaydırma olayları gelmez: sesli okuma ilerlemeyi buradan bildirir
    sync() {
      if (active) render();
    },

    // Verilen yer ({ bi, ratio }) şu an ekranda mı? (yer imi düğmesi)
    isOnScreen(pos) {
      const block = active?.blocks.find((b) => b.bi === pos.bi);
      if (!block) return false;
      const now = position();
      if (now.bi === pos.bi && Math.abs(now.ratio - pos.ratio) < 0.01) return true;
      if (pager) return pageForPosition(block, pos.ratio) === pager.page();
      const rect = block.el.getBoundingClientRect();
      const y = rect.top + pos.ratio * rect.height;
      return y >= READ_LINE_PX - ROUNDING_PX && y < window.innerHeight;
    },

    // Aynı bölüm yeniden çizilirken (sözlük ya da EN değişince) okunan yer kaybolmasın
    capture() {
      const pos = position();
      return pos ? { bi: pos.bi, ratio: pos.ratio } : null;
    },
    restore(readerEl, pos) {
      if (!active) return;
      const url = active.url;
      active = null;
      suppressTurn = true;
      this.attach(url, readerEl, null);
      if (pos) {
        scrollToPosition(pos);
        lastScrollY = window.scrollY;
        anchor = pos;
        anchorScrollY = window.scrollY;
      }
      jumpPending = true;
      suppressTurn = false;
      render();
    },

    // Paragraf eklenip çıkınca (ör. aslını göster) blok konumlarını yeniden ölç
    refresh() {
      onResize();
    },

    // Sayfalı mod açılıp kapanınca çağrılır (null: kaydırmalı mod)
    setPager(next) {
      pager = next;
      body.classList.remove('chrome-hidden');
    },
    // Sayfa çevrilince kaydırma olayı olmadığı için ilerlemeyi elle güncelle
    pageChanged() {
      if (!suppressTurn) anchor = null; // kullanıcı sayfa çevirdi
      if (active) render();
    },

    detach() {
      flushSave();
      active = null;
      anchor = null;
      bar.hidden = true;
      pill.hidden = true;
      body.classList.remove('chrome-hidden');
    },
  };
}
