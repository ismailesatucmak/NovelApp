# Novel Çeviri

Re:Library'deki İngilizce web novel bölümlerini çeker, seçtiğin dile çevirir (varsayılan Türkçe) ve rahat okunur bir arayüzde gösterir.
Beğenmediğin bir çeviriyi bir kez düzeltirsin; düzeltme kişisel sözlüğe kaydedilir ve **eski ve yeni bütün bölümlere** uygulanır.

Uygulama tamamen telefonda çalışır; **sunucu gerekmez**.

## Telefona kurulum (Android)

1. `NovelCeviri.apk` dosyasını telefona at (USB, Google Drive, kendine mesaj vb.).
2. Telefonda dosyaya dokun. "Bilinmeyen kaynaklardan yükleme" izni isterse ver ve kur.
3. İlk açılışta kısa bir kurulum sihirbazı çeviri dilini, çeviri yöntemini, çevrimdışı yedeği ve görünümü sorar.
   Hepsi sonra **Ayarlar**'dan (dişli düğmesi) değişir.

APK'yı yeniden derlemek için: `npm run apk` → `android/app/build/outputs/apk/debug/app-debug.apk`

> Güncellemeyi bu bilgisayarda derlenen APK ile **üstüne kur**; böylece verilerin korunur.
> Uygulamayı kaldırırsan sözlük, kitaplık, notlar ve çevrilmiş bölümler silinir. Önce **Ayarlar → Verilerim → Yedek al**.

## Çeviri yöntemleri

| Yöntem | Ne zaman | Not |
|---|---|---|
| **Google Çeviri** | Varsayılan | Ücretsiz, anahtar gerekmez. Resmî olmayan uç nokta; çok hızlı okursan kısa süre istek sınırına takılabilir. |
| **DeepL** | Seçersen | Daha akıcı çeviri. Ücretsiz bir DeepL API anahtarı gerekir (Ayarlar → Çeviri → DeepL, "API anahtarı al"). |
| **Çevrimdışı (ML Kit)** | Yedek | İnternet yokken ya da Google çeviremezken telefonun içinde çevirir. Kalitesi daha düşüktür. |

- **Sıra:** seçtiysen DeepL → Google → çevrimdışı. DeepL sadece seçildiyse kullanılır; Google'ın yedeği olarak kota harcanmaz.
- **DeepL kotası** planına bağlıdır (bazı anahtarlar her ay yenilenir, bazıları tek seferliktir). Ayarlar'da kalan miktar ve yaklaşık kaç bölüme yettiği görünür.
  Kota bitince çeviriler kendiliğinden Google ile sürer ve bir kez haber verilir.
- **DeepL'i nerede kullanacağını sen seçersin:**
  - Novel'ların varsayılanı: kurulumda ya da Ayarlar → Çeviri'de.
  - Her novel için ayrıca: bölüm listesinde "Bu novel'ı DeepL ile oku".
  - Tek bir bölüm için: okurken "DeepL ile yeniden çevir".
  - Sonraki bölümlerin önceden hazırlanması ve toplu indirme varsayılan olarak Google ile yapılır; böylece kota sadece açtığın bölümlere gider.
  - Kota en az harcansın diye: DeepL novel'ında daha önce okuduğun bölümler mevcut çevirileriyle açılır (tekrar DeepL'e gönderilmez);
    önden hazırlanmış ama hiç açılmamış bölümler açılınca DeepL ile çevrilir. Tek bir bölümü istersen "DeepL ile yeniden çevir".
- **DeepL anahtarı** sadece telefonda saklanır; yedek dosyasına girmez.
- **Çevrimdışı yedek dilleri** Ayarlar → Çeviri → Çevrimdışı yedek'ten eklenir. Her dil ~30 MB'tır ve **sadece Wi-Fi'da** iner.
  Wi-Fi yokken "Wi-Fi bekleniyor…" görünür, Wi-Fi gelince indirme kendiliğinden başlar.
  İnternet geri gelince, çevrimdışı çevrilmiş bölüm için daha kaliteli çeviri önerilir.
  İnternet varken de okurken **Çevrimdışı çevir** ile bir bölüm telefonda çevrilebilir. İnmiş dillerin gerçek boyutu listede yazar (ör. Türkçe 43 MB).
- Bir bölümün birden fazla çevirisi saklanabilir. Başlığın altında hangi yöntemle çevrildiği yazar
  ("· DeepL", "· Google Çeviri", "· Çevrimdışı çeviri"); diğerine tek dokunuşla geçilir.

## Kullanım

1. Bir bölümün ya da novel ana sayfasının bağlantısını kitaplıktaki kutuya yapıştır ve **Aç**'a bas.
   Novel kendiliğinden kitaplığa eklenir; sonraki bölüm arka planda hazırlanır.
2. Bir kelimeyi basılı tutup seç → **Değiştir** → yeni karşılığı yaz. Düzeltme bütün bölümlere uygulanır.
   "Sadece bu novel'da geçerli" işaretliyse yalnızca o novel'a uygulanır.
