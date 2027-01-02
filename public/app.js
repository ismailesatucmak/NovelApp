import { applyGlossary, buildMatcher, entriesForNovel } from './lib/glossary.js';
import * as backend from './lib/backend.js';
import { loadPrefs, storePrefs, applyPrefs, sanitizePrefs, bindSettingsPanel, formatRate } from './lib/prefs.js';
import { createProgress } from './lib/progress.js';
import { setTargetLang, countWordsFor, htmlLang } from './lib/i18n.js';
import { setKeepAwake } from './lib/wake.js';
import { saveBackupFile, readBackupFile, backupFileName } from './lib/backup.js';
import * as novels from './lib/novels.js';
import { importBook, loadBookImage, withBookImages } from './lib/books.js';
import { cleanUnfinished, getComicLook, saveComicLook } from './lib/comics.js';
import { isSourcePage, loadSourcePage, setOpenChapter } from './lib/comic-sources.js';
import { isBookUrl, isPagedUrl, isSourceUrl } from './lib/parser.js';
import * as ann from './lib/annotations.js';
import { marksFor } from './lib/format.js';
import { isSpeechSupported, openVoiceSettings } from './lib/speech.js';
import { createStatsTracker } from './lib/stats.js';
import { listenOpenedFiles } from './lib/open-with.js';
import { createToc } from './ui/toc.js';
import { createAutoScroll } from './ui/autoscroll.js';
import { createReadAloud } from './ui/read-aloud.js';
import { createBookSearch, clearHits, markHits } from './ui/book-search.js';
import { createVolumeKeys, hasVolumeKeys } from './ui/volume-keys.js';
import { createDictionary } from './ui/dictionary.js';
import { closePdf, isPdfPage, loadPdfPage } from './lib/pdf-pages.js';
import { askChoice } from './ui/confirm.js';
import { createComic } from './ui/comic.js';
import { createPager } from './ui/paged.js';
import { createLibrary, spineColor } from './ui/library.js';
import { createGlossaryUi } from './ui/glossary-ui.js';
import { createHighlights, wrapRange } from './ui/highlights.js';
import { createNotebook } from './ui/notebook.js';
import { createBookmarks } from './ui/bookmarks.js';
import { createBookAdder } from './ui/add-book.js';
import { createDiscover } from './ui/discover.js';
import { createComicSearch } from './ui/comic-search.js';
import { createFallbackNotice } from './ui/engine-notice.js';
import { createVocab } from './ui/vocab.js';
import { createStatsView } from './ui/stats.js';
import { createOnboarding } from './ui/onboarding.js';
import { createSetup } from './ui/setup.js';
import { createLanguagePicker } from './ui/language.js';
import { setupBackButton } from './ui/backbutton.js';
import { ENGINE_LABELS, ENGINE_SHORT } from './lib/engines.js';
import { createDeepLSettings } from './ui/deepl-settings.js';
import { createBackupSettings, offerRestore } from './ui/backup-settings.js';
import { createUpdateUi } from './ui/update.js';
import { createUpdater } from './lib/updater.js';
import { fetchRelease } from './lib/http.js';
import { isBusy } from './lib/busy.js';
import { getValue, setValue } from './lib/db.js';

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

const SCREEN_SHARE = 0.85; // kaydırmalı okumada ses tuşu ekranın bu kadarını ilerletir
const MAX_UNATTENDED = 10; // kendiliğinden indirme açıkken uyuyan birinin kotası bitmesin
const LAYOUT_PREFS = ['fontSize', 'lineHeight', 'margin', 'font', 'justify'];
const TABS = ['library', 'notebook', 'vocab', 'stats'];
const ONBOARDED_KEY = 'novel-ceviri-onboarded';
const EXAMPLE_NOVEL = 'https://re-library.com/translations/a-wild-last-boss-appeared/';

const state = {
  chapter: null,
  glossary: [],
  highlights: [],
  prefs: loadPrefs(),
  openOriginals: new Set(), // aslı açılmış paragrafların blok numaraları (bu bölüm için)
};

const isReading = () => !$('#readerView').hidden;
const backups = backend.createBackups(() => state.prefs);

// ---------- Tercihler ----------
function savePrefs(patch) {
  const before = state.prefs;
  const next = sanitizePrefs({ ...before, ...patch });
  // Görünüm ya da okuma şekli değişince yerleşim değişir. Okunan yeri, yeni görünüm uygulanmadan ÖNCE yakala.
  const modeChanged = before.readingMode !== next.readingMode;
  const layoutChanged = LAYOUT_PREFS.some((k) => before[k] !== next[k]);
  const keep = state.chapter && isReading() && (modeChanged || layoutChanged) ? progress.capture() : null;

  state.prefs = next;
  storePrefs(state.prefs);
  applyPrefs(state.prefs);
  backend.setPrefetchEngine(state.prefs.prefetchEngine);
  backend.setDefaultEngine(state.prefs.defaultEngine);
  backend.setAutoDownload(state.prefs.autoDownload);
  $('#enToggle').setAttribute('aria-pressed', String(state.prefs.showEn));
  if (before.keepAwake !== state.prefs.keepAwake) setKeepAwake(state.prefs.keepAwake && (isReading() || comic.isOpen()));
  if (!state.prefs.focusMode) document.body.classList.remove('chrome-hidden');
  if (keep) {
    if (modeChanged) applyReadingMode();
    else pager.layout();
    progress.restore($('#reader'), keep);
  }
  autoScroll?.refresh();
  volumeKeys?.refresh();
}

// B3: okuma istatistikleri (sadece okuma ekranında ve kullanıcı etkinken)
const stats = createStatsTracker();

const progress = createProgress({
  getPrefs: () => state.prefs,
  update: (patch) => savePrefs(patch),
  savePosition: backend.savePosition,
  isAutoScrolling: () => Boolean(autoScroll?.isRunning() || readAloud?.isRunning()),
  onRead: (url, pos, info) => {
    stats.onRead(url, pos, info);
    bookmarks.refresh();
  },
});

