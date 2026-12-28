// Yarıda kesilmemesi gereken işlerin sayacı (veritabanına yazma, kitap ekleme, dosya kaydetme, toplu indirme).
// Güncelleme uygulamayı kapattığı için bunlardan biri sürerken kurulmaz.
let count = 0;

export const isBusy = () => count > 0;

export async function whileBusy(fn) {
  count += 1;
  try {
    return await fn();
  } finally {
    count -= 1;
  }
}