3. Bir paragrafa dokununca İngilizce aslı altında açılır; üstteki **EN** hepsini açar.
4. Yardım: **Ayarlar → Yardım → Nasıl kullanılır?** Kurulumu baştan yapmak için **Kurulumu yeniden yap**.

## Ayarlar (dişli düğmesi)

- **Çeviri:** çeviri dili (Google'ın desteklediği bütün diller, kendi adlarıyla), DeepL, çevrimdışı yedek, varsayılan yöntem.
- **Okuma görünümü:** tema (Otomatik, Açık, Sepya, Koyu, Siyah), yazı tipi, boyut, satır aralığı, kenar boşluğu,
  iki yana yaslama, okuma şekli (kaydırarak / sayfa sayfa). Üstte canlı önizleme vardır.
- **Okuma yardımcıları:** ekranı açık tut, odak modu (aşağı kaydırınca üst çubuk gizlenir), otomatik kaydırma hızı.
- **Verilerim:** yedek al / geri yükle. Geri yükleme mevcut verileri silmez, birleştirir.
- **Yardım:** nasıl kullanılır, kurulumu yeniden yap.

## Okuma ve novel özellikleri

- **Kaldığın yer** her bölümde hatırlanır; üstte ilerleme çizgisi, sağ altta "%42 · ~6 dk kaldı".
- **Bölüm listesi:** kapak, özet, bölüm adları ve her bölümün durumu (okundu, yüzde kaç, cihazda).
- **Yeni bölüm kontrolü:** kitaplık açılınca en fazla 6 saatte bir; kartta "3 yeni" rozeti. **↻ Güncelle** hemen kontrol eder.
- **Çevrimdışı indirme:** bölüm listesinde "sonraki 10 bölümü … İndir ve çevir". Uygulama açık kalmalıdır.
- **Sayfa sayfa okuma** ve **otomatik kaydırma** (sol alttaki ▶, sadece kaydırmalı modda).
- **Defter, Kelimeler, İstatistik** sekmeleri: vurgular ve notlar, tekrar kartlı kelime defteri, günlük okuma süresi ve seri.
- **Raflar:** Okuyorum, Okuyacağım, Beklemede, Bitti.
- **Android geri tuşu** önce açık pencereyi kapatır, sonra bir önceki ekrana döner; kitaplıkta iki kez basınca çıkar.

## Bilgisayarda kullanım (isteğe bağlı)

```bash
npm install
npm start
```

http://localhost:3000 adresini aç. Veriler tarayıcıda tutulur ve telefonla senkronize olmaz.
DeepL ve çevrimdışı çeviri sadece telefon uygulamasında vardır.

## Nasıl çalışır

- Bütün iş `public/lib/` içinde, cihazın kendisinde yapılır:
  - `parser.js` bölümü ayrıştırır, `db.js` IndexedDB'de saklar, `backend.js` bölüm, kitaplık ve sözlüğü yönetir.
  - `chapters.js`: kayıt biçimi. İngilizce kaynak bir kez, çeviriler `motor:dil` anahtarıyla (`google:tr`, `deepl:tr`) saklanır.
  - `engines.js`: yedek zinciri. `translator.js` Google'ı, `deepl.js` DeepL'i, `mlkit.js` ML Kit'i yönetir.
  - `glossary.js` sözlüğü eşleştirir, `novels.js` bölüm listesini, yeni bölüm kontrolünü ve toplu indirmeyi yapar.
  - `network.js` internet durumunu izler (Wi-Fi / mobil veri).
- Arayüz modülleri `public/ui/` içinde:
  - Okuma: `toc.js`, `paged.js`, `autoscroll.js`, `highlights.js`.
  - Ayarlar: `deepl-settings.js`, `offline-settings.js`.
  - Kurulum ve yardım: `setup.js` (kurulum sihirbazı), `onboarding.js` (nasıl kullanılır).
- **Sözlük çeviri gösterilirken uygulanır.** Bu yüzden bir düzeltme yeniden çeviri gerektirmeden her yöntemin çevirisine anında yansır.
- Telefonda sayfalar ve DeepL istekleri Capacitor'un yerel HTTP'si ile gider (tarayıcı kısıtı yoktur).
  Bilgisayarda Re:Library'ye `src/server.js` içindeki `/proxy` aracılık eder.
- **ML Kit satır sonlarını korumaz.** Bu yüzden paragraflar tek tek çevrilir; aynı anda 4 istek gider.
- Yazı tipleri `public/fonts/` içindedir; internetsiz de aynı görünür.

## Notlar

- Yalnızca `re-library.com` bağlantıları kabul edilir. Yeni site için `public/lib/parser.js` içindeki `ALLOWED_HOSTS` ve `parseChapter` güncellenmeli.
- Testler: `npm test` (DeepL ve ML Kit testleri sahte yanıtlarla çalışır; gerçek kota harcanmaz).
- Geliştirme planı ve kararlar: `docs/plan.md`.