// Yer imi çizgi romanda sayfayı, metinde paragrafı işaretler
const readingPlace = () => (comic.isOpen() ? comic : progress);
const bookmarks = createBookmarks({
  getChapter: () => state.chapter,
  isReading: () => isReading() || comic.isOpen(),
  progress: { capture: () => readingPlace().capture(), isOnScreen: (pos) => readingPlace().isOnScreen(pos) },
  toast,
});

const comic = createComic({
  loadImage: (src, options) => {
    if (isSourcePage(src)) return loadSourcePage(src, options);
    return isPdfPage(src) ? loadPdfPage(src, options) : loadBookImage(src);
  },
  canRetry: isSourcePage,
  savePosition: backend.savePosition,
  saveView: saveComicLook,
  onRead: stats.onRead,
  onLeave: () => (history.state?.inApp ? history.back() : renderHome('library')),
  onChapter: (direction) => {
    const target = direction > 0 ? state.chapter?.next : state.chapter?.prev;
    if (target) openChapter(target, { push: false, keep: { bi: direction > 0 ? 0 : Infinity } });
    return Boolean(target);
  },
  onChange: () => {
    bookmarks.refresh();
    volumeKeys?.refresh();
  },
  toast,
});

// O7: sayfalı okuma. Son sayfadan ileri gidince sonraki bölüm, ilk sayfadan geri gidince önceki bölüm açılır.
const pager = createPager({
  readerEl: $('#reader'),
  onTurn: () => progress.pageChanged(),
  onEdge: (direction) => {
    const target = direction === 'next' ? state.chapter?.next : state.chapter?.prev;
    if (target) openChapter(target, { push: false });
    else toast(direction === 'next' ? 'Bu son bölüm' : 'Bu ilk bölüm');
  },
});

// O9: otomatik kaydırma (sadece kaydırmalı modda)
let autoScroll = null;
let readAloud = null;
let volumeKeys = null;
// Pencere ya da ayar açılınca kendiliğinden ilerleyen her şey durur
const stopMotion = () => {
  autoScroll?.stop();
  readAloud?.pause();
};

function applyReadingMode() {
  const paged = state.prefs.readingMode === 'paged' && isReading();
  if (paged) {
    window.scrollTo({ top: 0 });
    pager.enable();
    progress.setPager(pager);
  } else {
    pager.disable();
    progress.setPager(null);
  }
  autoScroll?.refresh();
}

// Aynı bölümü yeniden çizerken ya da yerleşim değişirken okunan yerde kal
function keepPosition(fn) {
  const pos = progress.capture();
  fn();
  progress.restore($('#reader'), pos);
}

// ---------- Görünümler ----------
function show(view) {
  if (view !== 'comic') {
    comic.close();
    closePdf();
    setOpenChapter(null);
    setSystemBarsDark(false);
  }
  if (view !== 'reader') {
    autoScroll?.stop();
    readAloud?.leave();
    progress.detach();
    pager.disable();
    progress.setPager(null);
    setKeepAwake(false);
    stats.pause();
    highlights.hideBar();
  }
  $('#home').hidden = view !== 'home';
  $('#tocView').hidden = view !== 'toc';
  $('#readerView').hidden = view !== 'reader';
  $('#status').hidden = view !== 'status';
  readAloud?.refresh();
  volumeKeys?.refresh();
  autoScroll?.refresh(); // otomatik kaydırma düğmesi sadece okuyucuda görünsün
  bookmarks.refresh();
}

// Çizgi roman ekranı siyahtır: saat ve pil simgeleri açık renk olur
let areBarsDark = false;
function setSystemBarsDark(on) {
  if (on === areBarsDark) return;
  areBarsDark = on;
  const bars = globalThis.Capacitor?.isNativePlatform?.() ? globalThis.Capacitor.Plugins?.SystemBars : null;
  bars?.setStyle({ style: on ? 'DARK' : 'DEFAULT' }).catch((err) => console.warn(`[durum çubuğu] ${err.message}`));
}

function setStatus(text, isError = false) {
  show('status');
  $('#statusText').textContent = text;
  $('#status').classList.toggle('is-error', isError);
}

let toastTimer;
function toast(text) {
  const box = $('#toast');
  box.textContent = text;
  box.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { box.hidden = true; }, 2600);
}

// O novel'da geçerli sözlük girdileri (genel + novel'a özel)
// Şu anki çeviri dili
const lang = () => state.prefs.targetLang;
const glossaryFor = (novelUrl, l = lang()) => entriesForNovel(state.glossary, novelUrl || null, l);
// Metne sözlüğü uygular; Defter/Kelimeler gibi yerlerde öğenin kendi dili verilir
const glossed = (text, novelUrl, l = lang()) =>
  applyGlossary(text || '', [], buildMatcher(glossaryFor(novelUrl, l), l)).map((p) => p.text).join('');
const currentNovel = () => state.chapter?.novel || null;

// ---------- Ana sayfa sekmeleri ----------
let activeTab = 'library';

function renderTab(tab) {
  if (tab === 'library') return library.render();
  if (tab === 'notebook') return notebook.render();
  if (tab === 'vocab') return vocab.render();
  return statsView.render();
}

async function renderHome(tab = activeTab, { push = false } = {}) {
  activeTab = TABS.includes(tab) ? tab : 'library';
  state.chapter = null;
  show('home');
  for (const btn of $$('.home-tabs [data-tab]')) btn.setAttribute('aria-selected', String(btn.dataset.tab === activeTab));
  for (const t of TABS) $(`#tab-${t}`).hidden = t !== activeTab;
  document.title = `${$(`.home-tabs [data-tab="${activeTab}"]`).textContent} · Novel Çeviri`;
  const target = activeTab === 'library' ? location.pathname : `${location.pathname}?tab=${activeTab}`;
  if (push) history.pushState({ inApp: true }, '', target);
  else history.replaceState(history.state, '', target);
  await renderTab(activeTab);
}

const goHome = () => renderHome('library', { push: true });

