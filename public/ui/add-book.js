// Kitap dosyası ekleme: hem kitaplıktaki dosya seçme düğmesi hem de telefonun "Birlikte aç" menüsü buradan geçer.
import { importBook } from '../lib/books.js';

// deps: { prepare(), setStatus, openToc(url), goLibrary(), onAdded(), toast }
export function createBookAdder({ prepare, setStatus, openToc, goLibrary, onAdded, toast }) {
  // getFile: dosyayı (File) döndüren işlev; okuma hatası da burada bildirilir
  return async function addBook(getFile) {
    prepare();
    setStatus('Kitap ekleniyor…');
    try {
      const book = await importBook(await getFile());
      toast(book.existed ? `“${book.title}” zaten kitaplığında` : `“${book.title}” eklendi: ${book.chapterCount} bölüm`);
      await openToc(book.url);
      if (!book.existed) onAdded();
    } catch (err) {
      console.warn(`[kitap] ${err.stack || err.message}`);
      await goLibrary();
      toast(err.isUserError ? err.message : 'Kitap eklenemedi; dosya bozuk olabilir.');
    }
  };
}
