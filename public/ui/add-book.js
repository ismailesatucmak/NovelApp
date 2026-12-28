// Kitap ekleme: dosya seçme düğmesi, telefonun "Birlikte aç" menüsü ve açık kitaplıklar buradan geçer.

import { whileBusy } from '../lib/busy.js';

// deps: { prepare() → beklemenin numarası, setStatus, isWaiting(numara): bekleme ekranı hâlâ açık mı, onWaiting(sürüyor mu), openToc(url), goLibrary(), onAdded(), toast }
export function createBookAdder({ prepare, setStatus, isWaiting, onWaiting, openToc, goLibrary, onAdded, toast }) {
  // add({ isCancelled, onProgress }): kitabı ekleyip { url, title, … } döndürür; vazgeçildiyse null
  return async function addBook(add, message = 'Kitap ekleniyor…') {
    const waiting = prepare();
    setStatus(message);
    onWaiting(true);
    // Kullanıcı beklerken geri tuşuyla başka ekrana geçtiyse vazgeçmiş sayılır
    const isCancelled = () => !isWaiting(waiting);
    const onProgress = (part) => { if (!isCancelled()) setStatus(`${message} %${Math.round(part * 100)} (vazgeçmek için geri tuşuna bas)`); };
    try {
      const book = await whileBusy(() => add({ isCancelled, onProgress }));
      if (!book) {
        if (!isCancelled()) await goLibrary(); // seçim penceresi kapatıldı: bekleme ekranında kalınmasın
        return toast('Vazgeçildi');
      }
      toast(book.existed ? `“${book.title}” zaten kitaplığında` : `“${book.title}” eklendi: ${book.pageCount ? `${book.pageCount} sayfa` : `${book.chapterCount} bölüm`}`);
      if (!isCancelled()) await openToc(book.url);
      if (!book.existed) onAdded();
    } catch (err) {
      console.warn(`[kitap] ${err.stack || err.message}`);
      if (!isCancelled()) await goLibrary();
      toast(err.isUserError ? err.message : 'Kitap eklenemedi; dosya bozuk olabilir.');
    } finally {
      onWaiting(false);
    }
  };
}