// ---------- Okuyucu ----------
// Paragraf metnini sözlük uygulanmış parçalar halinde DOM'a yazar (innerHTML kullanılmaz); parçaları döndürür
function renderText(target, text, matcher) {
  const parts = applyGlossary(text, [], matcher);
  target.replaceChildren(...parts.map((p) => {
    if (!p.entryId) return document.createTextNode(p.text);
    const span = document.createElement('span');
    span.className = 'term';
    span.dataset.entryId = p.entryId;
    span.title = `Çeviride: “${p.original}” — düzenlemek için tıkla`;
    span.textContent = p.text;
    return span;
  }));
  return parts;
}

// Kitaptaki italik ve kalın yazı (kaynak metindeki konumlar ekrandakine çevrilir)
function renderMarks(target, block, text, parts) {
  for (const [start, end, kind] of marksFor(block, text)) {
    const from = ann.rawToRendered(parts, start, 'start');
    const to = ann.rawToRendered(parts, end, 'end');
    wrapRange(target, from, to, () => document.createElement(kind === 'b' ? 'strong' : 'em'));
  }
}

const verseClass = (b) => (b.verse ? ` verse${b.verse === 2 ? ' verse-end' : ''}` : '');

function originalNode(block, bi) {
  const en = document.createElement('p');
  en.className = `para-en${verseClass(block)}`;
  en.lang = 'en';
  en.dataset.of = String(bi);
  en.textContent = block.en;
  renderMarks(en, block, block.en, [{ text: block.en }]);
  return en;
}

// O8: Paragrafa dokununca sadece o paragrafın İngilizce aslını aç/kapat
function toggleOriginal(para) {
  const bi = Number(para.dataset.bi);
  const block = state.chapter?.blocks[bi];
  if (!block || state.prefs.showEn || state.chapter.sourceOnly) return;
  const existing = para.nextElementSibling?.matches(`.para-en[data-of="${bi}"]`) ? para.nextElementSibling : null;
  const apply = () => {
    if (existing) {
      existing.remove();
      state.openOriginals.delete(bi);
    } else {
      para.after(originalNode(block, bi));
      state.openOriginals.add(bi);
    }
  };
  if (pager.isEnabled()) {
    keepPosition(apply);
  } else {
    apply();
    progress.refresh();
  }
}

// Bölüm açıkken (sözlük, vurgu ya da EN değişince) okunan yeri koruyarak yeniden çiz
function rerenderChapter() {
  if (state.chapter && isReading()) keepPosition(renderChapter);
  else renderChapter();
}

function renderChapter() {
  const ch = state.chapter;
  if (!ch) return;
  const matcher = buildMatcher(glossaryFor(ch.novel?.url), lang());
  // Heceleme ve yazı yönü: okuyucu çeviri dilinde; sağdan sola dillerde her paragraf kendi yönünü bulur
  $('#reader').lang = htmlLang(lang());
  const nodes = [];

  if (ch.novel?.title) {
    const crumb = document.createElement('button');
    crumb.type = 'button';
    crumb.className = 'novel-crumb';
    crumb.textContent = ch.novel.title;
    crumb.title = 'Bölüm listesi';
    crumb.addEventListener('click', () => toc.open(ch.novel.url));
    nodes.push(crumb);
  }

  const h1 = document.createElement('h1');
  h1.className = 'chapter-title';
  h1.dir = 'auto';
  renderText(h1, ch.titleTr || ch.title, matcher);
  const orig = document.createElement('p');
  orig.className = 'chapter-orig';
  orig.textContent = ch.sourceOnly ? '' : ch.title;
  if (ch.engine) {
    const tag = document.createElement('span');
    tag.className = 'engine-tag';
    tag.textContent = ENGINE_LABELS[ch.engine] || ch.engine;
    orig.append(' · ', tag);
  }
  nodes.push(h1, orig);
  const actions = engineActions(ch);
  if (actions) nodes.push(actions);

  ch.blocks.forEach((b, bi) => {
    if (b.type === 'hr') {
      const hr = document.createElement('hr');
      hr.className = 'scene-break';
      hr.dataset.bi = String(bi);
      nodes.push(hr);
    } else if (b.type === 'img') {
      const img = document.createElement('img');
      img.src = b.src;
      img.alt = '';
      img.loading = 'lazy';
      img.referrerPolicy = 'no-referrer';
      img.dataset.bi = String(bi);
      nodes.push(img);
    } else {
      const p = document.createElement('p');
      p.className = b.heading ? 'para para-heading' : `para${verseClass(b)}`;
      p.dir = 'auto';
      p.dataset.bi = String(bi);
      p.dataset.words = String(countWordsFor(b.tr || b.en, lang()));
      const parts = renderText(p, b.tr || b.en, matcher);
      renderMarks(p, b, b.tr || b.en, parts);
      highlights.decorate(p, bi, parts);
      nodes.push(p);
      if (!ch.sourceOnly && (state.prefs.showEn || state.openOriginals.has(bi))) nodes.push(originalNode(b, bi));
    }
  });
  $('#reader').replaceChildren(...nodes);
  if (pager.isEnabled()) pager.layout();
  readAloud?.onRendered();

  for (const btn of $$('[data-nav="prev"]')) btn.disabled = !ch.prev;
  for (const btn of $$('[data-nav="next"]')) btn.disabled = !ch.next;
  const isBook = isBookUrl(ch.url);
  $('[data-nav="source"]').hidden = isBook;
  if (!isBook) $('[data-nav="source"]').href = ch.url;
  $('#retranslateBtn').hidden = Boolean(ch.sourceOnly);
  document.title = `${ch.titleTr || ch.title} · Novel Çeviri`;
}

// Bölüm başında: aynı bölümün diğer çevirisine geç / "DeepL ile yeniden çevir" (okunan yer korunur)
function engineActions(ch) {
  const choices = (ch.otherEngines || []).map((e) => ({ engine: e, label: `${ENGINE_SHORT[e] || e} çevirisini göster` }));
  if (state.deeplUsable && !ch.sourceOnly && ch.engine !== 'deepl' && !choices.some((c) => c.engine === 'deepl')) {
    choices.push({ engine: 'deepl', label: 'DeepL ile yeniden çevir' });
  }
  if (choices.length === 0) return null;
  const row = document.createElement('div');
  row.className = 'engine-actions';
  for (const c of choices) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'chip-btn';
    btn.textContent = c.label;
    btn.addEventListener('click', () => {
      const keep = progress.capture();
      openChapter(ch.url, { push: false, keep, engine: c.engine, forceEngine: true });
    });
    row.append(btn);
  }
  return row;
}

