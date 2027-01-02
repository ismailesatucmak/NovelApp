# Uygulama Planı: Ayarlar, DeepL, ML Kit ve Kurulum Sihirbazı

Kaynak: `a.txt` içindeki kararlar (2026-10-13). Kural: uygulama telefonda sunucusuz çalışmaya devam eder.

Çeviri motoru sırası: **DeepL (seçiliyse) → Google** (ML Kit Faz 4 sonrası kaldırıldı)

## Kesinleşen kararlar (2026-10-13)

1. Ayarlar **tam sayfa** bir ekran olacak.
2. Ön yükleme/toplu indirme motoru her seferinde değil, **sihirbazda bir kez** sorulur; Ayarlar'dan değişir.
3. Kurulum sihirbazı **ilk kullanımda bir kez** açılır (kullanıcı uygulamayı silip kurarak deneyecek).
4. DeepL hesabı **Developer planı**: toplam **1.000.000 karakter, tek seferlik, yenilenmiyor** (DeepL `/v2/usage`: `character_limit: 1000000` ile doğrulandı). ≈ 50–65 bölüm.
   Anahtar sadece testte kullanılır; hiçbir dosyaya ve git'e yazılmaz.

---

## Faz 0 — Hazırlık ve güvence ✅

- [x] Projede **git** başlat; mevcut hâli ilk commit olarak kaydet (`.gitignore`: node_modules, android derleme çıktıları, APK, data/).
- [x] Yarım kalan **çeviri dili** özelliğinin emülatör doğrulamasını bitir (dil seçici, dil değişimi, bölüm listesi). Commit.
- [x] Her fazın sonunda: testler + emülatör kontrolü + APK + commit.

**Neden önce:** Sonraki fazlar depolama biçimini değiştiriyor; bir şey ters giderse geri dönebilmek için.

---

## Faz 1 — Ayarlar ekranı (a.txt 1, 4) ✅

- [x] Üst çubuktaki **Aa** yerine **Ayarlar** (⚙) düğmesi.
- [x] Ayarlar **tam sayfa** bir ekran olur (kendi geçmiş kaydı var → Android geri tuşu ayarları kapatır).
- [x] Bölümler:
  - **Okuma görünümü:** tema, yazı tipi, boyut, satır aralığı, kenar boşluğu, iki yana yaslama, okuma şekli
  - **Çeviri:** çeviri dili, çeviri motoru, DeepL anahtarı ve kotası (Faz 3), çevrimdışı yedek diller (Faz 4), ön yükleme motoru
  - **Okuma yardımcıları:** ekranı açık tut, odak modu, otomatik kaydırma hızı
  - **Verilerim:** yedek al / geri yükle
  - **Yardım:** Nasıl kullanılır?
- [x] **Kaydırma taşması hatası (a.txt 4):** ayarlar en alta kaydırılınca arkadaki kitap sayfasının kayması engellenir (tam sayfa olunca okuyucu arkada kaymaz; ayrıca `overscroll-behavior: contain`).
- [x] Okurken yazı boyutu gibi hızlı değişiklikler için: ayarlardan dönünce okunan paragraf korunur (mevcut çapa sistemi).

---

## Faz 2 — Çeviri motoru altyapısı (tüm motorlar için ortak) ✅

- [x] Çeviriler **dil + motor** bazında saklanır (`translations["deepl:tr"]`, `["google:tr"]`, `["mlkit:tr"]`). Mevcut çeviriler otomatik olarak "google" sayılır (geçiş + test).
- [x] Bir bölümün hangi çevirisinin gösterileceği: novel/bölüm tercihi → varsa o motor; yoksa en kalitelisi (DeepL > Google > ML Kit).
- [x] Bölüm başında küçük **motor etiketi** ("DeepL", "Google", "Çevrimdışı").
- [x] **Yedek zinciri** tek bir saf fonksiyonda: motor başarısız olursa (kota bitti, dil desteklenmiyor, internet yok, istek sınırı) sıradakine geç; nedenini döndür. Testlerle.
- [x] Sözlük olduğu gibi kalır (a.txt 17): her motorun çıktısına aynı sözlük uygulanır.

