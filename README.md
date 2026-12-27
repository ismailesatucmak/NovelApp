# Novel Çeviri

Re:Library'deki İngilizce web novel bölümlerini çeker, seçtiğin dile çevirir (varsayılan Türkçe) ve rahat okunur bir arayüzde gösterir.
Beğenmediğin bir çeviriyi bir kez düzeltirsin; düzeltme kişisel sözlüğe kaydedilir ve **eski ve yeni bütün bölümlere** uygulanır.

Uygulama tamamen telefonda çalışır; **sunucu gerekmez**.

## Telefona kurulum (Android)

1. `NovelCeviri.apk` dosyasını telefona at (USB, Google Drive, kendine mesaj vb.).
2. Telefonda dosyaya dokun. "Bilinmeyen kaynaklardan yükleme" izni isterse ver ve kur.
3. İlk açılışta kısa bir kurulum sihirbazı çeviri dilini, çeviri yöntemini ve görünümü sorar.
   Hepsi sonra **Ayarlar**'dan (dişli düğmesi) değişir.

APK'yı yeniden derlemek için: `npm run apk` → `android/app/build/outputs/apk/debug/app-debug.apk`

> Güncellemeyi bu bilgisayarda derlenen APK ile **üstüne kur**; böylece verilerin korunur.
> Uygulamayı kaldırırsan içindeki veriler silinir. Otomatik yedeğin kopyası **Belgeler/NovelCeviri** klasöründe kalır; yeniden kurunca
> **Ayarlar → Verilerim → Yedeği geri yükle** ile o dosyayı seç. Çevrilmiş bölümler sadece elle alınan yedeğe (isteğe bağlı) girer.

## Çeviri yöntemleri

| Yöntem | Ne zaman | Not |
|---|---|---|
| **Google Çeviri** | Varsayılan | Ücretsiz, anahtar gerekmez. Resmî olmayan uç nokta; çok hızlı okursan kısa süre istek sınırına takılabilir. |
| **DeepL** | Seçersen | Daha akıcı çeviri. Ücretsiz bir DeepL API anahtarı gerekir (Ayarlar → Çeviri → DeepL, "API anahtarı al"). |

- **Sıra:** seçtiysen DeepL → Google. DeepL sadece seçildiyse kullanılır; Google'ın yedeği olarak kota harcanmaz.
- **DeepL kotası** planına bağlıdır (bazı anahtarlar her ay yenilenir, bazıları tek seferliktir). Ayarlar'da kalan miktar ve yaklaşık kaç bölüme yettiği görünür.
  Kota bitince çeviriler kendiliğinden Google ile sürer ve bir kez haber verilir.
- **DeepL'i nerede kullanacağını sen seçersin:**
  - Novel'ların varsayılanı: kurulumda ya da Ayarlar → Çeviri'de.
  - Her novel için ayrıca: bölüm listesinde "Bu novel'ı DeepL ile oku".
  - Tek bir bölüm için: okurken "DeepL ile yeniden çevir".
  - Sonraki bölümlerin önceden hazırlanması ve toplu indirme varsayılan olarak Google ile yapılır; böylece kota sadece açtığın bölümlere gider.
  - Kota en az harcansın diye: DeepL novel'ında daha önce okuduğun bölümler mevcut çevirileriyle açılır (tekrar DeepL'e gönderilmez);
    önden hazırlanmış ama hiç açılmamış bölümler açılınca DeepL ile çevrilir. Tek bir bölümü istersen "DeepL ile yeniden çevir".
- **DeepL anahtarı** sadece telefonda saklanır; yedek dosyasına ve Android'in bulut yedeğine girmez.
- **Yeni bölüm çevirmek internet ister.** İnternetsiz okumak için bölümleri önceden indir (bölüm listesi → "İndir ve çevir").
- Bir bölümün birden fazla çevirisi saklanabilir. Başlığın altında hangi yöntemle çevrildiği yazar
  ("· DeepL", "· Google Çeviri"); diğerine tek dokunuşla geçilir.

## Kullanım

1. Bir bölümün ya da novel ana sayfasının bağlantısını kitaplıktaki kutuya yapıştır ve **Aç**'a bas.
   Novel kendiliğinden kitaplığa eklenir; sonraki bölüm arka planda hazırlanır.
