// Sesli okuma: ekrandaki metni cümle cümle okur, okunan cümleyi işaretler ve ekranda tutar.
// Ekran kapalıyken de sürer (ReadAloudService): o sırada kaydırma olayı ve çizim yoktur, sayaçlar yavaştır;
// bu yüzden her şey konuşma motorundan gelen cümle olaylarıyla yürür.
import { buildQueue, findChunk, isSpeechSupported, onSpeech, openVoiceSettings, setSpeechSession, speak, stopSpeech } from '../lib/speech.js';
import { htmlLang } from '../lib/i18n.js';
import { formatRate, nextRate } from '../lib/prefs.js';
import { setMayDarken } from '../lib/wake.js';
import { CHAPTER_END, createSleepTimer, SLEEP_MINUTES } from '../lib/sleep-timer.js';
import { askChoice, askConfirm } from './confirm.js';
import { paintRanges, textRange } from './text-range.js';

const $ = (sel) => document.querySelector(sel);
const TITLE = -1; // bölüm başlığının paragraf numarası
const HIGHLIGHT = 'read-aloud';
const SETTLE_MS = 300; // art arda dokunuşlar bitince konuş: her başlatma motorda yarım saniye sürebilir, birikmesin
const BOTTOM_PX = 90; // alttaki düğmelerin kapladığı yer
const TOP_PX = 72;
const SYNC_MS = 30_000; // ekran kapalıyken okunan yer bu aralıkla kaydedilir
const MOON = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z"/></svg>';

