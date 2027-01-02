// Okurken ekranın kararmasını engeller.
// Telefon uygulamasında KeepAwake eklentisi, tarayıcıda Screen Wake Lock API kullanılır.

const reasons = new Set(); // 'reading', 'download'
let mayDarken = false; // uyku zamanlayıcısı kuruluyken ekran kararabilir
let wanted = false;
let browserLock = null;

const nativePlugin = () => {
  const cap = globalThis.Capacitor;
  return cap?.isNativePlatform?.() ? cap.Plugins?.KeepAwake : null;
};

async function acquire() {
  const plugin = nativePlugin();
  if (plugin) return plugin.keepAwake();
  if (!('wakeLock' in navigator) || document.visibilityState !== 'visible' || browserLock) return;
  browserLock = await navigator.wakeLock.request('screen');
  browserLock.addEventListener('release', () => { browserLock = null; });
}

async function release() {
  const plugin = nativePlugin();
  if (plugin) return plugin.allowSleep();
  const lock = browserLock;
  browserLock = null;
  await lock?.release();
}

// Tarayıcı kilidi sekme arka plana geçince bırakılır; geri gelince yeniden al
document.addEventListener('visibilitychange', () => {
  if (wanted && document.visibilityState === 'visible') acquire().catch(() => {});
});

export async function setKeepAwake(on, reason = 'reading') {
  if (on) reasons.add(reason);
  else reasons.delete(reason);
  await refresh();
}

export async function setMayDarken(on) {
  mayDarken = on;
  await refresh();
}

async function refresh() {
  const next = reasons.size > 0 && !mayDarken;
  if (next === wanted) return;
  wanted = next;
  try {
    await (next ? acquire() : release());
  } catch (err) {
    console.warn('[ekranı açık tut]', err.message);
  }
}