2. Bir kelimeyi basılı tutup seç → **Değiştir** → yeni karşılığı yaz. Düzeltme bütün bölümlere uygulanır.
   "Sadece bu novel'da geçerli" işaretliyse yalnızca o novel'a uygulanır.
3. Bir paragrafa dokununca İngilizce aslı altında açılır; üstteki **EN** hepsini açar.
4. Yardım: **Ayarlar → Yardım → Nasıl kullanılır?** Kurulumu baştan yapmak için **Kurulumu yeniden yap**.

## Ayarlar (dişli düğmesi)

- **Çeviri:** çeviri dili (Google'ın desteklediği bütün diller, kendi adlarıyla), DeepL, varsayılan yöntem.
- **Okuma görünümü:** tema (Otomatik, Açık, Sepya, Koyu, Siyah), yazı tipi, boyut, satır aralığı, kenar boşluğu,
  iki yana yaslama, okuma şekli (kaydırarak / sayfa sayfa). Üstte canlı önizleme vardır.
- **Okuma yardımcıları:** ekranı açık tut, odak modu (aşağı kaydırınca üst çubuk gizlenir), otomatik kaydırma hızı.
- **Verilerim:** yedek al / geri yükle. Geri yükleme mevcut verileri silmez, birleştirir.
  **Otomatik yedek** açılışta ve uygulamadan çıkarken alınır (en fazla saatte bir), son 5 gün saklanır. Veriler kaybolursa açılışta geri yükleme önerilir.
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
DeepL sadece telefon uygulamasında vardır.

## Nasıl çalışır

- Bütün iş `public/lib/` içinde, cihazın kendisinde yapılır:
  - `parser.js` bölümü ayrıştırır, `db.js` IndexedDB'de saklar, `backend.js` bölüm, kitaplık ve sözlüğü yönetir.
  - `chapters.js`: kayıt biçimi. İngilizce kaynak bir kez, çeviriler `motor:dil` anahtarıyla (`google:tr`, `deepl:tr`) saklanır.
  - `engines.js`: yedek zinciri. `translator.js` Google'ı, `deepl.js` DeepL'i yönetir.
  - `autobackup.js` otomatik yedeği yönetir (`DATA/yedek` ve isteğe bağlı `Belgeler/NovelCeviri`). Android'in bulut yedeğine sadece `yedek` klasörü girer.
  - `glossary.js` sözlüğü eşleştirir, `novels.js` bölüm listesini, yeni bölüm kontrolünü ve toplu indirmeyi yapar.
  - `network.js` internet bağlantısı olup olmadığını söyler.
- Arayüz modülleri `public/ui/` içinde:
  - Okuma: `toc.js`, `paged.js`, `autoscroll.js`, `highlights.js`.
  - Ayarlar: `deepl-settings.js`, `backup-settings.js`.
  - Kurulum ve yardım: `setup.js` (kurulum sihirbazı), `onboarding.js` (nasıl kullanılır).
- **Sözlük çeviri gösterilirken uygulanır.** Bu yüzden bir düzeltme yeniden çeviri gerektirmeden her yöntemin çevirisine anında yansır.
- Telefonda sayfalar ve DeepL istekleri Capacitor'un yerel HTTP'si ile gider (tarayıcı kısıtı yoktur).
  Bilgisayarda Re:Library'ye `src/server.js` içindeki `/proxy` aracılık eder.
- `index.html` içindeki güvenlik kuralı (CSP) sadece uygulamanın kendi kodunu çalıştırır; yeni bir adrese `fetch` atılacaksa oraya eklenmeli.
- Sitelere tarayıcı gibi değil, `NovelCeviri` adıyla istek atılır.
- Yazı tipleri `public/fonts/` içindedir; internetsiz de aynı görünür.

## Notlar

- Yalnızca `re-library.com` bağlantıları kabul edilir. Yeni site için `public/lib/parser.js` içindeki `ALLOWED_HOSTS` ve `parseChapter` güncellenmeli.
- Testler: `npm test` (DeepL testleri sahte yanıtlarla çalışır; gerçek kota harcanmaz).
- Geliştirme planı ve kararlar: `docs/plan.md`.