// deps: { getPrefs, update, toast, isReading, pager, getLang, getChapter, languageName, openNext, syncProgress, onStart, onModeChange }
export function createReadAloud(deps) {
  const box = $('#readAloud');
  const toggleBtn = $('#readAloudToggle');
  const supported = isSpeechSupported();
  let mode = 'off'; // 'off' | 'playing' | 'paused'
  let queue = [];
  let index = 0;
  let settleTimer = null;
  let advancing = false; // sonraki bölüm açılıyor: ekran değişse de okuma kapanmaz
  let held = false; // telefon görüşmesi gibi kısa bir ara; bitince kendiliğinden sürer
  let unattended = 0; // kullanıcı bir şeye dokunmadan geçilen bölüm sayısı
  let missedNote = ''; // ekran kapalıyken durduysa nedeni dönünce gösterilir
  let lastSync = 0;
  const sleep = createSleepTimer(() => Date.now());
  let session = 0; // her başlatmada artar; eski okumadan geç gelen olaylar yok sayılır

  // Arka planda okurken sayfa kendini görünür sanır (ReadAloudPlugin.keepPageAwake); asıl durumu telefon bildirir
  let inBackground = false;
  const isHidden = () => inBackground || document.visibilityState === 'hidden';
  const note = (text) => {
    if (isHidden()) missedNote = text;
    else deps.toast(text);
  };

  // ---------- Metin ve ekran ----------
  const elementOf = (bi) => (bi === TITLE ? $('#reader .chapter-title') : $(`#reader .para[data-bi="${bi}"]`));

  const readQueue = () => {
    const paragraphs = Array.from(document.querySelectorAll('#reader .chapter-title, #reader .para[data-bi]'), (el) => ({
      bi: el.dataset.bi === undefined ? TITLE : Number(el.dataset.bi),
      text: el.textContent,
    }));
    return buildQueue(paragraphs, deps.getLang());
  };

  // Parçanın ekrandaki aralığı
  function rangeOf(chunk, from = chunk.start, to = chunk.end) {
    const root = chunk && elementOf(chunk.bi);
    return root ? textRange(root, from, to) : null;
  }

  function mark() {
    const range = mode === 'off' ? null : rangeOf(queue[index]);
    paintRanges(HIGHLIGHT, range ? [range] : []);
  }

  const rectsOf = (range) => Array.from(range?.getClientRects() || []).filter((r) => r.width > 0);

  function isVisible(rect) {
    if (deps.pager.isEnabled()) return deps.pager.pageOfRect(rect) === deps.pager.page();
    return rect.bottom > TOP_PX && rect.top < window.innerHeight - BOTTOM_PX;
  }

  // offset: cümlenin içinde okunan yer (cümle sonraki sayfaya ya da ekranın altına taşıyorsa)
  function reveal(offset = 0) {
    const chunk = queue[index];
    if (!chunk) return;
    const from = Math.min(chunk.start + offset, chunk.end - 1);
    const rect = rectsOf(rangeOf(chunk, from, from + 1))[0] || rectsOf(rangeOf(chunk))[0];
    if (!rect || isVisible(rect)) return;
    if (deps.pager.isEnabled()) deps.pager.goToPage(deps.pager.pageOfRect(rect));
    else window.scrollTo({ top: Math.max(0, window.scrollY + rect.top - window.innerHeight * 0.25) });
  }

  // Kullanıcı başka yere baktıysa ya da metin seçiyorsa sayfa altından çekilmez
  const isFollowing = (chunk) =>
    isHidden() || (!String(document.getSelection()).trim() && !document.querySelector('dialog[open]') && rectsOf(rangeOf(chunk)).some(isVisible));

  // Ekranda başlayan ilk cümle; yoksa ekranda görünen ilk cümle
  function firstOnScreen() {
    const starts = queue.findIndex((c) => rectsOf(rangeOf(c, c.start, c.start + 1)).some(isVisible));
    if (starts >= 0) return starts;
    return Math.max(0, queue.findIndex((c) => rectsOf(rangeOf(c)).some(isVisible)));
  }

  // ---------- Denetim ----------
  function render() {
    const visible = supported && deps.isReading();
    box.hidden = !visible;
    box.classList.toggle('is-open', mode !== 'off');
    document.body.classList.toggle('reading-aloud', visible && mode !== 'off');
    toggleBtn.classList.toggle('is-playing', mode === 'playing');
    toggleBtn.setAttribute('aria-label', { off: 'Sesli oku', playing: 'Duraklat', paused: 'Okumayı sürdür' }[mode]);
    $('#readAloudRate').textContent = formatRate(deps.getPrefs().ttsRate);
    renderSleep();
  }

  function renderSleep() {
    const btn = $('#readAloudSleep');
    const minutes = sleep.minutesLeft();
    const time = minutes === null ? '' : `${minutes} dk`;
    const label = sleep.isChapterEnd() ? 'Bölüm bitince' : time;
    btn.innerHTML = MOON;
    btn.append(sleep.isChapterEnd() ? 'Bölüm' : time); // dar ekrana sığsın
    btn.classList.toggle('is-set', sleep.isSet());
    btn.setAttribute('aria-label', label ? `Uyku zamanlayıcısı: ${label}` : 'Uyku zamanlayıcısı');
  }

  // Bildirim ve kilit ekranı
  function showSession() {
    const chapter = deps.getChapter();
    setSpeechSession({ state: mode, title: chapter?.titleTr || chapter?.title || '', text: chapter?.novel?.title || '' })
      ?.catch((err) => console.warn('[sesli okuma]', err.message));
  }

  function setSleep(choice) {
    sleep.set(choice);
    setMayDarken(mode === 'playing' && sleep.isSet());
    renderSleep();
  }

  function setMode(next) {
    mode = next;
    setMayDarken(mode === 'playing' && sleep.isSet());
    showSession();
    deps.onModeChange();
    mark();
    render();
  }

  async function explainFailure(code) {
    if (code === 'STOPPED') return;
    if (code !== 'NO_VOICE' && code !== 'NO_ENGINE') {
      deps.toast(code === 'BUSY' ? 'Ses şu an başka bir uygulamada kullanılıyor' : 'Sesli okuma başlatılamadı. Yeniden dene.');
      return;
    }
    const open = await askConfirm({
      title: code === 'NO_ENGINE' ? 'Konuşma motoru yok' : `${deps.languageName(deps.getLang())} sesi yok`,
      message: 'Sesli okuma telefonun kendi seslerini kullanır. Uygulama ses indirmez; telefonun ses ayarlarından bu dilin sesini kurabilirsin.',
      ok: 'Ses ayarlarını aç',
    });
    if (open) await openVoiceSettings();
  }

  async function playFrom(i) {
    if (!queue[i]) return;
    held = false;
    if (sleep.isDue()) sleep.set(null); // süre duraklatılmışken doldu, kullanıcı yeniden başlattı
    clearTimeout(settleTimer);
    const current = ++session;
    index = i;
    deps.onStart();
    setMode('playing');
    reveal();
    try {
      await speak({
        session: current, lang: htmlLang(deps.getLang()), rate: deps.getPrefs().ttsRate, from: i, items: queue.slice(i).map((c) => c.text),
      });
    } catch (err) {
      if (current !== session) return;
      if (err.code === 'BUSY') setMode('paused');
      else stop();
      await explainFailure(err.code);
    }
  }

  function silence() {
    clearTimeout(settleTimer);
    session += 1;
    stopSpeech()?.catch((err) => console.warn('[sesli okuma]', err.message));
  }

  // Cümle atlama ve hız düğmeleri: işaret hemen taşınır, ses dokunuşlar durunca başlar
  function playSoon(i) {
    silence();
    index = i;
    setMode('playing');
    reveal();
    settleTimer = setTimeout(() => playFrom(i), SETTLE_MS);
  }

  function pause() {
    if (held) silence();
    held = false;
    if (mode !== 'playing') return;
    silence();
    syncProgress();
    setMode('paused');
  }

  function syncProgress() {
    lastSync = Date.now();
    if (isHidden()) deps.syncProgress();
  }

  function stop() {
    if (mode === 'off') return render();
    silence();
    held = false;
    sleep.set(null);
    setMode('off');
    queue = [];
  }

  function start(find) {
    queue = readQueue();
    if (queue.length === 0) return deps.toast('Bu bölümde okunacak metin yok');
    return playFrom(find());
  }

  // Okuma ekranından çıkıldı; sonraki bölüm açılırken araya giren "yükleniyor" ekranı sayılmaz
  const leave = () => (advancing ? render() : stop());

  // Bölüm bitti: bildirim ve ses odağı bırakılmadan sonrakine geçilir (ekran kapalıyken yeniden alınamaz)
  async function finish() {
    syncProgress();
    if (sleep.isChapterEnd()) return stop();
    advancing = true;
    let next = {};
    try {
      next = await deps.openNext({ unattended });
    } finally {
      advancing = false;
      const isOpen = next.url && deps.isReading() && deps.getChapter()?.url === next.url;
      if (!isOpen) stop();
    }
    if (next.reason) note(next.reason);
    if (mode === 'off') return;
    unattended += 1;
    queue = readQueue();
    index = 0;
    if (queue.length === 0) {
      stop();
      return note('Bu bölümde okunacak metin yok');
    }
    if (sleep.isDue()) {
      pause(); // süre bölüm açılırken doldu
      setSleep(null);
    }
    if (mode === 'playing') return playFrom(0);
    mark(); // açılırken duraklatıldı
    showSession();
  }

  // Cümle bitti; süre dolduysa sonrakine geçilmez
  function onSentenceDone(e) {
    if (sleep.isDue()) {
      index = Math.min(e.index + 1, queue.length - 1);
      pause();
      setSleep(null);
      return;
    }
    if (e.index === queue.length - 1) finish().catch((err) => console.warn('[sesli okuma]', err.message));
  }

  function hold() {
    if (mode !== 'playing') return;
    clearTimeout(settleTimer);
    session += 1;
    held = true;
    setMode('paused');
  }

  function regain() {
    if (!held) return;
    held = false;
    if (sleep.isDue()) return pause();
    if (advancing) setMode('playing'); // bölüm açılınca baştan okunacak
    else playFrom(index);
  }

  // Bildirim, kilit ekranı, kulaklık
  function onCommand(command) {
    unattended = 0;
    if (command === 'stop') return stop();
    if (command === 'pause') return pause();
    if (mode === 'off') return;
    if (command === 'play') {
      if (mode === 'playing') return;
      if (advancing) setMode('playing');
      else playFrom(index);
    } else if (!advancing) step(command === 'next' ? 1 : -1);
  }

  function onEvent(e) {
    if (e.type === 'command') return onCommand(e.command);
    if (e.type === 'background' || e.type === 'foreground') {
      inBackground = e.type === 'background';
      return onReturn();
    }
    if (e.type === 'interrupted') return pause();
    if (e.type === 'held') return hold();
    if (e.type === 'regained') return regain();
    if (e.session !== session || mode !== 'playing') return;
    if (e.type === 'start') {
      const follow = e.index === index || isFollowing(queue[index]);
      index = e.index;
      mark();
      if (follow) reveal();
      renderSleep();
      if (Date.now() - lastSync > SYNC_MS) syncProgress();
    } else if (e.type === 'range') {
      if (isFollowing(queue[index])) reveal(e.offset);
    } else if (e.type === 'done') {
      onSentenceDone(e);
    } else if (e.type === 'error') {
      pause();
      note('Konuşma motoru durdu. Sürdürmek için ▶ düğmesine dokun.');
    }
  }

  // Ekrana dönüldü: neden durduğu söylenir, okunan cümle gösterilir
  function onReturn() {
    if (isHidden()) return;
    unattended = 0;
    if (missedNote) deps.toast(missedNote);
    missedNote = '';
    if (mode === 'off') return;
    mark();
    reveal();
  }

  async function chooseSleep() {
    const choice = await askChoice({
      title: 'Okuma ne zaman dursun?',
      options: [
        ...SLEEP_MINUTES.map((m) => ({ value: m, label: `${m} dakika sonra` })),
        { value: CHAPTER_END, label: 'Bölüm bitince' },
        ...(sleep.isSet() ? [{ value: 'off', label: 'Zamanlayıcıyı kapat' }] : []),
      ],
    });
    if (choice && mode !== 'off') setSleep(choice === 'off' ? null : choice);
  }

  const step = (delta) => playSoon(Math.max(0, Math.min(queue.length - 1, index + delta)));

  if (supported) {
    stopSpeech().catch(() => {}); // sayfa yenilendiyse motor hâlâ konuşuyor olabilir
    setSpeechSession({ state: 'off' }).catch(() => {});
    onSpeech(onEvent);
    toggleBtn.addEventListener('click', () => {
      if (mode === 'playing') pause();
      else if (advancing) setMode('playing'); // bölüm açılınca baştan okunacak
      else if (mode === 'paused') playFrom(index);
      else start(firstOnScreen);
    });
    $('#readAloudPrev').addEventListener('click', () => !advancing && step(-1));
    $('#readAloudNext').addEventListener('click', () => !advancing && step(1));
    $('#readAloudStop').addEventListener('click', stop);
    $('#readAloudSleep').addEventListener('click', chooseSleep);
    $('#readAloudRate').addEventListener('click', () => {
      deps.update({ ttsRate: nextRate(deps.getPrefs().ttsRate) });
      render();
      if (mode === 'playing') playSoon(index); // motor hızı ancak yeni cümlede değiştirir
    });
    document.addEventListener('visibilitychange', onReturn);
  }

  return {
    supported,
    isRunning: () => mode === 'playing',
    pause,
    stop,
    leave,
    refresh: render,
    // Seçilen yerdeki cümleden başla
    startAt: (bi, offset) => start(() => Math.max(0, findChunk(queue, bi, offset))),
    // Bölüm yeniden çizildi (vurgu, sözlük, EN): işaret yeni metne konur; metin değiştiyse aynı yerden yeni metinle sürer
    onRendered() {
      if (mode === 'off' || advancing) return;
      const before = queue;
      const at = queue[index];
      queue = readQueue();
      if (queue.length === before.length && queue.every((c, i) => c.text === before[i].text)) return mark();
      index = Math.max(0, findChunk(queue, at.bi, at.start));
      if (mode === 'playing') playFrom(index);
      else mark();
    },
  };
}
