// Güncelleme arayüzü: kitaplığın üstündeki şerit ve Ayarlar → Yardım ve güncelleme kartı.
import { askConfirm } from './confirm.js';

const $ = (sel) => document.querySelector(sel);
const formatTime = (at) => new Date(at).toLocaleString('tr', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

export function updateStatusText({ phase, release, current, checkedAt, error, isSilent }, isOn) {
  if (error) return error;
  if (phase === 'checking') return 'Denetleniyor…';
  if (phase === 'downloading') return `${release.versionName} sürümü indiriliyor…`;
  if (phase === 'installing') return `${release.versionName} sürümü kuruluyor…`;
  if (phase === 'ready') return `${release.versionName} sürümü hazır.${isSilent && isOn ? ' Uygulamadan çıkınca kendiliğinden kurulur.' : ''}`;
  if (!current) return '';
  return checkedAt ? `Güncel. Son denetim: ${formatTime(checkedAt)}` : 'Henüz denetlenmedi.';
}

// deps: { updater, isOn(), toast }
export function createUpdateUi({ updater, isOn, toast }) {
  let isWaitingPermission = false;

  function render(state = updater.getState()) {
    const isReady = state.phase === 'ready';
    $('#updateBar').hidden = !isReady;
    if (isReady) $('#updateBarText').textContent = updateStatusText({ ...state, error: null }, isOn());
    $('#updateVersion').textContent = state.current ? `Yüklü sürüm: ${state.current.versionName}` : '';
    $('#updateStatus').textContent = updateStatusText(state, isOn());
    $('#updateCheck').disabled = ['checking', 'downloading', 'installing'].includes(state.phase);
    $('#updateInstall').hidden = !isReady;
    $('#updatePermission').hidden = state.canInstall;
  }

  async function askPermission() {
    const yes = await askConfirm({
      title: 'Bir kez izin gerekiyor',
      message: 'Android, uygulamanın kendini güncelleyebilmesi için izin istiyor. Açılan ekranda “Bu kaynaktan izin ver” seçeneğini aç, sonra geri dön.',
      ok: 'Ayarı aç',
      cancel: 'Şimdi değil',
    });
    if (!yes) return;
    isWaitingPermission = true;
    await updater.openPermission();
  }

  async function install() {
    const result = await updater.installNow();
    if (result === 'permission') await askPermission();
    if (result === 'busy') toast('Şu an süren bir iş var; bitince yeniden dene.');
    if (result === 'failed') toast('Güncelleme kurulamadı. Yeniden dene.');
  }

  // Uygulamaya dönülünce: izin verildiyse yarım kalan kurulum sürer
  async function onReturn() {
    if (!updater.isSupported) return;
    await updater.refreshInfo();
    if (!isWaitingPermission) return;
    isWaitingPermission = false;
    const { canInstall, phase } = updater.getState();
    if (canInstall && phase === 'ready') await install();
    else if (canInstall) toast('İzin verildi; güncellemeler kendiliğinden kurulur.');
  }

  $('#updateSetting').hidden = !updater.isSupported;
  $('#updateBarBtn').addEventListener('click', install);
  $('#updateInstall').addEventListener('click', install);
  $('#updatePermission').addEventListener('click', askPermission);
  $('#updateCheck').addEventListener('click', () => updater.check({ force: true }));

  return { render, onReturn };
}
