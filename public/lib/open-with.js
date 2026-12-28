// Android "Birlikte aç": dosya yöneticisinde ya da WhatsApp'ta dokunulan EPUB, TXT ya da CBZ dosyası uygulamaya content:// adresiyle gelir.
const cannotRead = () => Object.assign(new Error('Dosya okunamadı. Kitaplıktan “Dosya seç” ile eklemeyi dene.'), { isUserError: true });

// content:// adresi → adı da olan dosya
export async function readSharedFile(url, { cap = globalThis.Capacitor, fetchFn = fetch } = {}) {
  const response = await fetchFn(cap.convertFileSrc(url)).catch(() => null);
  if (!response?.ok) throw cannotRead();
  const blob = await response.blob();
  if (blob.size === 0) throw cannotRead();
  // Adı okunamazsa kitabın adı metnin ilk satırından alınır
  const stat = await cap.Plugins.Filesystem?.stat({ path: url }).catch(() => null);
  return new File([blob], stat?.name || '');
}

// Uygulama kapalıyken açılan dosya da bu olayla gelir: Capacitor, dinleyen olana kadar bekletir
export function listenOpenedFiles(onFile, { cap = globalThis.Capacitor } = {}) {
  if (!cap?.isNativePlatform?.() || !cap.Plugins.App) return;
  let queue = Promise.resolve();
  cap.Plugins.App.addListener('appUrlOpen', ({ url }) => {
    if (!/^content:\/\//i.test(url || '')) return;
    queue = queue.then(() => onFile(() => readSharedFile(url, { cap }))).catch((err) => console.warn(`[birlikte aç] ${err.message}`));
  });
}