const fallbackNotice = createFallbackNotice(backend.deepl);
let loadToken = 0;
let releaseImages = () => {};
function loadingText(url, refresh) {
  if (isPagedUrl(url)) return 'Açılıyor…';
  const target = languagePicker.name(lang());
  if (isBookUrl(url)) return `Bölüm hazırlanıyor… (ilk açılışta ${target} diline çevrilir)`;
  return refresh ? 'Yeniden çekiliyor ve çevriliyor…' : `Bölüm çekiliyor ve ${target} diline çevriliyor… (ilk seferde birkaç saniye sürebilir)`;
}
// Çizgi roman kendi ekranında açılır: metin, çeviri ve sözlük araçları orada yoktur
async function showComic(chapter, { token, at, keep }) {
  const [saved, savedLook] = await Promise.all([backend.getPosition(chapter.url).catch(() => null), getComicLook(chapter.novel.url)]);
  if (token !== loadToken) return;
  show('comic');
  setSystemBarsDark(true);
  setOpenChapter(isSourceUrl(chapter.url) ? chapter.url : null);
  if (comic.open(chapter, { saved, target: keep || at, savedLook })) toast('Kaldığın yerden devam ediliyor');
  document.title = `${chapter.title} · Novel Çeviri`;
  setKeepAwake(state.prefs.keepAwake);
  volumeKeys?.refresh();
}

// at: belirli bir yere git ({ bi, ratio }; Defter / Kelimeler'den "Git")
// keep: dil değişince okunan yerde kal ({ bi, ratio })
async function openChapter(url, { refresh = false, push = true, at = null, keep = null, engine = 'auto', forceEngine = false } = {}) {
  const token = ++loadToken;
  highlights.hideBar();
  clearHits();
  if (forceEngine) setStatus(`${ENGINE_LABELS[engine] || engine} ile çevriliyor…`);
  else if (!comic.isOpen()) setStatus(loadingText(url, refresh)); // çizgi romanda bölüm geçişi anlıktır, ekran kararmasın
  try {
    const opened = await backend.openChapter(url, { refresh, record: !at, engine, forceEngine });
    const { chapter, release } = isPagedUrl(opened.url) ? { chapter: opened, release: () => {} } : await withBookImages(opened);
    if (token !== loadToken) return release();
    releaseImages();
    releaseImages = release;
    // Başka bölüme geçince açılmış paragraf asılları sıfırlanır
    if (state.chapter?.url !== chapter.url || refresh) state.openOriginals = new Set();
    state.chapter = chapter;
    library.showKindOf(chapter.url);
    savePrefs({ lastUrl: chapter.url });
    const target = `${location.pathname}?u=${encodeURIComponent(chapter.url)}`;
    if (push) history.pushState({ inApp: true }, '', target);
    else history.replaceState(history.state, '', target);
    if (isPagedUrl(chapter.url)) return await showComic(chapter, { token, at, keep });
    const saved = keep
      ? { bi: keep.bi, ratio: keep.ratio, pct: 0.5 }
      : at
        ? { bi: (at.hl && ann.locateHighlight(chapter.blocks, at.hl)?.bi) ?? at.bi, ratio: at.ratio, pct: 0.5 }
        : refresh
          ? null
          : await backend.getPosition(chapter.url).catch(() => null);
    if (token !== loadToken) return;
    // "DeepL ile yeniden çevir" sadece DeepL gerçekten kullanılabiliyorsa (anahtar var, kota bitmedi, dil destekli)
    state.deeplUsable = await backend.deepl.engine.isAvailable(lang()).catch(() => false);
    renderChapter();
    show('reader');
    applyReadingMode();
    if (progress.attach(chapter.url, $('#reader'), saved) && !at && !keep) toast('Kaldığın yerden devam ediliyor');
    const notice = await fallbackNotice(chapter);
    if (notice) toast(notice);
    setKeepAwake(state.prefs.keepAwake);
  } catch (err) {
    if (token !== loadToken) return;
    setStatus(err.message, true);
  }
}

// Sesli okuma bölümü bitirince: hazır olan sonraki bölümü baştan açar → { url } ya da { reason: neden açılmadığı }
// unattended: ekrana dokunulmadan art arda geçilen bölüm sayısı
async function openNextToRead({ unattended }) {
  const next = state.chapter?.next;
  const token = loadToken;
  if (!next) return { reason: 'Bu son bölüm; okunacak başka bölüm yok' };
  if (state.prefs.autoDownload && unattended >= MAX_UNATTENDED) {
    return { reason: `Ekrana dokunulmadan ${MAX_UNATTENDED} bölüm okundu. Boşuna bölüm indirilmesin diye durdu.` };
  }
  const ready = await backend.isChapterReady(next);
  if (token !== loadToken) return {}; // bu arada kullanıcı başka yere geçti
  if (!ready) return { reason: 'Bölüm bitti. Sonraki bölüm telefonda hazır değil; açmak için “Sonraki”ye dokun.' };
  await openChapter(next, { push: false, keep: { bi: 0, ratio: 0 } });
  return { url: next };
}

const openChapterAt = (url, bi, ratio = 0, hl = null) => openChapter(url, { at: { bi, ratio, hl } });

// Kitap içi aramadan gelen sonuç: bölüm açılır, aranan yer işaretlenir ve ekrana getirilir
async function openSearchHit(url, hit, query) {
  await openChapterAt(url, hit.bi, hit.ratio);
  if (!isReading() || state.chapter?.url !== url) return;
  const rect = markHits(query, hit)?.getBoundingClientRect();
  if (!rect) return;
  if (pager.isEnabled()) pager.goToPage(pager.pageOfRect(rect));
  else window.scrollBy(0, rect.top - window.innerHeight * 0.3);
}

