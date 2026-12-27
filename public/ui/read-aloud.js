// Sesli okuma: ekrandaki metni cümle cümle okur, okunan cümleyi işaretler ve ekranda tutar.
import { buildQueue, findChunk, isSpeechSupported, onSpeech, openVoiceSettings, speak, stopSpeech } from '../lib/speech.js';
import { htmlLang } from '../lib/i18n.js';
import { formatRate, nextRate } from '../lib/prefs.js';
import { setKeepAwake } from '../lib/wake.js';
import { askConfirm } from './confirm.js';

const $ = (sel) => document.querySelector(sel);
const TITLE = -1; // bölüm başlığının paragraf numarası
const HIGHLIGHT = 'read-aloud';
const SETTLE_MS = 300; // art arda dokunuşlar bitince konuş: motor her yarım kalan isteği sırayla kapatır, birikirse saniyelerce susar
const BOTTOM_PX = 90; // alttaki düğmelerin kapladığı yer
const TOP_PX = 72;


// deps: { getPrefs, update, toast, isReading, pager, getLang, getChapter, languageName, openNext, onStart }
export function createReadAloud(deps) {
  const box = $('#readAloud');
  const toggleBtn = $('#readAloudToggle');
  const supported = isSpeechSupported();
  let mode = 'off'; // 'off' | 'playing' | 'paused'
  let queue = [];
  let index = 0;
  let settleTimer = null;
  let session = 0; // her başlatmada artar; eski okumadan geç gelen olaylar yok sayılır

  // ---------- Metin ve ekran ----------
  const elementOf = (bi) => (bi === TITLE ? $('#reader .chapter-title') : $(`#reader .para[data-bi="${bi}"]`));

  const readQueue = () => {
    const paragraphs = Array.from(document.querySelectorAll('#reader .chapter-title, #reader .para[data-bi]'), (el) => ({
      bi: el.dataset.bi === undefined ? TITLE : Number(el.dataset.bi),
      text: el.textContent,
    }));
    return buildQueue(paragraphs, deps.getLang());
  };

  // Parçanın ekrandaki aralığı (vurgu, italik ve sözlük işaretleri metni düğümlere böler)
  function rangeOf(chunk, from = chunk.start, to = chunk.end) {
    const root = chunk && elementOf(chunk.bi);
    if (!root) return null;
    const range = document.createRange();
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let pos = 0;
    let started = false;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const end = pos + node.data.length;
      if (!started && from < end) {
        range.setStart(node, from - pos);
        started = true;
      }
      if (started && to <= end) {
        range.setEnd(node, to - pos);
        return range;
      }
      pos = end;
    }
    return null;
  }

  function mark() {
    if (!globalThis.CSS?.highlights) return; // eski WebView: işaret yok, okuma çalışır
    const range = mode === 'off' ? null : rangeOf(queue[index]);
    if (range) CSS.highlights.set(HIGHLIGHT, new Highlight(range));
    else CSS.highlights.delete(HIGHLIGHT);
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
    !String(document.getSelection()).trim() && !document.querySelector('dialog[open]') && rectsOf(rangeOf(chunk)).some(isVisible);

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
  }

  function setMode(next) {
    mode = next;
    setKeepAwake(mode === 'playing', 'tts');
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
      stop();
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
    if (mode !== 'playing') return;
    silence();
    setMode('paused');
  }

  function stop() {
    if (mode === 'off') return render();
    silence();
    setMode('off');
    queue = [];
  }

  function start(find) {
    queue = readQueue();
    if (queue.length === 0) return deps.toast('Bu bölümde okunacak metin yok');
    return playFrom(find());
  }

  async function finish() {
    stop();
    const url = await deps.openNext();
    if (url && deps.isReading() && deps.getChapter()?.url === url) start(() => 0);
  }

  function onEvent(e) {
    if (e.type === 'interrupted') return pause();
    if (e.session !== session || mode !== 'playing') return;
    if (e.type === 'start') {
      const follow = e.index === index || isFollowing(queue[index]);
      index = e.index;
      mark();
      if (follow) reveal();
    } else if (e.type === 'range') {
      if (isFollowing(queue[index])) reveal(e.offset);
    } else if (e.type === 'done' && e.index === queue.length - 1) {
      finish().catch((err) => console.warn('[sesli okuma]', err.message));
    } else if (e.type === 'error') {
      pause();
      deps.toast('Konuşma motoru durdu. Sürdürmek için ▶ düğmesine dokun.');
    }
  }

  const step = (delta) => playSoon(Math.max(0, Math.min(queue.length - 1, index + delta)));

  if (supported) {
    stopSpeech().catch(() => {}); // sayfa yenilendiyse motor hâlâ konuşuyor olabilir
    onSpeech(onEvent);
    toggleBtn.addEventListener('click', () => {
      if (mode === 'playing') pause();
      else if (mode === 'paused') playFrom(index);
      else start(firstOnScreen);
    });
    $('#readAloudPrev').addEventListener('click', () => step(-1));
    $('#readAloudNext').addEventListener('click', () => step(1));
    $('#readAloudStop').addEventListener('click', stop);
    $('#readAloudRate').addEventListener('click', () => {
      deps.update({ ttsRate: nextRate(deps.getPrefs().ttsRate) });
      render();
      if (mode === 'playing') playSoon(index); // motor hızı ancak yeni cümlede değiştirir
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') pause();
    });
  }

  return {
    supported,
    isRunning: () => mode === 'playing',
    pause,
    stop,
    refresh: render,
    // Seçilen yerdeki cümleden başla
    startAt: (bi, offset) => start(() => Math.max(0, findChunk(queue, bi, offset))),
    // Bölüm yeniden çizildi (vurgu, sözlük, EN): işaret yeni metne konur; metin değiştiyse aynı yerden yeni metinle sürer
    onRendered() {
      if (mode === 'off') return;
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
