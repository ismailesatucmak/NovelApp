// Uygulamanın kendini güncellemesi: GitHub'daki son sürüme bakar, dosyayı indirir ve kurar.
// Kurulum uygulamayı kapatır. Bu yüzden kendiliğinden kurulum sadece uygulamadan çıkılınca, hiçbir iş sürmezken ve
// yedek alındıktan sonra yapılır; kullanıcı dosya seçmeye ya da paylaşmaya gittiyse yapılmaz (UpdaterPlugin denetler).
const REPO = 'https://github.com/ismailesatucmak/NovelApp';
export const RELEASE_INFO_URL = `${REPO}/releases/latest/download/update.json`;
export const CHECK_GAP_MS = 6 * 60 * 60 * 1000;
export const LEAVE_WAIT_MS = 15 * 1000; // kısa süre başka uygulamaya bakıp dönen kullanıcı kesilmesin
const STATE_KEY = 'guncelleme';

const isCount = (n) => Number.isInteger(n) && n > 0;

// GitHub'dan gelen bilgi doğrulanır; eksik ya da başka adresi gösteren bilgi kullanılmaz (null)
export function parseRelease(data) {
  const { versionCode, versionName, sha256, size, url, notes } = data || {};
  const isValid = isCount(versionCode) && isCount(size)
    && /^\d+(\.\d+)+$/.test(versionName) && /^[0-9a-f]{64}$/.test(sha256)
    && typeof url === 'string' && url.startsWith(`${REPO}/releases/download/`);
  return isValid ? { versionCode, versionName, sha256, size, url, notes: String(notes || '').slice(0, 500) } : null;
}

// deps: { plugin: Updater | null, fetchRelease(url), store: { get, set }, isOn(): ayar açık mı, isBusy(), isHidden(),
//         backup(): Promise<{ saved, reason }>, onChange(state), now(), wait(ms) }
// state.phase: 'idle' | 'checking' | 'downloading' | 'ready' | 'installing'
export function createUpdater({ plugin, fetchRelease, store, isOn, isBusy, isHidden, backup, onChange = () => {}, now = Date.now, wait = (ms) => new Promise((r) => { setTimeout(r, ms); }) }) {
  let state = { phase: 'idle', release: null, current: null, canInstall: false, isSilent: false, checkedAt: null, error: null };
  let running = null;
  let leaving = false;

  const set = (patch) => {
    state = { ...state, ...patch };
    onChange(state);
  };

  async function refreshInfo() {
    const info = await plugin.getInfo();
    set({
      current: { versionCode: info.versionCode, versionName: info.versionName },
      canInstall: info.canInstall,
      isSilent: info.canInstall && info.canBeSilent && info.askedVersion !== state.release?.versionCode,
    });
  }

  async function runCheck(force) {
    await refreshInfo();
    const saved = await store.get(STATE_KEY, {});
    const elapsed = now() - (saved.checkedAt || 0);
    set({ checkedAt: saved.checkedAt || null });
    const known = parseRelease(saved.release);
    const isRecent = elapsed >= 0 && elapsed < CHECK_GAP_MS;
    let release = known;
    if (force || !isRecent) {
      set({ phase: 'checking', error: null });
      release = parseRelease(await fetchRelease(RELEASE_INFO_URL));
      const checkedAt = now();
      await store.set(STATE_KEY, { ...saved, checkedAt, release });
      set({ checkedAt });
    }
    if (!release || release.versionCode <= state.current.versionCode) return set({ phase: 'idle', release: null });
    set({ phase: 'downloading', release });
    await plugin.download({ url: release.url, sha256: release.sha256, size: release.size, versionCode: release.versionCode });
    set({ phase: 'ready' });
    await refreshInfo();
  }

  // force: kullanıcı "Şimdi denetle" dedi. Kendiliğinden denetimde hata gösterilmez, sonraki açılışta yeniden denenir.
  function check({ force = false } = {}) {
    if (!plugin || (!force && !isOn())) return Promise.resolve(state);
    if (state.phase === 'ready' && !force) return Promise.resolve(state);
    running ??= runCheck(force)
      .catch((err) => {
        console.warn(`[güncelleme] ${err.message}`);
        set({ phase: 'idle', release: null, error: 'Güncelleme alınamadı. İnternet bağlantını kontrol edip yeniden dene.' });
      })
      .then(() => state)
      .finally(() => { running = null; });
    return running;
  }

  const isSafe = async () => {
    if (isBusy()) return false;
    const { saved, reason } = await backup();
    return (saved || reason === 'empty') && !isBusy(); // yedek alınamadıysa kurulmaz
  };

  async function install(inBackground) {
    set({ phase: 'installing' });
    try {
      const { started } = await plugin.install({ versionCode: state.release.versionCode, inBackground });
      if (!started) set({ phase: 'ready' });
      return started;
    } catch (err) {
      console.warn(`[güncelleme] kurulamadı: ${err.message}`);
      set({ phase: 'ready', error: 'Güncelleme kurulamadı. Yeniden dene.' });
      return false;
    }
  }

  // Uygulamadan çıkılınca çağrılır
  async function onLeave() {
    if (!plugin || leaving || !isOn() || state.phase !== 'ready' || !state.isSilent) return false;
    leaving = true;
    try {
      await wait(LEAVE_WAIT_MS);
      if (!isHidden() || !(await isSafe()) || !isHidden()) return false;
      return await install(true);
    } finally {
      leaving = false;
    }
  }

  // Kullanıcı "Kur" dedi → 'started' | 'permission' | 'busy' | 'failed'
  async function installNow() {
    await refreshInfo();
    if (!state.canInstall) return 'permission';
    if (state.phase !== 'ready' || !(await isSafe())) return 'busy';
    return (await install(false)) ? 'started' : 'failed';
  }

  // Güncellemeden sonraki ilk açılışta yeni sürümün bilgisini döndürür
  async function justUpdated() {
    if (!plugin) return null;
    await refreshInfo();
    const saved = await store.get(STATE_KEY, {});
    const { versionCode, versionName } = state.current;
    if (saved.lastVersion === versionCode) return null;
    await store.set(STATE_KEY, { ...saved, lastVersion: versionCode });
    if (!saved.lastVersion || saved.lastVersion > versionCode) return null;
    return { versionName, notes: saved.release?.versionCode === versionCode ? saved.release.notes : '' };
  }

  plugin?.addListener('status', async ({ status }) => {
    await refreshInfo();
    set({ phase: 'ready', error: status === 'failed' ? 'Güncelleme kurulamadı. Yeniden dene.' : null });
  });

  return { isSupported: Boolean(plugin), getState: () => state, check, onLeave, installNow, justUpdated, refreshInfo, openPermission: () => plugin.openInstallSettings() };
}