// Novel ana sayfası (/translations/<novel>/) mı, bölüm mü?
function isNovelIndexUrl(raw) {
  try {
    const parts = new URL(raw.trim()).pathname.split('/').filter(Boolean);
    return parts.length === 2 && parts[0] === 'translations';
  } catch {
    return false;
  }
}

function openLink(raw) {
  if (isNovelIndexUrl(raw)) return toc.open(raw.trim().replace(/[?#].*$/, '').replace(/\/?$/, '/'));
  return openChapter(raw);
}

// ---------- Modüller ----------
const toc = createToc({
  onOpen: (url) => {
    library.showKindOf(url);
    bookSearch.setNovel(url);
  },
  onRendered: () => bookSearch.restoreScroll(),
  show,
  setStatus,
  toast,
  openChapter: (url) => openChapter(url),
  glossed,
  spineColor,
  goHome,
  getLibraryEntry: async (url) => (await backend.getLibrary()).find((n) => n.url === url) || null,
});

const bookSearch = createBookSearch({
  glosser: (novelUrl) => {
    const matcher = buildMatcher(glossaryFor(novelUrl), lang());
    return (text) => applyGlossary(text || '', [], matcher).map((p) => p.text).join('');
  },
  openHit: openSearchHit,
});

const library = createLibrary({ openChapter: (url) => openChapter(url), openToc: (url) => toc.open(url), toast, glossed, canAutoDownload: () => state.prefs.autoDownload });

const glossaryUi = createGlossaryUi({
  state,
  toast,
  rerenderChapter,
  stopAutoScroll: stopMotion,
  currentNovel,
  onVocabChanged: () => activeTab === 'vocab' && !$('#home').hidden && vocab.render(),
});

const highlights = createHighlights({
  state,
  toast,
  glossed,
  rerenderChapter,
  openGlossary: (opts) => glossaryUi.open(opts),
  // Çeviride okuma dilinin, paragrafın aslında kaynak dilin sözlüğüne bakılır
  lookUp: ({ text, isOriginal, context }) => dictionary.open({
    text, context, to: lang(), from: isOriginal ? state.chapter.sourceLang || (isBookUrl(state.chapter.url) ? 'auto' : 'en') : lang(),
  }),
  canRead: isSpeechSupported(),
  readFrom: (bi, offset) => readAloud.startAt(bi, offset),
  stopAutoScroll: stopMotion,
  onVocabChanged: () => {},
  onHighlightsChanged: () => activeTab === 'notebook' && !$('#home').hidden && notebook.render(),
});

const dictionary = createDictionary({
  toast,
  onOpen: stopMotion,
  saveWord: (term, note, context) => ann.saveVocab({ ...context, term, note }),
});

const notebook = createNotebook($('#tab-notebook'), {
  glossed,
  openChapterAt,
  openHighlight: (hl) => highlights.openDialog({ hl }),
  onBookmarksChanged: () => bookmarks.load(),
  toast,
});
const vocab = createVocab($('#tab-vocab'), { openChapterAt, toast });
const statsView = createStatsView($('#tab-stats'), { stats, toast });

// Çeviri dili değişince: okurken aynı paragrafta yeni dile geç (gerekirse çevir); değilse ekranı yenile
async function changeLanguage(code, recentLangs) {
  autoScroll?.stop();
  readAloud?.stop();
  highlights.hideBar();
  const keep = state.chapter && isReading() ? progress.capture() : null;
  savePrefs({ targetLang: code, recentLangs });
  setTargetLang(code);
  languagePicker.refresh();
  toast(`Çeviri dili: ${languagePicker.name(code)}`);
  if (keep && state.chapter) return openChapter(state.chapter.url, { push: false, keep });
  if (!$('#tocView').hidden) return route();
  if (!$('#home').hidden) return renderHome(activeTab);
}

const languagePicker = createLanguagePicker({
  getPrefs: () => state.prefs,
  onChange: changeLanguage,
  stopAutoScroll: stopMotion,
  getDeepLLangs: async () => {
    const s = await backend.deepl.getState();
    return s.key ? s.langs || [] : [];
  },
});

let onboardingDone = false;
try {
  onboardingDone = localStorage.getItem(ONBOARDED_KEY) === '1';
} catch { /* yoksay */ }
// "Nasıl kullanılır?" (Ayarlar → Yardım)
const onboarding = createOnboarding({ onDone: () => {} });
// İlk açılış kurulumu: bir kez sorulur; Ayarlar → Yardım'dan yeniden yapılabilir
const setup = createSetup({
  getPrefs: () => state.prefs,
  update: savePrefs,
  pickLanguage: () => languagePicker.pick(),
  languageName: (code) => languagePicker.name(code),
  deepl: backend.deepl,
  toast,
  onDone: (tryExample) => {
    try {
      localStorage.setItem(ONBOARDED_KEY, '1');
    } catch { /* yoksay */ }
    if (tryExample) toc.open(EXAMPLE_NOVEL);
  },
});

// Kitaplık yüklenmeden okuma ekranında kalan indirme için ekranı açık tut
novels.onDownloadChange((job) => setKeepAwake(Boolean(job && !job.finished), 'download'));

// Kitap eklenirken önceki iş kesilir: yüklenen bölüm iptal edilir, açık ayarlar ve pencereler kapanır (ilk kurulum hariç)
let bookWaiting = null; // kitap eklenirken beklenen işin numarası
const isBookWaiting = (token) => token !== null && token === loadToken && !$('#status').hidden;
const addBook = createBookAdder({
  prepare: () => {
    const token = ++loadToken;
    stopMotion();
    glossaryUi.togglePanel(false);
    settingsPanel?.setOpen(false);
    if (!setup.isOpen()) for (const dialog of $$('dialog[open]')) dialog.close();
    bookWaiting = token;
    return token;
  },
  setStatus,
  openToc: (url) => toc.open(url),
  isWaiting: isBookWaiting,
  onWaiting: (on) => setKeepAwake(on, 'book'), // uzun eserler bir dakika sürebilir; ekran kapanıp yarıda kesmesin
  goLibrary: () => renderHome('library'),
  // Uygulama büyük bir yazma sırasında kapanırsa WebView veritabanını silebiliyor: kitaplık hemen yedeklensin
  onAdded: () => autoBackup({ force: true }),
  toast,
});

// Büyük dosya eklemek uzun bir yazmadır; uygulama yarıda kapanırsa diye kitaplık önce yedeklenir
const LONG_IMPORT_BYTES = 20 * 1024 * 1024;
const askPdfView = () => askChoice({
  title: 'PDF nasıl açılsın?',
  options: [
    { value: 'text', label: 'Metin olarak', hint: 'Yazı ekrana göre dizilir; çevrilebilir, aranabilir, sesli okunabilir. Roman ve düz yazı için. Yazı arasındaki resimler alınmaz.' },
    { value: 'pages', label: 'Sayfa olarak', hint: 'Sayfalar özgün haliyle görünür, çevrilmez. Tablolu, formüllü, resimli ya da taranmış dosyalar için.' },
  ],
});
async function importFile(file, options) {
  if (file.size > LONG_IMPORT_BYTES) await autoBackup({ force: true });
  return importBook(file, { ...options, askView: askPdfView });
}

createDiscover({ addBook });
createComicSearch({ openToc: (url) => toc.open(url) });

// ---------- Olaylar ----------
let settingsPanel = null;
// Okuyucuda dokunma önceliği: otomatik kaydırmayı durdurma > metin seçimi > vurgu > sözlük terimi > sayfa kenarı > paragraf aslı
function onReaderClick(e) {
  if (autoScroll?.consumeClick()) return;
  if (String(document.getSelection()).trim()) return;
  if (highlights.handleTap(e.target)) return;
  const term = e.target.closest('.term');
  if (term) {
    const entry = state.glossary.find((g) => g.id === term.dataset.entryId);
    if (entry) glossaryUi.open({ entry });
    return;
  }
  if (pager.handleTap(e)) return;
  const original = e.target.closest('.para-en[data-of]');
  const para = original ? $(`#reader .para[data-bi="${original.dataset.of}"]`) : e.target.closest('.para[data-bi]');
  if (para) toggleOriginal(para);
}

function bindEvents() {
  $('#urlForm').addEventListener('submit', (e) => {
    e.preventDefault();
    openLink($('#urlInput').value);
  });
  $('#bookImport').addEventListener('click', () => $('#bookFile').click());
  $('#bookFile').addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) addBook((options) => importFile(file, options));
  });
  $('#homeBtn').addEventListener('click', goHome);
  for (const btn of $$('.home-tabs [data-tab]')) btn.addEventListener('click', () => renderHome(btn.dataset.tab, { push: true }));
  $('#enToggle').addEventListener('click', () => {
    savePrefs({ showEn: !state.prefs.showEn });
    rerenderChapter();
  });
  // Ayarlar tam sayfa: açılınca geçmişe kayıt eklenir (geri tuşu kapatır); okuyucu arkada açık kalır
  // Ayarlar: ana sayfa (kategori kartları) + kategori alt sayfaları. Her seviye bir geçmiş kaydıdır;
  // geri tuşu ve ← bir seviye geri gider (alt sayfa → ayarlar → okuma).
  const THEME_LABELS = { system: 'Otomatik', light: 'Açık', sepia: 'Sepya', dark: 'Koyu', black: 'Siyah' };
  const FONT_LABELS = { literata: 'Literata', serif: 'Klasik', manrope: 'Manrope', sans: 'Sade' };
  const updateSettingsSummaries = () => {
    const p = state.prefs;
    const summaries = {
      translate: `${languagePicker.name(p.targetLang)} · ${state.deeplReady ? 'Google + DeepL' : 'Google Çeviri'}`,
      look: [THEME_LABELS[p.theme], FONT_LABELS[p.font], `${p.fontSize} px`, p.readingMode === 'paged' ? 'Sayfa sayfa' : 'Kaydırarak'].join(' · '),
      helpers: [p.keepAwake ? 'Ekran açık kalır' : null, p.focusMode ? 'Odak modu' : null, p.volumeKeys ? 'Ses tuşları' : null, `Kaydırma ${p.autoScrollSpeed} satır/dk`, isSpeechSupported() ? `Ses hızı ${formatRate(p.ttsRate)}` : null].filter(Boolean).join(' · '),
    };
    for (const [key, text] of Object.entries(summaries)) $(`[data-summary="${key}"]`).textContent = text;
  };
  const showSettingsPage = (page) => {
    const sub = page !== 'home' ? $(`.settings-subpage[data-page="${page}"]`) : null;
    $('#settingsHome').hidden = Boolean(sub);
    for (const el of $$('.settings-subpage')) el.hidden = el !== sub;
    $('#settingsTitle').textContent = sub ? sub.dataset.title : 'Ayarlar';
    $('#settingsClose').setAttribute('aria-label', sub ? 'Ayarlara dön' : 'Kapat');
    $('#settingsPanel').scrollTop = 0;
    if (!sub) updateSettingsSummaries();
    if (page === 'data') backupSettings.refresh().catch((err) => console.warn(`[otomatik yedek] ${err.message}`));
    if (page === 'translate') {
      // Anahtar kurulumdan da eklenmiş olabilir: DeepL'e bağlı ayarlar her açılışta güncellenir
      backend.deepl.getState().then((st) => setDeepLReady(Boolean(st.key))).catch(() => {});
      deeplSettings.refresh().catch((err) => console.warn(`[DeepL] ${err.message}`));
    }
  };
  const setDeepLReady = (ready) => {
    state.deeplReady = ready;
    $('#prefetchSetting').hidden = !ready;
  };
  const deeplSettings = createDeepLSettings({
    deepl: backend.deepl,
    averageChars: backend.averageChapterChars,
    onChange: (hasKey) => {
      setDeepLReady(hasKey);
      // Anahtar silinince varsayılan yöntem Google'a döner (DeepL'siz DeepL beklenmesin)
      if (!hasKey) savePrefs({ defaultEngine: 'google', prefetchEngine: 'google' });
      toast(hasKey ? "DeepL hazır. Bölüm listesinden bir novel'ı DeepL ile okumayı açabilirsin." : 'DeepL anahtarı silindi');
    },
  });
  const backupSettings = createBackupSettings({ backups, restore: restoreData, runBackup: autoBackup, toast });
  backend.deepl.getState().then((s) => setDeepLReady(Boolean(s.key))).catch(() => {});
  backend.setPrefetchEngine(state.prefs.prefetchEngine);
  backend.setDefaultEngine(state.prefs.defaultEngine);
  backend.setAutoDownload(state.prefs.autoDownload);
  const openSettings = () => {
    if (settings.isOpen()) return;
    stopMotion();
    highlights.hideBar();
    history.pushState({ ...(history.state || {}), inApp: true, settings: 'home' }, '', location.href);
    settings.setOpen(true);
    showSettingsPage('home');
  };
  const closeSettings = () => {
    if (!settings.isOpen()) return;
    if (history.state?.settings) history.back(); // popstate bir seviye geri götürür
    else settings.setOpen(false);
  };
  for (const btn of $$('.settings-cat[data-page]')) {
    btn.addEventListener('click', () => {
      history.pushState({ ...(history.state || {}), inApp: true, settings: btn.dataset.page }, '', location.href);
      showSettingsPage(btn.dataset.page);
    });
  }
  const settings = bindSettingsPanel({ getPrefs: () => state.prefs, update: savePrefs, requestOpen: openSettings, requestClose: closeSettings, onToggle: () => volumeKeys?.refresh() });
  settingsPanel = settings;
  $('#showOnboarding').addEventListener('click', () => {
    closeSettings();
    onboarding.open();
  });
  $('#showSetup').addEventListener('click', () => {
    closeSettings();
    setup.open({ firstRun: false });
  });
  autoScroll = createAutoScroll({
    getPrefs: () => state.prefs,
    update: savePrefs,
    toast,
    isReading,
    canRun: () => state.prefs.readingMode === 'scroll',
  });
  readAloud = createReadAloud({
    getPrefs: () => state.prefs,
    update: savePrefs,
    toast,
    isReading,
    pager,
    getLang: lang,
    getChapter: () => state.chapter,
    languageName: (code) => languagePicker.name(code),
    openNext: openNextToRead,
    syncProgress: () => progress.sync(),
    onStart: () => autoScroll.stop(),
    onModeChange: () => volumeKeys?.refresh(),
  });
  volumeKeys = createVolumeKeys({
    turn: (direction) => {
      if (comic.isOpen()) comic.turn(direction);
      else if (pager.isEnabled()) pager[direction > 0 ? 'next' : 'prev']();
      else window.scrollBy({ top: direction * window.innerHeight * SCREEN_SHARE, behavior: 'smooth' });
    },
    isWanted: () => state.prefs.volumeKeys && (isReading() || (comic.isOpen() && !comic.isSheetOpen())) && !settings.isOpen() && !readAloud.isRunning() && !document.querySelector('dialog[open]'),
  });
  $('#volumeKeysSetting').hidden = !hasVolumeKeys();
  $('#ttsSetting').hidden = !isSpeechSupported();
  $('#ttsSettings').addEventListener('click', () => openVoiceSettings());

  // Ekran boyutu/yön değişince sayfaları yeniden diz
  let resizeTimer;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (pager.isEnabled()) keepPosition(() => pager.layout());
    }, 150);
  });
  $('#backupExport').addEventListener('click', exportBackup);
  $('#backupImport').addEventListener('click', () => $('#backupFile').click());
  $('#backupFile').addEventListener('change', (e) => importBackup(e.target));

  // Bölümden bölüme geçiş geçmişe eklenmez: geri tuşu okumaya nereden geldiysen (kitaplık, bölüm listesi) oraya döner
  for (const btn of $$('[data-nav="prev"]')) btn.addEventListener('click', () => state.chapter?.prev && openChapter(state.chapter.prev, { push: false }));
  for (const btn of $$('[data-nav="next"]')) btn.addEventListener('click', () => state.chapter?.next && openChapter(state.chapter.next, { push: false }));
  $('#retranslateBtn').addEventListener('click', () => state.chapter && openChapter(state.chapter.url, { refresh: true, push: false }));
  $('#reader').addEventListener('click', onReaderClick);

  document.addEventListener('keydown', (e) => {
    if (e.target.closest('input, textarea, dialog') || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'Escape') {
      glossaryUi.togglePanel(false);
      closeSettings();
    }
    if (!state.chapter || !isReading()) return;
    if (pager.isEnabled()) {
      if (e.key === 'ArrowLeft') pager.prev();
      if (e.key === 'ArrowRight' || e.key === ' ') pager.next();
      return;
    }
    if (e.key === 'ArrowLeft' && state.chapter.prev) openChapter(state.chapter.prev, { push: false });
    if (e.key === 'ArrowRight' && state.chapter.next) openChapter(state.chapter.next, { push: false });
  });

  // Geri: ayarlar açıksa sadece ayarları kapat (okuyucu yeniden yüklenmesin); değilse ekranı geçmişe göre aç
  window.addEventListener('popstate', () => {
    if (settings.isOpen()) {
      const page = history.state?.settings;
      if (!page) settings.setOpen(false);
      else showSettingsPage(page === true ? 'home' : page);
      return;
    }
    route();
  });

  // Android geri tuşu
  setupBackButton({
    closeOverlays: () => {
      // Kurulumda geri tuşu bir önceki adıma gider (dil seçici açıksa önce o kapanır)
      if (setup.isOpen() && !$('#langDialog').open) {
        setup.back();
        return true;
      }
      const dialog = document.querySelector('dialog[open]');
      if (dialog) {
        dialog.close();
        return true;
      }
      // Kitap inerken geri tuşu vazgeçmektir: aramanın bulunduğu Kitaplık'a dönülür
      if (isBookWaiting(bookWaiting)) {
        renderHome('library');
        return true;
      }
      if (settings.isOpen()) {
        closeSettings();
        return true;
      }
      if (comic.closeSheet()) return true;
      if (!$('#glossaryPanel').hidden) {
        glossaryUi.togglePanel(false);
        return true;
      }
      if (String(document.getSelection()).trim() || !$('#selectionBar').hidden) {
        document.getSelection()?.removeAllRanges();
        highlights.hideBar();
        return true;
      }
      return false;
    },
    currentView: () => ['home', 'tocView', 'readerView', 'comicView', 'status'].find((id) => !$(`#${id}`).hidden)?.replace('View', '') || 'home',
    activeTab: () => activeTab,
    showLibraryTab: () => renderHome('library'),
    goHome: () => renderHome('library'),
    toast,
  });
}

