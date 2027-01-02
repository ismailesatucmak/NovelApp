// Bölüm listesi (içindekiler) ekranı: kapak, özet, okunma durumları, güncelleme ve toplu indirme.
import * as novels from '../lib/novels.js';
import { addToLibrary, getNovelEngine, setNovelEngine, deepl, averageChapterChars } from '../lib/backend.js';
import { quotaText } from './deepl-settings.js';
import { isComicUrl, isLocalUrl, isPagedUrl, isPdfUrl, isSourceUrl } from '../lib/parser.js';
import { dateLabel, languageLabel } from './comic-search.js';
import { downloadBook } from '../lib/books.js';
import { downloadComic } from '../lib/comics.js';
import { downloadPdf } from '../lib/pdf-import.js';
import { getTargetLang, sameLanguage } from '../lib/i18n.js';

const $ = (sel) => document.querySelector(sel);
const el = (tag, props = {}) => Object.assign(document.createElement(tag), props);

const STATE_LABEL = { finished: 'Okundu', saved: 'İndirildi' };

function fileKind(url) {
  if (isComicUrl(url)) return { label: 'CBZ', download: downloadComic };
  if (isPdfUrl(url)) return { label: 'PDF', download: downloadPdf };
  return { label: 'EPUB', download: downloadBook };
}