---

## Faz 3 — DeepL (a.txt 12–16, 18) ✅

**Anahtar ve kota**
- [x] Ayarlar → Çeviri → **DeepL anahtarı** alanı + **"API anahtarı al"** düğmesi (DeepL'in anahtar sayfasını telefonun varsayılan tarayıcısında açar).
- [x] Anahtar girilince hemen denenir; **toplam kalan** gösterilir: "1.000.000 karakterden 986.000 kaldı (≈ 48 bölüm)". Yenilenme tarihi iddia edilmez (DeepL bildirmiyor). Ücretsiz (`:fx`) / ücretli anahtar otomatik ayırt edilir.
- [x] Anahtar sadece telefonda saklanır; **yedek dosyasına girmez**.

**Kullanım (B + C birlikte)**
- [x] Bölüm listesinde **"Bu novel'ı DeepL ile oku"** anahtarı (novel bazında).
- [x] Okurken **"DeepL ile yeniden çevir"** düğmesi (bölüm bazında); Google çevirisi de saklı kalır, karşılaştırılabilir.
- [x] **Ön yükleme ve toplu indirme motoru** bir ayar olur: DeepL mi Google mı (sihirbazda bir kez sorulur, Ayarlar'dan değişir). **Varsayılan Google**; DeepL seçilirse "tek seferlik kotayı hızlı tüketir" uyarısı.
- [x] "Bu novel'ı DeepL ile oku" açılırken kalan kotanın yaklaşık kaç bölüme yettiği gösterilir.
- [x] **Kota bitince otomatik Google'a geç** ve bir kez bildir ("DeepL kotan bitti; çeviriler Google ile devam ediyor" (kota tek seferlik, "bu ay" denmez)).
- [x] DeepL'in desteklemediği dil seçiliyse otomatik Google; dil seçicide DeepL destekli diller işaretlenir.

**Teknik**
- [x] Telefonda istekler yerel HTTP ile (CORS engeli yok). Bilgisayar sürümünde DeepL yok (karar: önemli olan APK).
- [x] Paragraflar liste olarak gönderilir (satır kayması riski yok); istek başına metin/boyut sınırına göre parçalama.
- [x] Google ↔ DeepL dil kodu eşlemesi (ör. `zh-CN` ↔ `ZH-HANS`, `pt` → `PT-BR`).
- [x] Testler: sahte DeepL yanıtlarıyla (kota bitti, geçersiz anahtar, desteklenmeyen dil).

---

## Faz 4 — ML Kit çevrimdışı yedek (a.txt 5, 7–11) ❌ KALDIRILDI (2026-10-14)

> **Neden kaldırıldı:** Bölüm metni siteden çekilirken internet zaten vardır, o an Google da çevirir. ML Kit'e sıra gelmiyordu; internetsiz *yeni* bölüm çevirmek metin elde olmadığı için imkânsız. Tek gerçek faydası (toplu indirmede Google istek sınırı) pratikte yaşanmadı. Paket, ayarlar kartı, kurulum adımı, "Çevrimdışı çevir" ve "İnternet geldi" sorusu silindi. Eski `mlkit:xx` çevirileri yok sayılır (internet varken Google ile yeniden çevrilir); telefonda kalan modeller ilk açılışta bir kez silinir (`removeOldOfflineModels`). Aşağısı tarihçe.

- [x] `@capacitor-mlkit/translation` 8.2.1 (sadece Android).
- [x] **Varsayılan: İngilizce + Türkçe** modelleri (~60 MB), **sadece Wi-Fi** ile. (Açma/kapama sihirbazda sorulacak — Faz 5; şimdilik Ayarlar → Çeviri → Çevrimdışı yedek'ten dil eklenir.)
- [x] Ayarlar → **Çevrimdışı yedek diller** menüsü: yedek dilleri seç → gerekli modeller iner; indirili modeller, boyutları, **Sil**.
- [x] İndirme durumu: **"Wi-Fi bekleniyor…"**, "İniyor…", "Hazır"; Wi-Fi gelince kendiliğinden başlar, bitince uygulama içi bildirim verir. İndirme sadece Wi-Fi varken başlatılır (eklentiye Wi-Fi'sız verilen indirme ~2 dk gecikiyordu).
- [x] Yedek çeviri **sadece model gerçekten indirilmişse** kullanılır (aksi halde işlem takılır).
- [x] **Doğrulama (önce):** ML Kit satır sonlarını **korumuyor** (8 paragraf tek paragrafa birleşti) → paragraf paragraf, aynı anda 4 istek (60 paragraf ≈ 9 sn).
- [x] **İnternet geri gelince (a.txt 8):** çevrimdışı çevrilmiş bölüm açıkken "İnternet geldi. Bu bölümü daha kaliteli çevirmek ister misin?" sorulur (Google/DeepL ile yeniden çevir).

---

## Faz 5 — İlk açılış kurulum sihirbazı + "Nasıl kullanılır?" (a.txt 3, 6, 11) ✅

Mevcut 4 sayfalık karşılama ekranının yerine geçer. Bir kez sorulur, tercihler kaydedilir; hepsi sonra Ayarlar'dan değişir.

1. **Hoş geldin** — uygulama 2 cümlede ne yapar.
2. **Çeviri dili** — varsayılan Türkçe, istenirse değiştir.
3. **Çeviri motoru** — Google (anahtarsız) ya da DeepL (anahtar gir / "API anahtarı al"; atlanabilir).
4. **Ön yükleme motoru** — DeepL seçildiyse: ön yükleme DeepL mi Google mı?
   (DeepL seçimi "novel'lar varsayılan olarak DeepL" demek; her novel bölüm listesinden ayrıca seçilebilir. Ayarlar → Çeviri'den değişir.)
5. **Çevrimdışı yedek** — "Çevrimdışı yedek çeviri açılsın mı? (Wi-Fi'da yaklaşık 60 MB indirilir)".
6. **Görünüm** — tema ve okuma şekli (kaydırarak / sayfa sayfa), canlı önizleme.
7. **Hazır** — örnek bir bölümle dene / kendi bağlantını yapıştır.

- [x] **"Nasıl kullanılır?"** yeniden yazılır: kısa, günlük dille, adım adım; Ayarlar → Yardım'dan açılır.

---

## Faz 6 — Son kontrol ve teslim ✅

- [x] Tüm testler, emülatörde uçtan uca: ilk kurulum, DeepL (gerçek anahtarla), kota bitişi (bayrakla benzetim), uçak modunda ML Kit, internet geri gelince soru, geri tuşu.
  Bu aşamada bulunan ve düzeltilen: varsayılan motor (kurulumda DeepL seçimi) hiç uygulanmıyordu (`getNovelEngine` bekleme hatası);
  kota bitince bildirim "kullanılamıyor" diyordu; DeepL kullanılamazken "DeepL ile yeniden çevir" görünüyordu.
- [x] README ve `docs/ozellik-fikirleri.md` güncellendi; APK; commit.

**Sonradan (2026-10-13, kullanıcı geri bildirimi):**
- [x] Onay kutuları (internet geldi, anahtar/yedek silme) uygulamanın kendi Türkçe kutusu (`ui/confirm.js`).
- [x] Çevrimdışı modellerin gerçek boyutu ölçülüp yazılır (Türkçe 43 MB; İngilizce ayrıca yer kaplamaz). İnmeden önce ML Kit boyut bildirmez → "30–45 MB".
- [x] DeepL kotası "Kalan: X karakter (≈ N bölüm)" + "Kullanılan / limit · ne zaman alındı" olarak gösterilir.
- [x] Okurken "Çevrimdışı çevir": internet varken de bölüm telefonda çevrilir.
- [x] **Karar (kota en az):** DeepL novel'ında daha önce okunmuş bölümler mevcut çevirisiyle açılır; sadece hiç açılmamış bölümler DeepL'e gider.

---

## Genel okuma uygulamasına geçiş (2026-12-27)

Yol haritası ve gerekçeler: `reports/Genel kitap okuma uygulaması yol haritası.md`.

### Aşama 0 — Sağlam zemin ✅

- [x] Otomatik yerel yedek (WebView bozuk IndexedDB'yi silebiliyor): iç kopya + Belgeler/NovelCeviri, son 5 gün; boş veri yedeklenmez; veri kaybolursa açılışta sorulur.
- [x] Android bulut yedeğine ve telefon aktarımına sadece `yedek` klasörü girer (DeepL anahtarı ve veritabanı girmez). Emülatörde doğrulandı.
- [x] Güvenlik kuralı (CSP): EPUB desteğinden önce şarttı.
- [x] Sitelere dürüst uygulama kimliği (`NovelCeviri/1.1`).
- [x] Re:Library'ye izin e-postası gönderildi (2026-12-27); yanıt bekleniyor. Yanıt gelene kadar bu kaynağa yeni özellik eklenmez.

### Aşama 1 — Kendi kitapların ✅

- [x] EPUB denemesi: *Savaş ve Barış* (369 bölüm) emülatörde ~3 sn'de ekleniyor.
- [x] **Karar:** foliate-js yerine kendi ayrıştırıcımız (`epub.js` + fflate). foliate-js kitabı ayrı çerçevede çiziyor; çeviri, sözlük, vurgu, kaldığın yer ve sayfa modu kitaplar için yeniden yazılacaktı. Kitabın bölümleri web novel'larla aynı biçime çevrilir; kitaptaki kod ve stil hiç kullanılmaz. Bedeli: kitabın özel sayfa düzeni (tablo, süslemeler) görünmez.
- [x] Kitaplığa EPUB ekleme, kapak, içindekiler, resimler, silme; seçili dildeki kitap çevrilmeden okunur; kitaplarda varsayılan motor Google.
- [x] TXT dosyası açma (v1.3).
- [x] Yer imi (v1.3).
- [x] Dosya yöneticisinden "Birlikte aç" (v1.3).
- [x] **Karar (kullanıcı, 2026-12-27):** uygulama kendiliğinden bir şey indirmez ve kitap dosyasının kopyasını kendiliğinden saklamaz. Sıradaki bölüm ve yeni bölüm kontrolü varsayılan olarak kapalı ("Kendiliğinden indir" ayarı). Yeni kaynaklar da (Vikikaynak, Gutenberg) sadece dokununca indirmeli.
- [x] "Dosya olarak indir (EPUB)": geri eklenince kaldığın yer, notlar ve yer imleri yerini bulur (v1.4).
- Bilinen risk: uygulama büyük bir yazmanın ortasında öldürülürse WebView veritabanını silebiliyor (emülatörde üretildi). Bozulma ilk açılışta değil, sonraki açılışta da ortaya çıkabiliyor (v1.5 denemesinde bir kez; temiz veritabanında 14 büyük yazma + yenilemede hiç olmadı). Yedek kitaplığı, notları ve yer imlerini geri getirir; kitap dosyası, çevrilmiş bölümler ve DeepL anahtarı elle yeniden eklenir.
- [x] İtalik/kalın yazı ve şiir satırları (v1.5): paragrafta `marks` (konumlar) ve `verse` (satır / kıta sonu); metin düz kaldığı için çeviriler geçerli kalır.
  - **Karar:** çeviride sadece emin olunan vurgu gösterilir (tamamı italik paragraf/cümle, aynen kalan ad). Çeviri motoruna etiket gönderilmez. Kitabın CSS dosyası okunmaz; etiket, satır içi stil ve `italic`/`bold`/`poem` gibi sınıf adları yeter.
  - Eski kitaplar yeniden eklenince görünür. Şiirler satırlara bölündüğü için blok sırası kayar: vurgular alıntıdan yeniden bulunur; yer imi ve kaldığın yer şiirli bölümde birkaç satır kayabilir.

### Aşama 2 — Açık kitaplıklar

- [x] Vikikaynak ve Project Gutenberg'de arama ve indirme (v1.6). Arama da indirme de sadece dokununca yapılır; arama sonuçlarında kapak resmi istenmez.
- [x] Ön gösterim (v1.8): sonuca dokununca kapak ve ilk 2–3 bölüm. Kaydedilmez; son 5 ön gösterim bellekte tutulur.
  - **Karar:** Gutenberg'de düz metnin ilk 150.000 baytı istenir (HTTP Range). Sıkıştırma kapatılmalı (`Accept-Encoding: identity`): yarım gzip yanıtı Android'de hata veriyor.
  - Bölümleri başlıktan bulunamayan kitapta (ör. *Sherlock Holmes*) tek parça bir alıntı gösterilir.
  - **Karar:** Gutenberg için yeni OPDS 2 (JSON) kataloğu kullanılır; eski XML yayını 2027'de kapanacak. Yeni katalog henüz "deneme" sayılıyor, değişirse `gutenberg.js` uyarlanır.
  - **Karar:** Vikikaynak'ın EPUB aracı (WS Export) otomatik istekleri istemiyor; metin MediaWiki API'den alınır. Alt sayfalar 20'şer 20'şer tek istekte birleştirilir; içindekiler sayfaları tek tek alınır (göreli bağlantılar toplu istekte bozuluyor).
  - **Karar (kullanıcı, 2026-12-27):** iki sitenin istediği iletişim adresi olarak GitHub sayfası gönderilir; Re:Library ve çeviri isteklerine eklenmez.
  - Kitabın kimliği kaynaktaki adından üretilir: sitedeki metin yenilense de notlar ve kaldığın yer korunur.
- [ ] İsteğe bağlı: İngilizce Vikikaynak, başka OPDS kitaplıkları (unglue.it).

### Aşama 3 — Okuma deneyimi

- [x] Sesli okuma (v1.7): `ReadAloudPlugin.java` (Android TextToSpeech) + `speech.js` + `read-aloud.js`.
  - **Karar:** hazır eklenti yerine kendi küçük eklentimiz; hazır eklentinin güncel sürümü Capacitor 9 istiyor. Ayrıca yalnızca telefonda kurulu, internetsiz sesin seçildiğinden emin olmak gerekiyordu. Ses yoksa indirilmez; telefonun ses ayarları önerilir.
  - Okunan cümle CSS Custom Highlight ile işaretlenir; metnin yapısı değişmediği için seçim, vurgu ve sayfalar etkilenmez.
  - Sonraki bölüme sadece bölüm telefonda hazırsa (ya da "Kendiliğinden indir" açıksa) geçer.
  - Ekran kapanınca ya da uygulamadan çıkınca durur. Arka planda okuma için bildirimli bir Android hizmeti gerekir; yapılmadı.
- [x] Kelime sözlüğü, "Anlamı" (v1.7): Türkçe → Türkçe Vikisözlük, diğerleri Google Çeviri'nin sözlük bilgisi. Sadece dokununca sorulur, sonuç saklanmaz.
  - Çekimli kelimede asıl sözcük gösterilir; hiç yoksa en yakın kök "tahmin" olarak belirtilir.
  - Bilinen sınır: Vikisözlük kısa sürede çok istek gelince (denemede bir dakikada ~10) reddediyor. İletişim adresi gönderilmiyor; onay sadece kitap kaynakları için verildi.
- [x] Kitaplık'ta Kitaplar / Novel'lar bölümleri (v1.8).
- [x] Kitap içinde metin arama (v1.8): bölüm listesinde; ekranda görünen metinde arar, dizin tutmaz. *Savaş ve Barış* (369 bölüm) emülatörde yaklaşık 2 saniye.
- [x] Ses tuşlarıyla sayfa çevirme (v1.8): başta kapalı. Tuşlar yalnızca okuma ekranında, ayar ve pencereler kapalıyken, sesli okuma çalmıyorken yakalanır.
- [x] Ekran kapalıyken sesli okuma ve uyku zamanlayıcısı (v1.13; süre bölüm değişirken dolarsa da durması v1.14): `ReadAloudService.java` yalnızca bildirimi, medya oturumunu ve uyanık tutmayı üstlenir; ne okunacağına yine `read-aloud.js` karar verir.
  - Sonraki bölüme ancak telefonda hazırsa geçer. "Kendiliğinden indir" açıksa ekrana dokunulmadan en çok 10 bölüm.
  - Bildirim izni istenmez (medya oturumu bildirimleri bu izinden muaftır).
  - Kısa sesler (bildirim, arama) bitince okuma kendiliğinden sürer; kulaklık çıkarsa ya da başka uygulama çalarsa duraklar.
  - Duraklatılan okuma 10 dakika sonra kapanır.

### Aşama 4 — Çizgi roman, manga ve PDF

- [x] CBZ (v1.9): sayfa sayfa ve şerit görünüm, sağdan sola okuma, yakınlaştırma, yer imi, ses tuşları, "Birlikte aç", CBZ olarak indirme.
  - **Karar:** dosya bütün olarak belleğe alınmaz; ZIP'in dizini okunur, sayfalar tek tek IndexedDB'ye yazılır. Android'in dosya seçicisinden gelen dosyada her okuma, boyundan bağımsız ~150 ms sürüyor; bu yüzden dosya 8 MB'lık parçalarla okunur (`bufferedFile`). Emülatörde 90 MB (59 sayfa) 12 saniyede eklendi; 220 MB'lık dosya da açıldı.
  - **Karar:** sayfalar telefona kopyalanır, asıl dosyaya bağlanılmaz: dosya taşınınca eser açılmaz olurdu.
  - Yazma sırasında uygulama öldürülürse WebView veritabanı zarar görebiliyor; bu yüzden 20 MB'tan büyük dosyadan önce yedek alınır. Üç kez öldürme denemesinde kitaplık sağlam kaldı, yarım kalan sayfalar sonraki açılışta silindi.
  - Kimlik ZIP dizininin özetinden üretilir. İndirilen CBZ'de `novel-ceviri.json` bulunur: yeniden eklenince kaldığın yer ve yer imleri geri gelir.
  - **Karar:** çizgi romanlar çevrilmez, hiçbir yere gönderilmez. CBR/CB7 açılmaz; kullanıcıya CBZ'ye çevirmesi söylenir.
- [x] Kendiliğinden güncelleme (v1.10): GitHub Releases → `update.json` + `NovelCeviri.apk`.
  - **Karar (kullanıcı, 2026-12-28):** uygulama güncellemesi, "hiçbir şey kendiliğinden inmesin" kuralının tek istisnasıdır; ayarı başta açıktır.
  - **Karar:** kurulum uygulamayı kapattığı ve yarım yazma veritabanını silebildiği için sadece uygulamadan çıkıldıktan 15 saniye sonra, süren iş yokken ve yedek alındıktan sonra yapılır. Dosya seçici ya da paylaşım ekranı açıkken yapılmaz.
  - **Karar:** sürümler bu bilgisayardaki `~/.android/debug.keystore` ile imzalanır, çünkü telefondaki kurulumlar da bununla imzalı. Bu dosya kaybolursa güncelleme yapılamaz; depoya konmaz. Yayımlanan APK hata ayıklamaya kapalıdır.
  - Play Protect tanımadığı APK'da sessiz kurulumda bile tarama penceresi açıyor (emülatörde görüldü); aynı APK bir kez taranınca sormadı. Bu yüzden sürüm yayımlanmadan önce emülatörde taratılır. Kullanıcı "yükleme" derse o sürüm kendiliğinden yeniden denenmez.
- [x] MIT lisansı kaldırıldı, tüm hakları saklı (kullanıcı, 2026-12-28).
- [x] PDF (v1.11): metin olarak (sıradan kitap: çeviri, arama, sesli okuma) ya da sayfa olarak (sayfa okuyucu); ekleme sırasında sorulur.
  - **Karar:** tek yol seçilmedi. Metin çıkarma romanda iyi, tablolu ve formüllü dosyada kötü; sayfa görünümü telefonda küçük ama her dosyada doğru. Taranmış dosya soru sorulmadan sayfa olarak açılır.
  - **Karar:** sayfa olarak eklenen PDF'te sayfa resimleri değil dosyanın kendisi saklanır (4 MB'lık parçalar), sayfa açılınca çizilir. Adresi `sayfa:`; kitaplıkta "Kitaplar"dadır, çizgi romana karışmaz.
  - **Karar:** pdf.js 6 (legacy) yalnızca PDF açılırken yüklenir; WebView 125+ ister. Daha eskisinde yalnızca PDF açılmaz ve WebView'i güncellemesi söylenir (eski bir cihazda denenmedi). APK ~2,8 MB büyüdü.
  - pdf.js yumuşak tireyi (U+00AD) siliyordu, satır sonunda bölünen kelimeler birleşmiyordu: `public/vendor/pdfjs/README.md`'deki tek değişiklik bunun için.
  - WebView'de `canvas.toBlob` 4 sn bekliyor; `toDataURL` 0,2 sn. Seçiciden aynı anda 4 parça okumak tek tek okumaktan 4 kat hızlı.
  - Emülatörde: 193 sayfalık roman ~7 sn, 106 MB'lık tarama gerçek dosya seçicisinden 12–16 sn'de ekleniyor. Yazılı sayfa ~0,3 sn'de çiziliyor. Büyük taranmış (JPEG 2000) dosyada ilk sayfa ve uzağa atlama 5–6 sn, sıradaki sayfa ~1 sn.
  - Büyük bir eklemeden sonra üstüne kurulumda bir kez bütün veritabanı silindi (yedekten dönüldü). 8 tam tur, 3 yarıda kesme ve dolu diskte 4 ani kapatmada tekrarlanmadı; nedeni bulunamadı.
  - Bilinen eksik: yazı arasındaki resimler, italik/kalın ve şiir düzeni metin görünümüne alınmıyor; tarayıcının (OCR) yanlışları düzeltilmiyor.
- [x] Kaynak sistemi ve Pepper&Carrot (v1.12): izinli sitelerdeki çizgi romanlar indirmeden okunur.
  - **Karar (2027-01-02):** izinsiz bölüm yayımlayan manga siteleri ve MangaDex kaynak olarak eklenmez; yalnızca açık lisanslı ya da yayın hakkı olan siteler eklenir.
  - **Karar (kullanıcı):** sayfalar kaydedilmez. Açık bölümünkiler bellekte durur, bölüm değişince silinir; kaydedilen yalnızca bölüm listesi ve küçük kapaktır.
  - **Karar:** yeni bölüme yalnızca "Denetle"ye basınca bakılır; "Kendiliğinden indir" açık olsa da bu kaynaklara gidilmez.
  - Adres `kaynak:<site>/<eser>/<bölüm>/`; bölüm numarası kullanıldığı için sitedeki ad değişse de kaldığın yer korunur. Okuma dili değişince liste o dilde yeniden alınır.
  - Pepper&Carrot'ta 4, 12 ve 28. bölümlerin birer sayfası `.gif` (39 bölümün dosya listesi denetlendi). Bölüm adları ve tarihleri sitenin sayfasından okunur; sayfa değişirse adlar dosya adından üretilir.
  - Popüler mangalar için AniList'ten resmî okuma yerleri gösterilir. Koşulları ticari olmayan kullanıma izin veriyor; sonuç saklanmaz. Türkçe resmî bağlantı çok az.
- [ ] İsteğe bağlı: iki sayfa yan yana; xkcd; yerel ağdaki kendi arşivin (Komga).

---

## Riskler

| Risk | Önlem |
|---|---|
| Depolama biçimi değişimi mevcut çevirileri bozar | Faz 0'da git; geçiş fonksiyonu testli; eski kayıtlar "google" sayılır |
| ML Kit satır sonlarını korumaz | Faz 4 başında doğrulama; gerekirse paragraf paragraf |
| DeepL kotası tek seferlik (1M) ve testler de kotadan yer | Testlerin çoğu sahte yanıtlarla; gerçek anahtarla sadece kısa metinler denenir |
| DeepL çıktısında eski sözlük girdileri eşleşmez | Bilinen ve kabul edilmiş durum (a.txt 17) |