function route() {
  const params = new URLSearchParams(location.search);
  if (params.get('u')) openChapter(params.get('u'), { push: false });
  else if (params.get('toc')) toc.open(params.get('toc'), { push: false });
  else renderHome(params.get('tab') || 'library');
}

// ---------- Yedekleme ----------
async function exportBackup() {
  const btn = $('#backupExport');
  btn.disabled = true;
  try {
    await stats.flush();
    const data = await backend.exportData({ includeChapters: state.prefs.backupChapters, prefs: state.prefs });
    await saveBackupFile(JSON.stringify(data), backupFileName());
    const extra = data.chapters.length ? `, ${data.chapters.length} bölüm` : '';
    toast(`Yedek hazır: ${data.library.length} novel, ${data.glossary.length} sözlük, ${data.highlights.length} vurgu, ${data.vocab.length} kelime, ${data.bookmarks.length} yer imi${extra}`);
  } catch (err) {
    // Paylaşım menüsünü kapatmak hata sayılmaz
    if (!/cancel/i.test(err.message)) toast(`Yedek alınamadı: ${err.message}`);
  } finally {
    btn.disabled = false;
  }
}

async function importBackup(input) {
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  try {
    await restoreData(await readBackupFile(file));
  } catch (err) {
    toast(err.message);
  }
}