// deps: { show, toast, openChapter, glossed, getLibraryEntry, goHome }
export function createToc(deps) {
  let novelUrl = null;
  let loadToken = 0;
  let isReadable = false; // kitap zaten seçili dilde: çeviri ve indirme gerekmez

  function coverInto(target, info, fallbackTitle) {
    const title = info?.title || fallbackTitle || '?';
    target.style.backgroundImage = '';
    target.classList.remove('has-cover');
    target.textContent = Array.from(title.trim())[0]?.toLocaleUpperCase('tr') || '?';
    target.style.backgroundColor = deps.spineColor(title);
    if (!info?.cover) return;
    // Görsel yüklenemezse (internet yok vb.) renkli sırt kalır
    const probe = new Image();
    probe.referrerPolicy = 'no-referrer';
    probe.onload = () => {
      target.style.backgroundImage = `url("${info.cover.replace(/"/g, '%22')}")`;
      target.classList.add('has-cover');
      target.textContent = '';
    };
    probe.src = info.cover;
  }

  function renderDownload(job) {
    const box = $('#downloadStatus');
    const mine = job && job.novelUrl === novelUrl;
    box.hidden = !mine;
    $('#tocDownload').disabled = Boolean(job && !job.finished);
    if (!mine) return;
    $('#downloadFill').style.transform = `scaleX(${job.total ? job.done / job.total : 1})`;
    $('#downloadCancel').hidden = job.finished;
    if (!job.finished) $('#downloadText').textContent = `${job.done}/${job.total} bölüm hazır…`;
    else if (job.error) $('#downloadText').textContent = `${job.done}/${job.total} hazırlandı, durdu: ${job.error}`;
    else if (job.cancelled) $('#downloadText').textContent = `İptal edildi · ${job.done}/${job.total} hazır`;
    else $('#downloadText').textContent = `Tamamlandı · ${job.done} bölüm çevrimdışı okunabilir`;
  }

  // "Bu novel'ı DeepL ile oku": sadece DeepL anahtarı kayıtlıysa görünür; kalan kotanın kaç bölüme yettiğini söyler
  async function renderEngine() {
    const state = await deepl.getState();
    $('#tocEngineRow').hidden = !state.key || isReadable;
    if (!state.key || isReadable) return;
    $('#tocDeeplLabel').textContent = isLocalUrl(novelUrl) ? 'Bu kitabı DeepL ile oku' : "Bu novel'ı DeepL ile oku";
    $('#tocDeepl').checked = (await getNovelEngine(novelUrl)) === 'deepl';
    const hint = $('#tocDeeplHint');
    if (state.exhausted) hint.textContent = 'DeepL kotan bitti; bu novel Google ile çevrilir.';
    else if (state.usage) {
      const q = quotaText(state.usage, await averageChapterChars());
      hint.textContent = `Kalan kotan yaklaşık ${q.chapters.toLocaleString('tr-TR')} bölüme yeter. Kota bitince Google ile devam edilir.`;
    } else hint.textContent = 'Daha akıcı çeviri. Kota bitince Google ile devam edilir.';
  }

  function row(chapter, st, isNew, isCurrent) {
    const btn = el('button', { type: 'button', className: 'toc-row' });
    btn.dataset.state = st?.state || 'none';
    btn.style.setProperty('--pct', `${Math.round((st?.pct || 0) * 360)}deg`);
    if (isCurrent) btn.classList.add('is-current');
    const title = el('span', { className: 't-title', textContent: deps.glossed(chapter.titleTr || chapter.title, novelUrl) });
    // Kitap zaten okunan dildeyse iki ad aynıdır; ikinci satır gösterilmez
    if (title.textContent !== chapter.title) title.append(el('span', { className: 't-orig', textContent: chapter.title }));
    if (isSourceUrl(chapter.url)) title.append(el('span', { className: 't-orig', textContent: [languageLabel(chapter.lang), chapter.date && dateLabel(chapter.date)].filter(Boolean).join(' · ') }));
    const pct = Math.round((st?.pct || 0) * 100);
    const openedLabel = pct > 0 ? `%${pct}` : 'Başlandı';
    const badgeText = isNew ? 'Yeni' : st?.state === 'opened' ? openedLabel : (chapter.pages && st?.state !== 'finished' ? `${chapter.pages} sayfa` : STATE_LABEL[st?.state] || '');
    const badge = el('span', { className: `t-badge${isNew ? ' new' : ''}`, textContent: badgeText });
    btn.append(el('span', { className: 't-dot' }), title, badge);
    btn.addEventListener('click', () => deps.openChapter(chapter.url));
    return btn;
  }

  // Açık lisansın gereği: çizerin, çevirmenin adı ve lisans eserin sayfasında yazar
  function renderCredit(info) {
    const box = $('#tocCredit');
    box.hidden = !info?.licence;
    if (!info?.licence) return;
    const link = ({ name, url }) => el('a', { href: url, target: '_blank', rel: 'noopener noreferrer', textContent: name });
    const who = [`Yazan ve çizen: ${info.author}`, info.translators?.length ? `${languageLabel(info.sourceLang)} çeviri: ${info.translators.join(', ')}` : null].filter(Boolean).join(' · ');
    box.replaceChildren(`${who} · Lisans: `, link(info.licence), ' · Kaynak: ', link(info.site), '. Sayfalar okurken siteden gelir, telefona kaydedilmez.');
  }

  async function render(info) {
    const entry = await deps.getLibraryEntry(novelUrl);
    const states = await novels.getChapterStates(novelUrl);
    const flat = novels.flattenToc(info);
    const newSet = new Set(info?.newUrls || []);
    const current = entry?.lastChapterUrl;
    const isBook = isLocalUrl(novelUrl);
    const isPaged = isPagedUrl(novelUrl);
    isReadable = isPaged || (isBook && sameLanguage(info?.sourceLang, getTargetLang()));
    $('#bookSearchForm').hidden = isPaged;
    $('#tocSaveFile').textContent = `Dosya olarak indir (${fileKind(novelUrl).label})`;
    $('#tocRefresh').hidden = isBook;
    $('#tocFileRow').hidden = !isBook;
    $('.toc-download').hidden = isReadable;
    $('#tocDownload').textContent = isBook ? 'Önceden çevir' : 'İndir ve çevir';

    $('#tocTitle').textContent = info?.title || entry?.title || '';
    coverInto($('#tocCover'), info, entry?.title);
    const finished = flat.filter((c) => states.get(c.url)?.state === 'finished').length;
    const saved = flat.filter((c) => states.has(c.url)).length;
    $('#tocMeta').textContent = flat.length
      ? [info?.author, isPaged && !isSourceUrl(novelUrl) ? `${flat.reduce((sum, c) => sum + (c.pages || 0), 0)} sayfa` : null, `${flat.length} bölüm`, `${finished} okundu`, isReadable ? null : `${saved} ${isBook ? 'çevrildi' : 'cihazda'}`].filter(Boolean).join(' · ')
      : 'Bölüm listesi bulunamadı';
    const summary = info?.summaryTr || info?.summary;
    $('#tocSummary').hidden = !summary;
    $('#tocSummaryText').replaceChildren(...(summary || '').split('\n').map((t) => el('p', { textContent: deps.glossed(t, novelUrl) })));
    renderCredit(info);
    $('#tocAddRow').hidden = Boolean(entry);
    $('#tocContinue').disabled = !current && flat.length === 0;
    $('#tocContinue').textContent = current ? 'Okumaya devam et' : 'Baştan başla';

    const nodes = [];
    for (const g of info?.groups || []) {
      if (g.title && (info.groups.length > 1 || !/table of content/i.test(g.title))) {
        nodes.push(el('h2', { className: 'toc-group', textContent: deps.glossed(g.titleTr || g.title, novelUrl) }));
      }
      for (const c of g.chapters) nodes.push(row(c, states.get(c.url), newSet.has(c.url), c.url === current));
    }
    $('#tocList').replaceChildren(...nodes);
    renderDownload(novels.currentDownload());
    await renderEngine();
  }

  // İndirme sırası: son okunan bölümden sonrakiler, cihazda olmayanlar
  async function chaptersToDownload(countValue) {
    const info = await novels.getNovelInfo(novelUrl);
    const flat = novels.flattenToc(info);
    const entry = await deps.getLibraryEntry(novelUrl);
    const start = Math.max(0, flat.findIndex((c) => c.url === entry?.lastChapterUrl) + 1);
    const states = await novels.getChapterStates(novelUrl);
    const pending = flat.slice(start).filter((c) => !states.has(c.url)).map((c) => c.url);
    return countValue === 'all' ? pending : pending.slice(0, Number(countValue));
  }

  async function startDownload() {
    const urls = await chaptersToDownload($('#tocDownloadCount').value);
    if (urls.length === 0) return deps.toast('İndirilecek yeni bölüm yok; hepsi zaten cihazda.');
    deps.toast(`${urls.length} bölüm sırayla hazırlanıyor. Uygulama açık kalmalı.`);
    const job = await novels.downloadChapters(novelUrl, urls).catch((err) => deps.toast(err.message));
    if (job?.finished && !job.error && !job.cancelled) deps.toast(`${job.done} bölüm çevrimdışı okunabilir`);
  }

  novels.onDownloadChange((job) => {
    renderDownload(job);
    // İndirme bitince ya da her bölümde listeyi tazele (durum noktaları güncellensin)
    if (job && job.novelUrl === novelUrl && !$('#tocView').hidden && (job.finished || job.done)) {
      novels.getNovelInfo(novelUrl).then(render).catch(() => {});
    }
  });

  $('#tocBack').addEventListener('click', deps.goHome);
  $('#tocContinue').addEventListener('click', async () => {
    const entry = await deps.getLibraryEntry(novelUrl);
    const first = novels.flattenToc(await novels.getNovelInfo(novelUrl))[0]?.url;
    const target = entry?.lastChapterUrl || first;
    if (target) deps.openChapter(target);
  });
  $('#tocRefresh').addEventListener('click', async () => {
    const btn = $('#tocRefresh');
    btn.disabled = true;
    try {
      const before = (await novels.getNovelInfo(novelUrl))?.newUrls?.length || 0;
      const info = await novels.refreshNovelInfo(novelUrl);
      const added = (info.newUrls?.length || 0) - before;
      deps.toast(added > 0 ? `${added} yeni bölüm bulundu` : 'Yeni bölüm yok');
      await render(info);
    } catch (err) {
      deps.toast(`Güncellenemedi: ${err.message}`);
    } finally {
      btn.disabled = false;
    }
  });
  $('#tocAddLibrary').addEventListener('click', async () => {
    const info = await novels.getNovelInfo(novelUrl);
    await addToLibrary({ url: novelUrl, title: info?.title }, 'plan');
    deps.toast('Kitaplığa eklendi: Okuyacağım');
    await render(info);
  });
  $('#tocDownload').addEventListener('click', startDownload);
  $('#tocSaveFile').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      const { where, name } = await fileKind(novelUrl).download(novelUrl);
      if (where === 'documents') deps.toast(`İndirildi: Belgeler/NovelCeviri/Kitaplar/${name}`);
    } catch (err) {
      // Paylaşım menüsünü kapatmak hata sayılmaz
      if (!/cancel/i.test(err.message)) deps.toast(`İndirilemedi: ${err.message}`);
    } finally {
      btn.disabled = false;
    }
  });
  $('#tocDeepl').addEventListener('change', async (e) => {
    const on = e.target.checked;
    await setNovelEngine(novelUrl, on ? 'deepl' : 'google');
    deps.toast(on ? 'Açtığın yeni bölümler DeepL ile çevrilecek; okuduğun bölümler olduğu gibi kalır' : 'Artık Google ile çevrilecek');
  });
  $('#downloadCancel').addEventListener('click', novels.cancelDownload);

  return {
    async open(url, { push = true } = {}) {
      const token = ++loadToken;
      novelUrl = url;
      deps.onOpen(url);
      const target = `${location.pathname}?toc=${encodeURIComponent(url)}`;
      if (push) history.pushState({ inApp: true }, '', target);
      else history.replaceState(history.state, '', target);
      let info;
      try {
        // Kayıtlı değilse ya da seçili dilde eksik başlık varsa çevrilir (bu sırada bekleme ekranı gösterilir)
        const pending = novels.loadNovelInfo(url);
        const quick = await Promise.race([pending, new Promise((r) => setTimeout(() => r(null), 150))]);
        if (!quick) deps.setStatus(isPagedUrl(url) ? 'Bölüm listesi getiriliyor…' : 'Bölüm listesi hazırlanıyor ve çevriliyor…');
        info = quick || (await pending);
      } catch (err) {
        if (token === loadToken) deps.setStatus(`Bölüm listesi alınamadı: ${err.message}`, true);
        return;
      }
      if (token !== loadToken) return;
      deps.show('toc');
      document.title = `${info.title} · Novel Çeviri`;
      window.scrollTo({ top: 0 });
      await render(info);
      // Son okunan bölüm ekranın altında kalıyorsa ona kaydır; üstteyse başlık görünür kalsın
      const currentRow = $('#tocList .is-current');
      if (currentRow && currentRow.getBoundingClientRect().top > window.innerHeight * 0.75) {
        currentRow.scrollIntoView({ block: 'center' });
      }
      deps.onRendered();
      if (isPagedUrl(url) && !isSourceUrl(url)) return;
      if (isLocalUrl(url)) {
        const translated = await novels.translateBookInfo(url);
        if (translated && token === loadToken && !$('#tocView').hidden) await render(translated);
        return;
      }
      await novels.markNewSeen(url);
    },
  };
}
