// Yer imleri: okuyucuda üst çubuktaki düğme açık olan yeri işaretler, işaretliyse kaldırır.
// Listesi Defter sekmesindedir (notebook.js).
import * as ann from '../lib/annotations.js';
import { getTargetLang } from '../lib/i18n.js';

const $ = (sel) => document.querySelector(sel);

// deps: { getChapter(), isReading(), progress, toast }
export function createBookmarks({ getChapter, isReading, progress, toast }) {
  const buttons = [$('#bookmarkBtn'), $('#comicMark')]; // okuyucuda ve çizgi roman ekranında
  let list = [];

  // Şu an ekranda görünen yer imleri
  const visible = () => {
    const url = getChapter()?.url;
    return list.filter((b) => b.chapterUrl === url && progress.isOnScreen(b));
  };

  // Kaydırdıkça ve sayfa çevrildikçe çağrılır
  function refresh() {
    for (const button of buttons) button.hidden = !isReading();
    if (!isReading()) return;
    const on = visible().length > 0;
    for (const button of buttons) {
      button.setAttribute('aria-pressed', String(on));
      button.title = on ? 'Yer imini kaldır' : 'Yer imi koy';
    }
  }

  async function load() {
    list = await ann.getBookmarks();
    refresh();
  }

  async function toggle() {
    const chapter = getChapter();
    const pos = progress.capture();
    if (!chapter || !pos) return;
    for (const button of buttons) button.disabled = true;
    try {
      const marked = visible();
      if (marked.length) await ann.deleteBookmarks(marked.map((b) => b.id));
      else {
        await ann.saveBookmark({
          chapterUrl: chapter.url,
          chapterTitle: chapter.title,
          chapterTitleTr: chapter.titleTr,
          novelUrl: chapter.novel?.url,
          novelTitle: chapter.novel?.title,
          bi: pos.bi,
          ratio: pos.ratio,
          snippet: ann.bookmarkSnippet(chapter.blocks, pos),
          lang: getTargetLang(),
        });
      }
      await load();
      toast(marked.length ? 'Yer imi kaldırıldı' : 'Yer imi kondu; Defter sekmesinde bulursun');
    } catch (err) {
      toast(`Yer imi kaydedilemedi: ${err.message}`);
    } finally {
      for (const button of buttons) button.disabled = false;
    }
  }

  for (const button of buttons) button.addEventListener('click', toggle);
  return { load, refresh };
}