// Yedeği mevcut verilerle birleştirir ve ekranı tazeler (dosyadan ya da otomatik yedekten)
async function restoreData(raw) {
  const result = await backend.importData(raw);
  if (result.stats) await stats.importStats(result.stats);
  if (result.prefs) {
    savePrefs({ ...result.prefs, lastUrl: state.prefs.lastUrl });
    setTargetLang(state.prefs.targetLang);
  }
  state.highlights = await ann.getHighlights();
  await bookmarks.load();
  await glossaryUi.refresh();
  if (!$('#home').hidden) renderHome(activeTab);
  const extra = result.chapters ? `, ${result.chapters} yeni bölüm` : '';
  toast(`Geri yüklendi: ${result.library} novel, ${result.glossary} sözlük, ${result.highlights} vurgu, ${result.vocab} kelime, ${result.bookmarks} yer imi${extra}`);
}

// Açılışta ve uygulama arka plana geçerken çağrılır; son yedek yeniyse bir şey yapmaz
async function autoBackup(options) {
  try {
    await stats.flush();
    return await backups.run(options);
  } catch (err) {
    console.warn(`[otomatik yedek] ${err.message}`);
    return { saved: false, reason: 'error' };
  }
}

// ---------- Uygulamanın güncellenmesi ----------
const isUpdateOn = () => state.prefs.autoUpdate;
const updater = createUpdater({
  plugin: globalThis.Capacitor?.isNativePlatform?.() ? globalThis.Capacitor.Plugins.Updater : null,
  fetchRelease,
  store: { get: getValue, set: setValue },
  isOn: isUpdateOn,
  isBusy: () => isBusy() || Boolean(readAloud?.isRunning()), // kurulum uygulamayı kapatır, dinleyen kişi yarıda kalmasın
  isHidden: () => document.visibilityState === 'hidden',
  backup: () => autoBackup({ force: true }),
  onChange: (next) => updateUi?.render(next),
});
let updateUi = null;

