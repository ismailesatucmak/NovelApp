// Ses tuşlarıyla sayfa çevirme (Ayarlar → Okuma yardımcıları). Tuşlar sadece okurken yakalanır; diğer her yerde ses ayarıdır.

const plugin = () => {
  const cap = globalThis.Capacitor;
  return cap?.isNativePlatform?.() ? cap.Plugins?.VolumeKeys : null;
};

export const hasVolumeKeys = () => plugin() != null;

// deps: { isWanted() → tuşlar şu an sayfa çevirsin mi, turn(yön: 1 ileri, -1 geri) }
export function createVolumeKeys({ isWanted, turn }) {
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
    if (isWanted()) turn(direction === 'next' ? 1 : -1);
  });
  // Açılan ya da kapanan pencere: pencere açıkken tuşlar ses ayarıdır
  new MutationObserver(refresh).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['open'] });
  refresh();
  return { refresh };
}
