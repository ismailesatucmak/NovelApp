// Otomatik yedek: veritabanı bozulur ya da silinirse sözlük, kitaplık, notlar ve kalınan yerler geri gelsin.
// - İç kopya: uygulamanın kendi klasörü (DATA/yedek). Android'in bulut yedeğine sadece bu klasör girer.
// - Dış kopya (isteğe bağlı): telefonun Belgeler/NovelCeviri klasörü; uygulama silinse de kalır.
// Bölüm metinleri (yeniden indirilebilir) ve DeepL anahtarı bu yedeklerde yoktur.

export const INTERNAL_DIR = 'yedek';
export const DOCUMENTS_DIR = 'NovelCeviri';
export const KEEP_DAYS = 5;
export const MIN_GAP_MS = 60 * 60 * 1000;
const STATE_KEY = 'autoBackup';
const FILE_RE = /^novel-ceviri-otomatik-(\d{4}-\d{2}-\d{2})-(\d{6})\.json$/;

const pad = (n) => String(n).padStart(2, '0');

// Adlar tarih sırasıyla sıralanır: novel-ceviri-otomatik-2026-12-27-184500.json
export function autoBackupName(date) {
  const day = [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join('-');
  return `novel-ceviri-otomatik-${day}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}.json`;
}

export function autoBackupDate(name) {
  const m = FILE_RE.exec(name);
  if (!m) return null;
  const [y, mo, d] = m[1].split('-').map(Number);
  const [h, mi, s] = m[2].match(/\d\d/g).map(Number);
  return new Date(y, mo - 1, d, h, mi, s);
}

// En yeniden eskiye; tanınmayan dosyalar (kullanıcının kendi dosyaları) hiç dikkate alınmaz
export const sortBackups = (names) => names.filter((n) => FILE_RE.test(n)).sort().reverse();

// Her günün en yeni yedeği, en fazla KEEP_DAYS gün saklanır; gerisi silinebilir
export function backupsToDelete(names, keepDays = KEEP_DAYS) {
  const days = new Set();
  return sortBackups(names).filter((name) => {
    const day = FILE_RE.exec(name)[1];
    if (days.has(day) || days.size >= keepDays) return true;
    days.add(day);
    return false;
  });
}

// Boş veri yedeklenmez: silinmiş bir veritabanı iyi yedeklerin yerini almasın
export const hasUserData = (data) =>
  ['library', 'glossary', 'highlights', 'vocab', 'bookmarks', 'positions'].some((key) => (data?.[key]?.length || 0) > 0);

// deps: { fs: Capacitor Filesystem | null, store: { get, set }, exportData(): Promise, useDocuments(): boolean, now(): Date }
export function createAutoBackup({ fs, store, exportData, useDocuments = () => false, now = () => new Date() }) {
  let running = null;

  const list = async (directory, dir) => {
    // Klasör henüz yoksa readdir hata verir: yedek yok demektir
    const result = await fs.readdir({ directory, path: dir }).catch(() => ({ files: [] }));
    return sortBackups(result.files.map((f) => (typeof f === 'string' ? f : f.name)));
  };

  // Önce geçici ada yazılır; yarıda kesilen yazma geçerli bir yedek gibi görünmez
  const write = async (directory, dir, name, json) => {
    const tmp = `${dir}/${name}.tmp`;
    await fs.writeFile({ directory, path: tmp, data: json, encoding: 'utf8', recursive: true });
    await fs.rename({ directory, toDirectory: directory, from: tmp, to: `${dir}/${name}` });
    for (const old of backupsToDelete(await list(directory, dir))) {
      await fs.deleteFile({ directory, path: `${dir}/${old}` })
        .catch((err) => console.warn(`[otomatik yedek] eski yedek silinemedi: ${err.message}`));
    }
  };

  async function backup() {
    const data = await exportData();
    if (!hasUserData(data)) return { saved: false, reason: 'empty' };
    const at = now();
    const name = autoBackupName(at);
    const json = JSON.stringify(data);
    await write('DATA', INTERNAL_DIR, name, json);
    let documents = 'off';
    if (useDocuments()) {
      documents = await write('DOCUMENTS', DOCUMENTS_DIR, name, json).then(() => 'ok', (err) => {
        console.warn(`[otomatik yedek] Belgeler: ${err.message}`);
        return 'failed';
      });
    }
    await store.set(STATE_KEY, { ...(await store.get(STATE_KEY, {})), at: at.toISOString(), documents });
    return { saved: true, documents };
  }

  const getState = () => store.get(STATE_KEY, {});

  // Son yedekten bu yana en az MIN_GAP_MS geçtiyse yedek alır; aynı anda tek yedek çalışır
  function run({ force = false } = {}) {
    if (!fs) return Promise.resolve({ saved: false, reason: 'unsupported' });
    running ??= (async () => {
      const { at } = await getState();
      const elapsed = at ? now() - new Date(at) : Infinity;
      if (!force && elapsed >= 0 && elapsed < MIN_GAP_MS) return { saved: false, reason: 'recent' };
      return backup();
    })().finally(() => { running = null; });
    return running;
  }

  const listInternal = () => (fs ? list('DATA', INTERNAL_DIR) : Promise.resolve([]));

  async function read(name) {
    const { data } = await fs.readFile({ directory: 'DATA', path: `${INTERNAL_DIR}/${name}`, encoding: 'utf8' });
    return JSON.parse(data);
  }

  // Veriler boş ama yedek varsa (veritabanı silinmiş ya da yeni telefon) önerilecek en yeni sağlam yedek
  async function findRestorable() {
    const names = await listInternal();
    if (names.length === 0 || hasUserData(await exportData())) return null;
    const { declined } = await getState();
    for (const name of names) {
      if (name === declined) return null;
      try {
        const data = await read(name);
        if (hasUserData(data)) return { name, data };
      } catch (err) {
        console.warn(`[otomatik yedek] ${name} okunamadı: ${err.message}`);
      }
    }
    return null;
  }

  const decline = async (name) => store.set(STATE_KEY, { ...(await getState()), declined: name });

  return { supported: Boolean(fs), run, getState, list: listInternal, read, findRestorable, decline };
}
