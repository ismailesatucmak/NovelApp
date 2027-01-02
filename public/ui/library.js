// Kitaplık sekmesi: Kitaplar, Çizgi romanlar ve Novel'lar bölümleri, eser kartları, raflar (Okuyorum / Okuyacağım / Beklemede / Bitti) ve yeni bölüm kontrolü.
import * as backend from '../lib/backend.js';
import * as novels from '../lib/novels.js';
import { getTargetLang } from '../lib/i18n.js';
import { deleteBookData } from '../lib/books.js';
import { isComicUrl, isLocalUrl, isSourceUrl } from '../lib/parser.js';

const $ = (sel) => document.querySelector(sel);
const el = (tag, props = {}) => Object.assign(document.createElement(tag), props);

export const SHELF_LABELS = { reading: 'Okuyorum', plan: 'Okuyacağım', paused: 'Beklemede', finished: 'Bitti' };
const FILTERS = ['all', ...backend.SHELVES];
const FILTER_KEY = 'novel-ceviri-shelf';
const KIND_KEY = 'novel-ceviri-kitaplik-bolumu';

// Kitaplar (dosyadan ya da açık kitaplıktan), çizgi romanlar ve web novel'lar ayrı listelenir
const KINDS = {
  book: { label: 'Kitaplar', count: 'kitap', empty: 'Henüz kitap yok. Aşağıdan telefonundaki bir dosyayı seç ya da ücretsiz kitap ara.',
    importTitle: 'Telefondaki kitabı ekle (EPUB, PDF, TXT)',
    importNote: 'Dosya yöneticisinde ya da WhatsApp’ta bir kitaba dokunup “Novel Çeviri” ile de açabilirsin. Kitap telefonunda kalır. Başka dildeyse açtığın bölüm seçtiğin dile çevrilir; zaten o dildeyse olduğu gibi okunur.' },
  comic: { label: 'Çizgi roman', count: 'çizgi roman', empty: 'Henüz çizgi roman ya da manga yok. Aşağıdan telefonundaki bir CBZ dosyasını seç ya da arama yap.',
    importTitle: 'Çizgi roman ya da manga ekle (CBZ)',
    importNote: 'Sayfaları telefonuna kopyalanır, yani dosyanın boyu kadar yer kaplar; ekledikten sonra asıl dosyayı silebilirsin. Resimlerdeki yazılar çevrilmez.' },
  novel: { label: "Novel'lar", count: 'novel', empty: 'Henüz novel yok. Aşağıya bir novel ya da bölüm bağlantısı yapıştır.' },
};
export const kindOf = (url) => (isComicUrl(url) || isSourceUrl(url) ? 'comic' : isLocalUrl(url) ? 'book' : 'novel');

// Novel adından sabit bir kapak rengi üretir
export function spineColor(title) {
  const hash = Array.from(title || '?').reduce((h, ch) => (h * 31 + ch.codePointAt(0)) >>> 0, 7);
  return `hsl(${hash % 360} 42% 38%)`;
}

// Kapak varsa resmi, yoksa (ya da internet yoksa) renkli sırtı gösterir
export function paintSpine(target, title, cover) {
  target.style.background = spineColor(title);
  target.textContent = Array.from((title || '?').trim())[0]?.toLocaleUpperCase('tr') || '?';
  if (!cover) return;
  const probe = new Image();
  probe.referrerPolicy = 'no-referrer';
  probe.onload = () => {
    target.style.background = `center / cover no-repeat url("${cover.replace(/"/g, '%22')}")`;
    target.classList.add('has-cover');
    target.textContent = '';
  };
  probe.src = cover;
}

function relativeDate(iso) {
  if (!iso) return '';
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  if (days <= 0) return 'bugün';
  if (days === 1) return 'dün';
  if (days < 30) return `${days} gün önce`;
  return new Date(iso).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
}

const readFilter = () => {
  try {
    const v = localStorage.getItem(FILTER_KEY);
    return FILTERS.includes(v) ? v : 'all';
  } catch {
    return 'all';
  }
};

const readKind = () => {
  try {
    const v = localStorage.getItem(KIND_KEY);
    return v in KINDS ? v : null;
  } catch {
    return null;
  }
};

// İlk dokunuşta "Emin misin?" diye sorar, ikincisinde işi yapar
export function confirmButton(label, onConfirm, className = 'novel-remove') {
  const btn = el('button', { type: 'button', className, textContent: label });
  btn.addEventListener('click', () => {
    if (!btn.classList.contains('confirm')) {
      btn.classList.add('confirm');
      btn.textContent = 'Emin misin?';
      setTimeout(() => {
        btn.classList.remove('confirm');
        btn.textContent = label;
      }, 3000);
      return;
    }
    onConfirm();
  });
  return btn;
}

