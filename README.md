# Novel Çeviri

Re:Library'deki web novel bölümlerini çeker, Google Çeviri ile Türkçeye çevirir ve okunabilir bir arayüzde gösterir.
Beğenmediğin çevirileri değiştirebilirsin; değişiklikler kişisel sözlüğe kaydedilir ve **eski ve yeni tüm bölümlere** uygulanır.

## Telefona kurulum (Android, sunucu gerekmez)

1. `NovelCeviri.apk` dosyasını telefona at (USB, Google Drive, WhatsApp'ta kendine göndermek vb.).
2. Telefonda dosyaya dokun. "Bilinmeyen kaynaklardan yükleme" izni isterse ver ve kur.
3. Uygulama tamamen telefonda çalışır: bölümü siteden çeker, Google Çeviri ile çevirir, cihazda saklar.

APK'yı yeniden derlemek için (kod değişince): `npm run apk`
→ çıktı: `android/app/build/outputs/apk/debug/app-debug.apk`

> Güncellemeyi her zaman bu bilgisayarda derlenen APK ile üstüne kur; böylece verilerin korunur.
> Uygulamayı kaldırırsan sözlük, kitaplık ve çevrilmiş bölümler silinir.

## Bilgisayarda kullanım (isteğe bağlı)

```bash
npm install
npm start
```

http://localhost:3000 adresini aç. Bilgisayardaki veriler tarayıcıda tutulur ve telefonla **senkronize olmaz**.

## Kullanım

1. Bölüm bağlantısını yapıştır → **Çevir**. Sonraki bölüm arka planda hazırlanır.
   Novel otomatik olarak **Kitaplık**'a eklenir.
2. **Kitaplık** (ana sayfa) okuduğun tüm novel'ları son okunana göre sıralar. Bir karta dokununca
   kaldığın bölüm açılır. Okurken başlığın üstündeki novel adına dokunarak kitaplığa dönebilirsin.
   **Kaldır** novel'ı sadece listeden çıkarır; çevrilmiş bölümler silinmez.
3. Bir kelimeyi/ifadeyi **seç** → alttaki **Çeviriyi değiştir** → yeni karşılığı yaz → **Kaydet**.
4. Değiştirilmiş ifadeler altı çizili görünür; tıklayınca düzenleyebilir veya silebilirsin.
5. **Sözlük** panelinden tüm girdileri yönetebilirsin.
6. **Ekli halleri de değiştir** seçeneği açıksa "kılıç" girdisi "kılıçlar", "kılıçla" gibi halleri de kapsar.
   Kapalıysa yalnızca tam kelime ve kesme işaretli ekler ("Ruby'nin") değişir.

## Okuma özellikleri

- **Kaldığın yer:** Her bölümde nerede kaldığın kaydedilir; bölümü açınca oraya döner. Kitaplık kartında yüzde görünür.
- **İlerleme:** Üstte ince ilerleme çizgisi, sağ altta "%42 · ~6 dk kaldı". Süre okuma hızına göre zamanla kendini ayarlar.
- **Aa (Görünüm):** Tema (Otomatik, Açık, Sepya, Koyu, Siyah), yazı tipi, yazı boyutu, satır aralığı, kenar boşluğu, iki yana yaslama.
- **Ekranı açık tut** ve **odak modu** (aşağı kaydırınca üst çubuk gizlenir): Aa panelinden açılıp kapatılır.
- **Yedek al / geri yükle:** Aa panelinin altında. Sözlük, kitaplık, kaldığın yerler ve ayarlar (istersen çevrilmiş bölümler de)
  tek bir dosyaya yedeklenir. Telefonda paylaşım menüsü açılır (Drive'a kaydet, kendine gönder vb.).
  Geri yükleme mevcut verileri silmez, birleştirir.

## Novel özellikleri

- **Bölüm listesi:** Kitaplık kartındaki **Bölümler** ya da okurken başlığın üstündeki novel adı. Kapak, Türkçe özet,
  Türkçe bölüm adları ve her bölümün durumu (okundu, yüzde kaç okundu, cihazda) görünür.
- **Yeni bölüm kontrolü:** Kitaplık açılınca her novel en fazla 6 saatte bir kontrol edilir; kartta "3 yeni" rozeti çıkar.
  Bölüm listesindeki **↻ Güncelle** ile hemen kontrol edilir. (Bildirim değildir; uygulama açıkken çalışır.)
- **Çevrimdışı indirme:** Bölüm listesinde "sonraki 10 bölümü … İndir ve çevir". Bölümler sırayla hazırlanır;
  uygulama açık kalmalıdır. İptal edilebilir.
- **Novel'a özel sözlük:** Kelime değiştirirken "Sadece bu novel'da geçerli" işaretliyse girdi sadece o novel'a uygulanır.
  Aynı ifade için novel'a özel girdi genel girdiyi ezer.
- **Paragraf aslı:** Bir paragrafa dokununca İngilizce aslı altında açılır; tekrar dokununca kapanır.
- **Otomatik kaydırma:** Sol alttaki ▶ (sadece kaydırmalı modda). Hız dakikada satır olarak ayarlanır;
  ekrana dokununca durur.
- **Sayfa sayfa okuma:** Aa → Okuma şekli. Ekranın sağ/sol kenarına dokun ya da parmakla kaydır.
  Son sayfadan sonra sonraki bölüm açılır. Modlar arası geçişte ve yazı ayarı değişince aynı paragrafta kalınır.

## Defter, kelimeler, istatistik ve raflar

Ana sayfanın üstünde dört sekme var: **Kitaplık · Defter · Kelimeler · İstatistik**.

- **Seçim çubuğu:** Okurken bir yeri basılı tutup seç → **Vurgula · Not · Kelime · Değiştir**.
  Vurgular tek paragrafla sınırlıdır; sözlük değişse de yerinde kalır. Vurguya dokununca rengi ve notu düzenlenir.
- **Defter:** Tüm vurgu ve notlar novel'a göre gruplu; renge ve "sadece notlar"a göre süzülür, aranır; **Git** o yere götürür.
- **Kelimeler:** Kaydettiğin kelimeler cümleleriyle. Okurken seçip değiştirdiğin çeviriler de buraya eklenir.
  **Tekrar et** kartları gösterir: Biliyorum → 1, 2, 4, 8, 16 gün sonra tekrar; Tekrar et → yarın.
- **İstatistik:** Bugün / günlük hedef halkası, seri (günde en az 1 dk), bu hafta, toplam ve 14 günlük grafik.
  Süre sadece okuma ekranında ve okurken sayılır (iki hareket arası en fazla 3 dk).
- **Raflar:** Okuyorum, Okuyacağım, Beklemede, Bitti. Kart üzerindeki menüyle taşınır; okumaya başlayınca
  Okuyacağım/Beklemede → Okuyorum'a geçer. Bölüm listesindeki **+ Kitaplığa ekle** novel'ı Okuyacağım'a koyar.
  Novel'ın ana sayfa bağlantısı yapıştırılırsa bölüm listesi açılır.
- **Karşılama:** İlk açılışta kısa tanıtım; Aa → **Nasıl kullanılır?** ile tekrar açılır.
- **Yedek (sürüm 3):** Vurgular, kelimeler ve istatistikler de yedeğe girer. Geri yükleme birleştirir; yedekten
  sonra sildiğin şeyler geri yükleyince geri gelir.

## Nasıl çalışır

- Bütün iş `public/lib/` içinde, cihazın kendisinde yapılır:
  `parser.js` (bölümü ayrıştırır), `translator.js` (Google Çeviri), `db.js` (IndexedDB'de saklar),
  `backend.js` (kitaplık, sözlük, önbellek), `glossary.js` (sözlük eşleştirme),
  `prefs.js` (görünüm ayarları), `progress.js` (kaldığın yer, ilerleme, odak modu), `wake.js` (ekranı açık tut),
  `backup.js` (yedekleme), `novels.js` (bölüm listesi, yeni bölüm kontrolü, toplu indirme).
- Arayüz modülleri `public/ui/`: `toc.js` (bölüm listesi), `paged.js` (sayfa sayfa okuma), `autoscroll.js`.
- Yazı tipleri (`public/fonts/`) uygulamanın içinde; internetsiz de aynı görünür.
- Telefonda sayfalar Capacitor'un yerel HTTP'si ile indirilir. Bilgisayarda tarayıcı Re:Library'ye
  doğrudan erişemediği için `src/server.js` içindeki `/proxy` aracılık eder.
- Ham Google çevirisi bir kez kaydedilir; sözlük çeviri **gösterilirken** uygulanır. Bu yüzden bir
  değişiklik yeniden çeviri gerektirmeden tüm bölümlere anında yansır.
- Bir bölümü siteden tekrar çekip çevirmek için alttaki **Yeniden çevir** butonunu kullan.

## Notlar

- Google'ın ücretsiz uç noktası resmi değildir; çok hızlı okursan geçici olarak istek sınırına (429) takılabilirsin.
  Birkaç dakika bekleyip tekrar dene.
- Yalnızca `re-library.com` bağlantıları kabul edilir. Yeni site eklemek için
  `public/lib/parser.js` içindeki `ALLOWED_HOSTS` ve `parseChapter` güncellenmeli.
- Testler: `npm test`
