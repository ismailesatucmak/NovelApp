// Ayarlar → Verilerim → Otomatik yedek kartı ve açılıştaki kurtarma sorusu.
import { autoBackupDate } from '../lib/autobackup.js';
import { askConfirm } from './confirm.js';

const $ = (sel) => document.querySelector(sel);
const formatDate = (date) => date.toLocaleString('tr', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

const DOCUMENTS_NOTE = {
  ok: ' Kopyası Belgeler klasöründe.',
  failed: ' Belgeler klasörüne yazılamadı; yedek sadece uygulamanın içinde.',
  off: '',
};

// deps: { backups, restore(data): Promise, runBackup(options): Promise, toast }
export function createBackupSettings({ backups, restore, runBackup, toast }) {
  async function refresh() {
    $('#autoBackupSetting').hidden = !backups.supported;
    if (!backups.supported) return;
    const [{ at, documents }, names] = await Promise.all([backups.getState(), backups.list()]);
    $('#autoBackupStatus').textContent = at
      ? `Son yedek: ${formatDate(new Date(at))}.${DOCUMENTS_NOTE[documents] || ''}`
      : 'Henüz yedek alınmadı; kitaplığına bir novel ekleyince başlar.';
    $('#autoBackupRestoreRow').hidden = names.length === 0;
    $('#autoBackupList').replaceChildren(...names.map((name) => new Option(formatDate(autoBackupDate(name)), name)));
  }

  $('#documentsBackup').addEventListener('change', async () => {
    await runBackup({ force: true });
    await refresh();
  });
  $('#autoBackupRestore').addEventListener('click', async () => {
    const name = $('#autoBackupList').value;
    const yes = await askConfirm({
      title: 'Yedekten dönülsün mü?',
      message: `${formatDate(autoBackupDate(name))} yedeği şimdiki verilerinle birleştirilir; hiçbir şey silinmez.`,
      ok: 'Geri yükle',
    });
    if (!yes) return;
    try {
      await restore(await backups.read(name));
    } catch (err) {
      toast(`Yedek geri yüklenemedi: ${err.message}`);
    }
  });

  return { refresh };
}

// Veriler boş ama telefonda yedek varsa sorar. Geri yüklendiyse true döner.
export async function offerRestore({ backups, restore, toast }) {
  try {
    const found = await backups.findRestorable();
    if (!found) return false;
    const yes = await askConfirm({
      title: 'Yedeğin bulundu',
      message: `Kitaplığın boş görünüyor. ${formatDate(autoBackupDate(found.name))} tarihli otomatik yedek geri yüklensin mi?`,
      ok: 'Geri yükle',
      cancel: 'Şimdi değil',
    });
    if (!yes) {
      await backups.decline(found.name);
      return false;
    }
    await restore(found.data);
    return true;
  } catch (err) {
    toast(`Yedek geri yüklenemedi: ${err.message}`);
    return false;
  }
}