// deps: { openChapter, openToc, toast, glossed, canAutoDownload() }
export function createLibrary(deps) {
  let filter = readFilter();
  let kind = readKind(); // null: henüz seçilmedi, son okunan eserin bölümü açılır
  let all = [];
  let list = []; // açık bölümdeki eserler
  let updateCheckRunning = false;

  function card(novel) {
    const shelf = novel.shelf || 'reading';
    const li = el('li', { className: 'novel-card' });
    li.dataset.url = novel.url;
    li.dataset.shelf = shelf;

    const spine = el('div', { className: 'novel-spine' });
    spine.setAttribute('aria-hidden', 'true');
    paintSpine(spine, novel.title, novel.cover);

    const h3 = el('h3', { className: 'novel-title' });
    const open = el('button', { type: 'button', textContent: novel.title });
    // Henüz okunmamış novel'da bölüm listesi açılır
    open.addEventListener('click', () => (novel.lastChapterUrl ? deps.openChapter(novel.lastChapterUrl) : deps.openToc(novel.url)));
    h3.append(open);

    const last = el('div', { className: 'novel-last' });
    if (novel.lastChapterUrl) {
      const pct = Math.round((novel.lastChapterPct || 0) * 100);
      const lang = getTargetLang();
      const translated = novel.lastChapterTitles?.[lang] ?? (lang === 'tr' ? novel.lastChapterTitleTr : null);
      const lastTitle = (translated && deps.glossed(translated, novel.url)) || novel.lastChapterTitle;
      last.textContent = pct > 0 ? `Son okunan: ${lastTitle} · %${pct}` : `Son okunan: ${lastTitle}`;
    } else {
      last.textContent = 'Henüz başlanmadı';
    }

    const meta = el('div', { className: 'novel-meta' });
    const cont = el('span', { className: 'continue', textContent: novel.lastChapterUrl ? 'Devam et →' : 'Bölümler →' });
    const badge = el('span', { className: 'novel-new', textContent: `${novel.newCount || 0} yeni` });
    badge.hidden = !novel.newCount;
    const amount = isSourceUrl(novel.url) ? `${novel.chapterCount || '?'} bölüm` : novel.pageCount ? `${novel.pageCount} sayfa` : `${novel.savedChapters} bölüm`;
    const info = el('span', { textContent: `${amount} · ${relativeDate(novel.readAt)}` });

    const select = el('select', { className: 'shelf-select', title: 'Raf' });
    select.setAttribute('aria-label', `${novel.title} rafı`);
    for (const id of backend.SHELVES) select.append(el('option', { value: id, textContent: SHELF_LABELS[id], selected: id === shelf }));
    select.addEventListener('change', async () => {
      try {
        await backend.setShelf(novel.url, select.value);
        deps.toast(`“${novel.title}” → ${SHELF_LABELS[select.value]}`);
        render();
      } catch (err) {
        deps.toast(err.message);
      }
    });

    const tocBtn = el('button', { type: 'button', className: 'novel-toc-btn', textContent: 'Bölümler ›' });
    tocBtn.setAttribute('aria-label', `${novel.title} bölüm listesi`);
    tocBtn.addEventListener('click', () => deps.openToc(novel.url));
    const remove = confirmButton('Kaldır', async () => {
      try {
        await backend.removeFromLibrary(novel.url);
        await deleteBookData(novel.url);
        deps.toast(`“${novel.title}” kitaplıktan kaldırıldı`);
        render();
      } catch (err) {
        deps.toast(err.message);
      }
    });
    remove.title = isSourceUrl(novel.url) ? 'Kitaplıktan kaldır (kaldığın yer kalır)' : isLocalUrl(novel.url)
      ? 'Kitabı telefondaki kitaplıktan sil (notların ve kaldığın yer kalır)'
      : 'Kitaplıktan kaldır (çevrilmiş bölümler silinmez)';
    meta.append(cont, badge, info);

    // Eylemler ayrı satırda: bilgi satırıyla aynı yerde sarılınca kart dağınık görünüyordu
    const actions = el('div', { className: 'novel-actions' });
    actions.append(tocBtn, select, remove);

    li.append(spine, h3, last, meta, actions);
    return li;
  }

  function setKind(next) {
    if (next === kind) return;
    if (kind) filter = 'all'; // öbür bölümün raf seçimi burada boş liste gösterebilir
    kind = next;
    try {
      localStorage.setItem(KIND_KEY, kind);
    } catch { /* yoksay */ }
  }

  function renderKinds() {
    $('#libraryKinds').replaceChildren(...Object.entries(KINDS).map(([id, { label }]) => {
      const btn = el('button', { type: 'button', textContent: label });
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-checked', String(id === kind));
      btn.append(el('span', { className: 'count', textContent: String(all.filter((n) => kindOf(n.url) === id).length) }));
      btn.addEventListener('click', () => {
        setKind(id);
        renderList();
      });
      return btn;
    }));
    for (const part of document.querySelectorAll('#tab-library [data-kind]')) part.hidden = !part.dataset.kind.split(' ').includes(kind);
    $('#comicCheckRow').hidden = kind !== 'comic' || !list.some((n) => isSourceUrl(n.url));
    if (KINDS[kind].importTitle) {
      $('#importTitle').textContent = KINDS[kind].importTitle;
      $('#importNote').textContent = KINDS[kind].importNote;
    }
  }

  function renderChips() {
    const counts = Object.fromEntries(backend.SHELVES.map((s) => [s, list.filter((n) => (n.shelf || 'reading') === s).length]));
    const chips = FILTERS.map((id) => {
      const btn = el('button', { type: 'button', textContent: id === 'all' ? 'Tümü' : SHELF_LABELS[id] });
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-checked', String(id === filter));
      btn.append(el('span', { className: 'count', textContent: String(id === 'all' ? list.length : counts[id]) }));
      btn.addEventListener('click', () => {
        filter = id;
        try {
          localStorage.setItem(FILTER_KEY, id);
        } catch { /* yoksay */ }
        renderList();
      });
      return btn;
    });
    $('#shelfChips').replaceChildren(...chips);
    $('#shelfChips').hidden = list.length === 0;
  }

  function renderList() {
    kind ||= all.length ? kindOf(all[0].url) : 'book';
    list = all.filter((n) => kindOf(n.url) === kind);
    renderKinds();
    renderChips();
    const shown = filter === 'all' ? list : list.filter((n) => (n.shelf || 'reading') === filter);
    $('#libraryList').replaceChildren(...shown.map(card));
    $('#shelfEmpty').hidden = shown.length > 0 || list.length === 0;
    $('#shelfEmpty').textContent = `“${SHELF_LABELS[filter] || ''}” rafında bir şey yok. Bir kartın raf menüsünden taşıyabilirsin.`;
    $('#librarySub').textContent = list.length
      ? `${list.length} ${KINDS[kind].count} · birine dokunarak kaldığın bölümden devam et.`
      : KINDS[kind].empty;
  }

  function updateCardBadge(url, info) {
    all = all.map((n) => (n.url === url && info ? { ...n, cover: info.cover || n.cover, newCount: info.newUrls?.length || 0 } : n));
    const cardEl = Array.from(document.querySelectorAll('.novel-card')).find((c) => c.dataset.url === url);
    if (!cardEl || !info) return;
    const badge = cardEl.querySelector('.novel-new');
    const n = info.newUrls?.length || 0;
    badge.hidden = n === 0;
    badge.textContent = `${n} yeni`;
    if (info.cover && !cardEl.querySelector('.novel-spine.has-cover')) paintSpine(cardEl.querySelector('.novel-spine'), info.title, info.cover);
  }

  // Ayar açıksa yeni bölümleri arka planda kontrol et (her novel en fazla 6 saatte bir)
  async function checkUpdates() {
    if (!deps.canAutoDownload() || updateCheckRunning || all.length === 0) return;
    updateCheckRunning = true;
    try {
      await novels.checkForUpdates(all.map((n) => n.url).filter((url) => !isSourceUrl(url)), {
        onUpdate: (url, info, err) => {
          if (err) console.warn('[güncelleme]', url, err.message);
          else updateCardBadge(url, info);
        },
      });
    } finally {
      updateCheckRunning = false;
    }
  }

  // Kaynaklardan okunan eserlerde yeni bölüm: yalnızca düğmeye basınca bakılır, hiçbir bölüm inmez
  async function checkSources(btn) {
    btn.disabled = true;
    const failed = [];
    let added = 0;
    try {
      await novels.checkForUpdates(all.map((n) => n.url).filter(isSourceUrl), {
        force: true,
        onUpdate: (url, info, err) => {
          const entry = all.find((n) => n.url === url);
          if (err) failed.push(entry?.title);
          else added += Math.max(0, (info.newUrls?.length || 0) - (entry?.newCount || 0));
          updateCardBadge(url, info);
        },
      });
      if (failed.length) deps.toast(`Bakılamadı: ${failed.join(', ')}. İnternet bağlantını kontrol et.`);
      else deps.toast(added ? `${added} yeni bölüm var` : 'Yeni bölüm yok');
    } finally {
      btn.disabled = false;
    }
  }
  $('#comicCheck').addEventListener('click', (e) => checkSources(e.currentTarget));

  async function render() {
    try {
      const raw = await backend.getLibrary();
      const infos = await Promise.all(raw.map((n) => novels.getNovelInfo(n.url).catch(() => null)));
      const pagesOf = (info) => novels.flattenToc(info).reduce((sum, c) => sum + (c.pages || 0), 0);
      all = raw.map((n, i) => ({ ...n, pageCount: pagesOf(infos[i]), chapterCount: novels.flattenToc(infos[i]).length, cover: infos[i]?.cover || null, newCount: infos[i]?.newUrls?.length || 0 }));
      renderList();
      checkUpdates();
    } catch (err) {
      deps.toast(err.message);
    }
  }

  // showKindOf: açılan eserin bölümü seçilir; kitaplığa dönünce eser orada görünür
  return { render, showKindOf: (url) => setKind(kindOf(url)) };
}