async function startUpdates() {
  if (!updater.isSupported) return;
  const done = await updater.justUpdated();
  if (done) toast(`Novel Çeviri ${done.versionName} sürümüne güncellendi${done.notes ? `: ${done.notes}` : ''}`);
  updateUi.render();
  await updater.check();
}

async function init() {
  setTargetLang(state.prefs.targetLang);
  applyPrefs(state.prefs);
  $('#enToggle').setAttribute('aria-pressed', String(state.prefs.showEn));
  bindEvents();
  updateUi = createUpdateUi({ updater, isOn: isUpdateOn, toast });
  try {
    [state.highlights] = await Promise.all([ann.getHighlights(), stats.load(), bookmarks.load()]);
    await glossaryUi.refresh();
  } catch (err) {
    toast(`Veriler yüklenemedi: ${err.message}`);
  }
  if (state.prefs.lastUrl && !isBookUrl(state.prefs.lastUrl) && !isPagedUrl(state.prefs.lastUrl)) $('#urlInput').value = state.prefs.lastUrl;
  const deepLink = /[?&](u|toc)=/.test(location.search);
  await route();
  const restored = await offerRestore({ backups, restore: restoreData, toast });
  if (restored) {
    onboardingDone = true;
    try {
      localStorage.setItem(ONBOARDED_KEY, '1');
    } catch { /* yoksay */ }
  }
  autoBackup();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      autoBackup();
      updater.onLeave().catch((err) => console.warn(`[güncelleme] ${err.message}`));
    } else {
      updateUi.onReturn().then(() => updater.check()).catch((err) => console.warn(`[güncelleme] ${err.message}`));
    }
  });
  // Karşılama: sadece ilk açılışta, kitaplık boşken ve bir bağlantıyla açılmadıysa
  if (!onboardingDone && !deepLink && (await backend.getLibrary().catch(() => [])).length === 0) setup.open();
  cleanUnfinished().catch((err) => console.warn(`[çizgi roman] ${err.message}`));
  listenOpenedFiles((getFile) => addBook(async (options) => importFile(await getFile(), options)));
  startUpdates().catch((err) => console.warn(`[güncelleme] ${err.message}`));
}

init();
