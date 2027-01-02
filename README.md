<div align="center">

<img src="public/icon-192.png" width="96" alt="Novel Çeviri simgesi" />

# Novel Çeviri

**Yabancı dildeki kitap ve novel'ları kendi dilinde oku.**
Android için, sunucusuz çalışan, kişisel sözlüklü çeviri okuyucusu.

![Android 7+](https://img.shields.io/badge/Android-7%2B-3a7d44) ![Sürüm 1.14](https://img.shields.io/badge/s%C3%BCr%C3%BCm-1.14-b5442a) ![Sunucusuz](https://img.shields.io/badge/sunucu-gerekmez-555)

</div>

<p align="center">
  <img src="docs/gorseller/kitaplik.png" width="16%" alt="Kitaplık: Kitaplar, Çizgi roman ve Novel'lar bölümleri, kapaklar ve raflar" />
  <img src="docs/gorseller/ongosterim.png" width="16%" alt="Ücretsiz kitabın ön gösterimi: kapak ve ilk bölümler" />
  <img src="docs/gorseller/liste.png" width="16%" alt="Kitabın çevrilmiş bölüm listesi" />
  <img src="docs/gorseller/oku.png" width="16%" alt="Okuma ekranı: çeviri, sözlük terimi ve altında İngilizce aslı" />
  <img src="docs/gorseller/cizgi-roman.png" width="16%" alt="Çizgi roman okuyucu: tam ekran sayfa ve sayfa çubuğu" />
  <img src="docs/gorseller/ayarlar.png" width="16%" alt="Ayarlar ekranı" />
</p>

## Ne yapar?

- **EPUB, PDF ve TXT kitaplarını açar.** Uygulamadan seçebilir ya da dosya yöneticisinde kitaba dokunup "Novel Çeviri" ile açabilirsin. Kitap başka dildeyse açtığın bölümü çevirir, zaten senin dilindeyse olduğu gibi gösterir.
- **PDF'i iki biçimde gösterir.** *Metin olarak* açınca yazı ekrana göre dizilir, çevrilir, aranır ve sesli okunur. *Sayfa olarak* açınca sayfalar özgün haliyle görünür; tablolu, resimli ve taranmış dosyalar için.
- **Çizgi roman ve manga okur.** CBZ dosyalarını sayfa sayfa ya da aşağı kayan şerit olarak gösterir; manga için sağdan sola çevirir, iki parmakla yakınlaştırır. Resimlerin içindeki yazılar çevrilmez.
- **İzinli sitelerden çizgi roman okutur.** Şimdilik Pepper&Carrot (39 bölüm, 8'i Türkçe). Bölüm listesi, yayın tarihleri ve kaldığın yer görünür; sayfalar okurken gelir, telefona kaydedilmez. Diğer mangaları arayınca resmî okuma yerlerini gösterir.
- **Ücretsiz kitap bulur.** Kitaplık'tan Vikikaynak'ta (Türkçe) ve Project Gutenberg'de (çoğu İngilizce) arar. Kitabın adına dokununca kapağını ve ilk bölümlerini görürsün; **İndir**'e basınca kitaplığına eklenir.
- **Türleri ayrı tutar.** Kitaplık'ta **Kitaplar**, **Çizgi roman** ve **Novel'lar** ayrı bölümlerdir.
- **Kitabın içinde arar.** Bölüm listesindeki kutuya yaz; sonuca dokununca bölüm orada açılır ve aranan yer işaretlenir. İnternet gerekmez.
- **Çeviriyi sana göre düzeltir.** Beğenmediğin bir kelimeyi bir kez değiştirirsin; düzeltme sözlüğüne girer ve **bütün bölümlere** uygulanır.
- **Aslını yanında tutar.** Bir paragrafa dokununca özgün metni altında açılır.
- **Okumayı kolaylaştırır.** Kaldığın yer, sayfa sayfa ya da kaydırarak okuma, temalar, yer imi, vurgu ve notlar, kelime defteri, istatistik, raflar.
- **Sesli okur.** Telefonun kendi sesiyle, internetsiz okur; okunan cümleyi işaretler ve sayfayı kendisi çevirir. Ekran kapalıyken de sürer; bildirimden, kilit ekranından ve kulaklıktan yönetilir. Uyku zamanlayıcısı süre dolunca ya da bölüm bitince durdurur.
- **Kelimenin anlamını gösterir.** Kelimeyi seçip **Anlamı**'na dokun: Türkçe kelimeler Vikisözlük'ten, yabancı kelimeler Google'dan gelir.
- **Kendiliğinden indirmez.** Bölüm ve kitap dosyaları sadece sen isteyince iner (uygulamanın kendi güncellemesi hariç); sıradaki bölümü önceden hazırlamasını Ayarlar'dan açabilirsin.
- **Kendini günceller.** Yeni sürüm GitHub'dan iner ve sen uygulamadan çıkınca kurulur. Ayarlar'dan kapatabilirsin.
- **Verini telefonda tutar.** Hesap ve sunucu yoktur. Çevrilecek metin yalnızca seçtiğin çeviri hizmetine (Google ya da DeepL) gider. Güncelleme denetiminde GitHub'a kişisel bilgi gönderilmez. Kitap ararken yazdığın kelimeler sadece seçtiğin siteye, anlamına baktığın kelime sadece Vikisözlük'e ya da Google'a gider.

<details>
<summary><b>In English</b></summary>

Novel Çeviri is a serverless Android reader that machine-translates EPUB, PDF and plain-text books and web novels (Google Translate or your own DeepL key) and applies your personal glossary to every chapter. It also reads aloud with the phone's own offline voices and looks up words in Turkish Wiktionary or Google. Free books from Turkish Wikisource and Project Gutenberg can be previewed before downloading, and any book can be searched offline. Comics and manga in CBZ files open in a page-by-page or vertical-strip viewer (their text is not translated). Everything is stored on the device. The interface is in Turkish; books can be translated into any language Google supports.

</details>

## Başla

1. Uygulamayı kur (aşağıda) ve kısa kurulumda çeviri dilini seç.
2. **Kitaplık → Dosya seç (EPUB, PDF ya da TXT)** ile telefonundaki bir kitabı ekle.
3. Listeden bir bölüme dokun. İlk açılışta çevrilir, sonra internetsiz de açılır.
4. Bir kelimeyi basılı tut → **Değiştir** ile çeviriyi düzelt, **Anlamı** ile sözlüğe bak.
5. Dinlemek için sol alttaki hoparlöre dokun. Dilinin sesi telefonda yoksa uygulama seni telefonun ses ayarlarına götürür.

Dosyan yoksa **Kitaplık → Ücretsiz kitap bul** bölümünden arayabilirsin. Başka bir kaynak: [Standard Ebooks](https://standardebooks.org/) (İngilizce, ücretsiz EPUB).
Kopya korumalı (DRM) kitaplar açılmaz.

## Kurulum (Android 7 ve üstü)

1. [Son sürümün](https://github.com/ismailesatucmak/NovelApp/releases/latest) sayfasından **NovelCeviri.apk** dosyasını indir ve dokunup kur. Telefon bilinmeyen uygulama için izin isterse ver.
2. Uygulamada **Ayarlar → Yardım ve güncelleme → Kurulum izni ver**'e bir kez dokun. Sonraki sürümler kendiliğinden kurulur (Android 12 ve üstü); eski Android'de her güncellemeyi bir kez onaylaman gerekir. Google Play Protect yeni sürümü tanımıyorsa ana ekranda tarama önerebilir: önce taramayı, sonra yüklemeyi onayla.

### Kaynak koddan derleme

Node.js 22+, JDK 21 ve Android SDK gerekir:

```bash
git clone https://github.com/ismailesatucmak/NovelApp.git
cd NovelApp
npm install
npx cap sync android
cd android
./gradlew assembleDebug        # Windows: .\gradlew.bat assembleDebug
```

APK: `android/app/build/outputs/apk/debug/app-debug.apk`. Telefona at, dokun ve kur.

> Kendi derlediğin APK başka bir anahtarla imzalanır: yayımlanan sürümün üstüne kurulmaz ve oradan güncellenmez.
> Uygulamayı kaldırırsan içindeki veriler silinir. Otomatik yedeğin kopyası **Belgeler/NovelCeviri** klasöründe kalır; yeniden kurunca
> **Ayarlar → Verilerim → Yedeği geri yükle** ile o dosyayı seç. Kitap dosyaları yedekte yoktur: aynı dosyayı (ya da kitabın sayfasından **Dosya olarak indir** ile aldığın EPUB, PDF ya da CBZ dosyasını) yeniden ekleyince kaldığın yer ve notlar geri gelir.

## Durum ve yol haritası

Proje, web novel okuyucusundan genel bir okuma uygulamasına dönüşüyor.

- [x] EPUB, otomatik yedek
- [x] TXT, yer imi, "Birlikte aç"
- [x] İtalik, kalın ve şiir satırları
- [x] Açık kitaplıklar: Vikikaynak ve Project Gutenberg
- [x] Sesli okuma, sözlük
- [x] Ön gösterim, kitap içinde arama, ses tuşlarıyla sayfa çevirme
- [x] Çizgi roman ve manga (CBZ)
- [x] Kendiliğinden güncelleme
- [x] PDF
- [x] Kaynak sistemi ve Pepper&Carrot, resmî okuma yerlerini arama

Gerekçeler: [yol haritası raporu](reports/Genel%20kitap%20okuma%20uygulaması%20yol%20haritası.md) · Ayrıntılı durum: [docs/plan.md](docs/plan.md)

## Çeviri yöntemleri

| Yöntem | Ne zaman | Not |
|---|---|---|
| **Google Çeviri** | Varsayılan | Ücretsiz, anahtar gerekmez. Resmî olmayan uç nokta; çok hızlı okursan kısa süre istek sınırına takılabilir. |
| **DeepL** | Seçersen | Daha akıcı çeviri. Ücretsiz bir DeepL API anahtarı gerekir (Ayarlar → Çeviri → DeepL, "API anahtarı al"). |

- **Sıra:** seçtiysen DeepL → Google. DeepL sadece seçildiyse kullanılır; Google'ın yedeği olarak kota harcanmaz.
- **DeepL kotası** planına bağlıdır (bazı anahtarlar her ay yenilenir, bazıları tek seferliktir). Ayarlar'da kalan miktar ve yaklaşık kaç bölüme yettiği görünür.
  Kota bitince çeviriler kendiliğinden Google ile sürer ve bir kez haber verilir.
- **DeepL'i nerede kullanacağını sen seçersin:**
  - Novel'ların varsayılanı: kurulumda ya da Ayarlar → Çeviri'de. Kitap dosyalarında varsayılan her zaman Google'dır; istersen kitabın bölüm listesinden DeepL'i açarsın.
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

1. Bir bölümün ya da novel ana sayfasının bağlantısını **Kitaplık → Novel'lar** altındaki kutuya yapıştır ve **Aç**'a bas.
   Novel kendiliğinden kitaplığa eklenir.
2. Bir kelimeyi basılı tutup seç → **Değiştir** → yeni karşılığı yaz. Düzeltme bütün bölümlere uygulanır.
   "Sadece bu novel'da geçerli" işaretliyse yalnızca o novel'a uygulanır.
3. Bir paragrafa dokununca İngilizce aslı altında açılır; üstteki **EN** hepsini açar.
4. Yardım: **Ayarlar → Yardım ve güncelleme → Nasıl kullanılır?** Kurulumu baştan yapmak için **Kurulumu yeniden yap**.

## Ayarlar (dişli düğmesi)

- **Çeviri:** çeviri dili (Google'ın desteklediği bütün diller, kendi adlarıyla), DeepL, varsayılan yöntem.
- **Okuma görünümü:** tema (Otomatik, Açık, Sepya, Koyu, Siyah), yazı tipi, boyut, satır aralığı, kenar boşluğu,
  iki yana yaslama, okuma şekli (kaydırarak / sayfa sayfa). Üstte canlı önizleme vardır.
- **Okuma yardımcıları:** ekranı açık tut, odak modu (aşağı kaydırınca üst çubuk gizlenir), ses tuşlarıyla sayfa çevirme (başta kapalıdır; sadece okurken geçerlidir, sesli okuma sırasında tuşlar yine sesi ayarlar), otomatik kaydırma hızı.
- **Verilerim:** yedek al / geri yükle. Geri yükleme mevcut verileri silmez, birleştirir.
  **Otomatik yedek** açılışta ve uygulamadan çıkarken (en fazla saatte bir), ayrıca kitap eklenince hemen alınır, son 5 gün saklanır. Veriler kaybolursa açılışta geri yükleme önerilir.
- **Yardım ve güncelleme:** kendiliğinden güncelleme, yeni sürümü denetleme, nasıl kullanılır, kurulumu yeniden yap.

## Okuma ve novel özellikleri

- **Kaldığın yer** her bölümde hatırlanır; üstte ilerleme çizgisi, sağ altta "%42 · ~6 dk kaldı".
- **Bölüm listesi:** kapak, özet, bölüm adları ve her bölümün durumu (okundu, yüzde kaç, cihazda).
- **Yeni bölüm kontrolü:** bölüm listesinde **↻ Güncelle**. Ayarlar → Okuma yardımcıları → **Kendiliğinden indir** açıksa kitaplık açılınca da kontrol edilir (en fazla 6 saatte bir) ve kartta "3 yeni" rozeti çıkar.
- **Kitabı dosya olarak indir:** kitabın sayfasındaki düğme kitabı EPUB, çizgi romanı CBZ, sayfa olarak eklenmiş PDF'i PDF olarak Belgeler/NovelCeviri/Kitaplar klasörüne kaydeder (özgün metin ve resimler; çeviri girmez).
- **Çevrimdışı indirme:** bölüm listesinde "sonraki 10 bölümü … İndir ve çevir". Uygulama açık kalmalıdır.
- **Sayfa sayfa okuma** ve **otomatik kaydırma** (sol alttaki ▶, sadece kaydırmalı modda).
- **Yer imi:** okurken üstteki yer imi düğmesi bulunduğun yeri işaretler; tekrar basınca kaldırır.
- **İtalik, kalın ve şiir:** şiirler satır satır, kıtalar ayrı gösterilir. Çeviride hangi sözcüğün vurgulu olduğu bilinemediği için italik yalnızca emin olunan yerde görünür (tamamı italik paragraf ya da cümle, aynen kalan adlar); hepsi özgün metinde görünür. Daha önce eklenmiş kitapta görmek için kitabı kaldırıp yeniden ekle.
- **Ücretsiz kitap bul:** Vikikaynak'ta uzun eserler alt sayfalardan toplanıp tek kitap yapılır (*Nutuk* yaklaşık bir dakika sürer); geri tuşu vazgeçer. Vikikaynak'taki resimler alınmaz ve bazı eserler sitede eksiktir. Gutenberg'in telif bilgisi ABD'ye göredir; Türkiye'de durum farklı olabilir.
- **Ön gösterim:** Gutenberg'de kitabın sadece baş kısmı, Vikikaynak'ta ilk bölümler getirilir. Telefona kaydedilmez, çevrilmez; özgün dilinde gösterilir.
- **Kitap içinde arama:** ekranda görünen metinde arar (çevrilmiş bölümde çeviride, çevrilmemişte aslında; öyle bir sonuca dokununca bölüm çevrilir ve paragraf işaretlenir). Büyük/küçük harf ve şapka fark etmez. Novel'larda yalnızca telefondaki bölümler aranır; en fazla 200 sonuç gösterilir.
- **PDF:** **Kitaplık → Kitaplar → Dosya seç** ile eklenir; uygulama nasıl açılacağını sorar.
  - *Metin olarak:* paragraflar birleştirilir, üst bilgiler ve sayfa numaraları ayıklanır, bölümler dosyanın içindekiler listesinden ya da başlıklardan bulunur. Yazı arasındaki resimler alınmaz; formül ve tablolar düzgün çıkmayabilir.
  - *Sayfa olarak:* sayfalar özgün haliyle, sayfa sayfa ya da uzun şerit olarak okunur; çevrilmez. Dosya telefona kopyalanır, yani boyu kadar yer kaplar.
  - İkisi ayrı eserdir: aynı dosyayı yeniden ekleyip öbür biçimi seçersen iki kart olur. Taranmış dosyada yazı olmadığı için soru sorulmaz, sayfa olarak açılır.
  - Parola isteyen PDF açılmaz. PDF için Android System WebView 125 ya da üstü gerekir (Play Store'dan kendiliğinden güncellenir).
- **Çizgi roman ve manga (CBZ):** **Kitaplık → Çizgi roman → Dosya seç** ile eklenir. Sayfalar telefona kopyalanır, yani dosyanın boyu kadar yer kaplar; ekledikten sonra asıl dosyayı silebilirsin. Dosyadaki klasörler bölüm olur.
  - Sayfayı kaydırarak ya da kenara dokunarak çevir, ortaya dokunarak çubukları gizle, iki kez dokunarak ya da iki parmakla yakınlaştır.
  - **Görünüm** düğmesinden sayfa sayfa / şerit ve soldan sağa / sağdan sola seçilir; seçim o esere özeldir. Dosya manga olduğunu belirtiyorsa yön kendiliğinden ayarlanır.
  - CBR (RAR) ve CB7 açılmaz; dosyayı bilgisayarda CBZ'ye çevir.
- **Manga ve çizgi roman ara:** **Kitaplık → Çizgi roman** içindedir; yalnızca düğmeye basınca internete çıkar.
  - *Uygulamada okunabilir:* açık lisanslı ya da izinli kaynaklar. Pepper&Carrot bölümleri seçtiğin dilde varsa o dilde, yoksa İngilizce açılır; bölümün dili listede yazar. Çevrilmez. Başta uzun şerit olarak açılır; **Görünüm**'den değiştirebilirsin.
  - Yalnızca açık bölümün sayfaları bellekte durur; bölüm değişince silinir. Bu yüzden okurken internet gerekir. Telefona bölüm listesi ve küçük bir kapak kaydedilir.
  - **Yeni bölümleri denetle** düğmesi yeni bölümlere bakar; kendiliğinden bakılmaz.
  - *Resmî okuma yerleri:* yazdığın ad AniList veritabanına sorulur; bağlantılar tarayıcıda açılır. Uygulama bu sitelerden sayfa almaz.
- **TXT kitaplar:** bölüm başlıkları ("Bölüm 3", "Chapter IV") kendiliğinden bulunur; başlık yoksa metin eşit parçalara ayrılır.
- **Defter, Kelimeler, İstatistik** sekmeleri: vurgular, notlar ve yer imleri, tekrar kartlı kelime defteri, günlük okuma süresi ve seri.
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
  - `epub.js` EPUB'ı, `txt.js` düz metni bölümlere ayırır; `books.js` kitaplığa ekler. `book-file.js` kitabı EPUB dosyasına çevirir, `save-file.js` telefona kaydeder. `open-with.js` Android'in "Birlikte aç" menüsünden gelen dosyayı okur. Kitabın içindeki kod ve stil hiç kullanılmaz.
  - `pdf.js` PDF'i pdf.js kitaplığıyla parça parça okur ve sayfa çizer; `pdf-lines.js` yazı parçalarını satırlara, `pdf-text.js` satırları paragraf ve bölümlere çevirir. `pdf-import.js` kitaplığa ekler, `pdf-pages.js` sayfaları okurken çizer.
  - `cbz.js` çizgi roman dosyasındaki sayfaları ve bölümleri bulur, `zip.js` dosyayı belleğe almadan parça parça okur, `image-info.js` resmin türünü ve boyutunu anlar; `comics.js` kitaplığa ekler ve CBZ olarak geri verir.
  - `wikisource.js` ve `gutenberg.js` açık kitaplıklarda arar ve indirir. İki site de iletişim adresi istediği için isteklerde bu deponun adresi gönderilir (`http.js`). `preview.js` ön gösterimdeki ilk bölümleri seçer.
  - `comic-sources.js` izinli çizgi roman sitelerinin ortak sistemidir: adres, bölüm listesi, yeni bölümler ve geçici sayfa belleği. Her site ayrı bir modüldür; ilki `peppercarrot.js`. Siteye bu deponun adresi gönderilir. `official-links.js` AniList'te arar.
  - `format.js` kitaptaki italik, kalın ve şiir bilgisini tutar ve çevirideki yerini bulur.
  - `speech.js` metni cümlelere böler ve Android tarafındaki `ReadAloudPlugin.java` ile konuşur. `dictionary.js` kelimenin anlamını Vikisözlük'ten ya da Google'dan alır.
  - `book-search.js` telefondaki bölümlerde arar. Ses tuşlarını Android tarafında `VolumeKeysPlugin.java` yakalar.
  - `glossary.js` sözlüğü eşleştirir, `novels.js` bölüm listesini, yeni bölüm kontrolünü ve toplu indirmeyi yapar.
  - `updater.js` yeni sürümü denetler ve ne zaman kurulacağına karar verir; indirme ve kurulum `UpdaterPlugin.java` içindedir. `busy.js` yarıda kesilmemesi gereken işleri sayar.
  - `network.js` internet bağlantısı olup olmadığını söyler.
- Arayüz modülleri `public/ui/` içinde:
  - Okuma: `toc.js`, `paged.js`, `autoscroll.js`, `read-aloud.js`, `highlights.js`, `dictionary.js`, `bookmarks.js`, `book-search.js`, `volume-keys.js`. Çizgi roman: `comic.js`, `comic-gestures.js`. Kitap ekleme: `add-book.js`, `discover.js`, `preview.js`.
  - Ayarlar: `deepl-settings.js`, `backup-settings.js`, `update.js`.
  - Kurulum ve yardım: `setup.js` (kurulum sihirbazı), `onboarding.js` (nasıl kullanılır).
- **Sözlük çeviri gösterilirken uygulanır.** Bu yüzden bir düzeltme yeniden çeviri gerektirmeden her yöntemin çevirisine anında yansır.
- Telefonda sayfalar ve DeepL istekleri Capacitor'un yerel HTTP'si ile gider (tarayıcı kısıtı yoktur).
  Bilgisayarda Re:Library'ye `src/server.js` içindeki `/proxy` aracılık eder.
- `index.html` içindeki güvenlik kuralı (CSP) sadece uygulamanın kendi kodunu çalıştırır; yeni bir adrese `fetch` atılacaksa oraya eklenmeli.
- Sitelere tarayıcı gibi değil, `NovelCeviri` adıyla istek atılır.
- Yazı tipleri `public/fonts/` içindedir; internetsiz de aynı görünür.

## Notlar

- Bağlantı olarak yalnızca `re-library.com` kabul edilir. Sitenin şartları izinsiz içerik çekmeye izin vermiyor; izin istendi, yanıt bekleniyor. Bu özelliği kullanmadan önce sitenin şartlarına bak.
- Yeni sürüm: sürüm numaralarını artır, commit'i gönder, `npm run release -- --hazirla` ile derle, çıkan APK'yı bir cihaza kurup Play Protect'e tarat, sonra `npm run release -- "Yenilikler"` ile yayımla. Betik testleri, sürümü ve imzayı denetler.
- Testler: `npm test` (DeepL testleri sahte yanıtlarla çalışır; gerçek kota harcanmaz).
- Bu proje Re:Library, Google ya da DeepL ile bağlantılı değildir. Okuduğun içeriğin haklarına uymak sana aittir.

## Lisans

© 2026 İsmail Esat Uçmak. Tüm hakları saklıdır. Kod yalnızca incelenmesi için paylaşılmıştır; yazılı izin olmadan kopyalanamaz, değiştirilemez, dağıtılamaz veya başka projelerde kullanılamaz. Yayımlanan APK kişisel kullanım için ücretsiz indirilebilir. Yazı tipleri ve diğer açık kaynaklar kendi lisanslarıyla dağıtılır:

## Kullanılan açık kaynaklar

[Capacitor](https://capacitorjs.com/) (MIT) · [fflate](https://github.com/101arrowz/fflate) (MIT) · [pdf.js](https://github.com/mozilla/pdf.js) (Apache-2.0; içindeki yazı tipleri ve resim çözücüleri kendi lisanslarıyla, bkz. [public/vendor/pdfjs](public/vendor/pdfjs/README.md)) · [Literata](https://github.com/googlefonts/literata) ve [Manrope](https://github.com/sharanda/manrope) yazı tipleri (SIL OFL 1.1)

Ekran görüntülerindeki kitaplar Project Gutenberg'den alınmıştır (ABD'de telifsiz). Uygulamada okunan Pepper&Carrot: David Revoy, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.tr), [peppercarrot.com](https://www.peppercarrot.com). Çizgi roman sayfası bu proje için çizilmiş bir örnektir.
