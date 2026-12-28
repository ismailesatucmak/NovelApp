// Ses tuşlarıyla sayfa çevirme (Ayarlar → Okuma yardımcıları). Tuşlar sadece okurken yakalanır; diğer her yerde ses ayarıdır.
const SCREEN_SHARE = 0.85; // kaydırmalı okumada bir basış ekranın bu kadarını ilerletir

const plugin = () => {
  const cap = globalThis.Capacitor;
  return cap?.isNativePlatform?.() ? cap.Plugins?.VolumeKeys : null;
};

export const hasVolumeKeys = () => plugin() != null;

// deps: { isWanted() → tuşlar şu an sayfa çevirsin mi, pager }
export function createVolumeKeys({ isWanted, pager }) {
  const keys = plugin();
  if (!keys) return { refresh() {} };
  let capturing = null;

  function refresh() {
    const on = isWanted();
    if (on === capturing) return;
    capturing = on;
    keys.capture({ on }).catch((err) => console.warn('[ses tuşları]', err.message));
  }

  keys.addListener('press', ({ direction }) => {
    if (!isWanted()) return;
    if (pager.isEnabled()) pager[direction]();
    else window.scrollBy({ top: (direction === 'next' ? 1 : -1) * window.innerHeight * SCREEN_SHARE, behavior: 'smooth' });
  });
  // Açılan ya da kapanan pencere: pencere açıkken tuşlar ses ayarıdır
  new MutationObserver(refresh).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['open'] });
  refresh();
  return { refresh };
}
