# Novel Çeviri'yi genel okuma uygulamasına dönüştürmek

**Önerim:** Uygulama önce telefondaki kitap dosyalarını açabilsin, ardından az sayıda temiz ve açık kaynağa bağlansın. Çeviri ve kişisel sözlük, uygulamanın ayırt edici özelliği olarak kalsın. Kitap, çizgi roman, manga ve novel'ın hepsini açık ve lisansı temiz biçimde sunan tek bir kaynak bulamadım; tür başına ayrı kaynak gerekiyor. İlk iş yeni özellik değil, veri güvenliği olmalı: otomatik yedek hâlâ yok ve DeepL anahtarın Android'in bulut yedeğine giriyor olabilir.

Baştan bilmen gereken iki şey var:

> **1. Büyük, lisansı açık ve Türkçe bir çizgi roman ya da manga API'si bulunamadı.** (API: uygulamaların bir siteden veri istemesi için açılan kapı.) En çok Türkçe manga MangaDex'te var, ama içerik çoğunlukla hayran çevirisi ve izinli olanların payı belirlenemedi.
>
> **2. Şu anki kaynağın olan Re:Library, izinsiz kopyalamayı ve otomatik içerik çekmeyi yasaklıyor.** Kullanım şartları "Copy, scrape, or reproduce content without permission" ifadesiyle bunu açıkça yazıyor ([Re:Library şartları](https://re-library.com/terms-of-service/)). Uygulamanın bugünkü ana işlevi bu kuralla çelişiyor görünüyor.

*Araştırma tarihi: 27 Aralık 2026. "Değerlendirmem" diye işaretlenen yerler benim yorumum; bağlantılı bilgiler bulgudur. Bu rapor hukuki tavsiye değildir.*

## Yapım sırası: önce güvenlik, sonra kendi dosyaların

Aşağıda geçen terimler:

- **EPUB:** yaygın e-kitap dosyası.
- **CBZ / CBR:** içinde sayfa resimleri olan sıkıştırılmış çizgi roman dosyası (ZIP / RAR).
- **OPDS:** okuma uygulamalarının çevrimiçi kitaplıkları gezip kitap indirmesini sağlayan ortak biçim.
- **WebDAV:** kendi dosya alanına uygulamadan erişme yöntemi.
- **CSP:** sayfada hangi kodun çalışabileceğini sınırlayan güvenlik kuralı.
- **WebView:** uygulamanın içinde çalışan tarayıcı parçası.

Sıralama benim değerlendirmem. Büyüklükler birbirine göredir, süre tahmini değildir.

| Aşama | Ne yapılır | Büyüklük | Neden bu sırada |
|---|---|---|---|
| **0. Sağlam zemin** | Otomatik yerel yedek, Android yedek kuralları, güvenlik kuralı (CSP), dürüst uygulama kimliği, Re:Library'ye izin e-postası | Küçük-orta | Veri kaybı ve anahtar riski büyümeden kapanır. Yeni kaynaklar da bu zemine dayanır. |
| **1. Kendi kitapların** | Telefonda kısa bir deneme, sonra EPUB ve TXT açma, içindekiler, yer imi, "Birlikte aç" | Büyük | En çok işe yarayan adım. Bir siteye bağlı değil ve internetsiz çalışır. |
| **2. Açık kitaplıklar** | Vikikaynak, OPDS ve Project Gutenberg | Orta | Türkçe metinler ile çevrilecek İngilizce klasikler gelir. |
| **3. Okuma rahatlığı** | Sesli okuma, sözlükten kelime bakma, arama, ses tuşuyla sayfa çevirme | Orta-büyük | Talebi güçlü ve her içerik türünde işe yarar. |
| **4. Çizgi roman, manga, PDF** | CBZ ve PDF açma, sağdan sola okuma, uzun şerit, yakınlaştırma; Pepper&Carrot ve xkcd | Büyük | Ayrı bir okuma ekranı ister. |
| **5. Eşitleme ve ekler** | Kendi Drive ya da WebDAV alanınla eşitleme, CBR, elle seçilmiş Internet Archive rafı | Büyük | Eşitlemede birleştirme ve silme kuralları gerekir. |
| **6. Deneysel** | Resimdeki yazıyı okuyup çevirme (OCR); onay verirsen MangaDex | Büyük | Emek ya da hukuki risk yüksek, ölçülen talep düşük. |

Internet Archive kitapları, TBMM, Standard Ebooks ve LibriVox isteğe bağlıdır; ana aşamalardan sonra eklenebilir. Bakanlık, Yazma Eserler ve TBMM kaynakları PDF verdiği için uygulamada okunmaları 4. aşamadaki PDF desteğini bekler.

### Aşama 0'da çözülmesi gerekenler

**Otomatik yedek.** Bozulan veritabanının silinebildiği daha önce emülatörde görülmüş; çözüm senin kararını bekliyor (`docs/plan.md`). Önerim, güncellemeden önce ve düzenli aralıklarla son birkaç yedeği saklamak. Uygulamanın kendi klasöründeki yedek, uygulama silinince gider. Bu yüzden seçtiğin bir klasöre de yazılmalı.

**DeepL anahtarı.** `AndroidManifest.xml` içinde `allowBackup="true"` var ve hiçbir dosya hariç tutulmamış. Telefonda yedekleme açıksa Android uygulama dosyalarının neredeyse tamamını Google Drive'a yedekler ([Android belgesi](https://developer.android.com/identity/data/autobackup)). Anahtar uygulamanın veritabanında duruyor, bu yüzden yedeğe girmesi **olası**; telefonda doğrulanmadı. README'deki "sadece telefonda saklanır" cümlesi bu nedenle kesin değil.

Android'in yedeği tek başına güvence de sayılmaz: veri 25 MB'ı geçerse buluta yedekleme yapılmıyor ([Android belgesi](https://developer.android.com/identity/data/autobackup)). Önerim, Android'e yalnızca uygulamanın anahtarsız yedek dosyasını vermek. Kural hem eski hem yeni Android biçiminde yazılmalı ve telefondan telefona aktarımı da kapsamalı.

**Dürüst kimlik.** `public/lib/http.js` siteye kendini Chrome tarayıcısı olarak tanıtıyor. MangaDex sahte kimliği yasaklıyor ([MangaDex sınırları](https://api.mangadex.org/docs/2-limitations/)), Wikimedia tarayıcı kimliği kopyalamayın diyor ([Wikimedia kuralı](https://foundation.wikimedia.org/wiki/Policy:Wikimedia_Foundation_User-Agent_Policy)). Gutenberg de uygulama adı ve iletişim adresi istiyor ([Gutenberg şartları](https://www.gutenberg.org/policy/terms_of_use.html)).

## Eldeki kanıt eşitleme, sesli okuma ve dosya desteğini öne çıkarıyor

"+N", GitHub'daki istek kaydına verilen beğeni sayısıdır. **Projeler arasında karşılaştırılamaz.** Kayıtların çoğunda yalnızca başlık ve sayı görüldü. GitHub kullanıcıları ortalama okurdan daha tekniktir.

| Özellik | Talep kanıtı | Benzer uygulamalar | Öncelik |
|---|---|---|---|
| Otomatik yedek, yer ve not kaybını önleme (listende vardı) | ReadEra'da "not kaydını düzeltin" yorumu, [134 kişi yararlı bulmuş](https://play.google.com/store/apps/details?id=org.readera&hl=en); [LNReader yedek hatası, +4](https://github.com/lnreader/lnreader/issues/1478) | Mihon, LNReader | **Çok yüksek** |
| EPUB/TXT açma | [LNReader, +11](https://github.com/lnreader/lnreader/issues/38) | Readest, Librera, Moon+ | **Çok yüksek** |
| Sesli okuma (listende O5) | [Readest, +13 ve 70 yorum](https://github.com/readest/readest/issues/258); [okunan kelimeyi vurgulama, Librera +12](https://github.com/foobnix/LibreraReader/issues/692) | LNReader, Readest, Anx | **Yüksek** |
| Kelimeye dokununca sözlük | [Readest, +14](https://github.com/readest/readest/issues/170); [LNReader, +7](https://github.com/lnreader/lnreader/issues/141) | KOReader, Readest, Koodo | **Yüksek** |
| Metin arama (listende B6) | [Notlarda arama, Readest +5](https://github.com/readest/readest/issues/4357) | Readest, Librera, Moon+ | Yüksek; oy düşük ama temel ihtiyaç |
| OPDS kitaplıkları | [KOReader, +11](https://github.com/koreader/koreader/issues/10635) | KOReader, Koodo, Librera | Yüksek; birçok kaynağı tek işle açar |
| PDF açma | [Book's Story'nin en çok oy alan isteği, +16](https://github.com/Acclorite/book-story/issues/117) | Readest, ReadEra, Librera | Orta-yüksek |
| Kaydırarak okurken kesintisiz sonraki bölüm | [LNReader'ın en çok oy alan isteği, +17](https://github.com/lnreader/lnreader/issues/49) | LNReader | Orta; sayfalı modda zaten var, kaydırmalı modda düğmeyle geçiliyor görünüyor |
| Çizgi roman ekranı | [Mihon çift sayfa, +29](https://github.com/mihonapp/mihon/issues/28); [Readest yakınlaştırma, +8](https://github.com/readest/readest/issues/1276) | Mihon, Kavita, Moon+ | Orta-yüksek |
| Kendi bulutunla eşitleme | [Mihon eşitleme, +57](https://github.com/mihonapp/mihon/issues/1432); [Readest WebDAV, +35](https://github.com/readest/readest/issues/356) | Koodo, Anx, Moon+ | Orta-yüksek; talebi güçlü ama zor. Mihon'daki oy genel eşitleme isteğine, bu yönteme değil |
| Kendi yazı tipini ekleme | [Book's Story, +11](https://github.com/Acclorite/book-story/issues/52); [LNReader, +6](https://github.com/lnreader/lnreader/issues/1626) | Bu iki projede istenmiş | Orta; küçük iş |
| Ses tuşuyla sayfa çevirme (listende B9) | [Book's Story, +4](https://github.com/Acclorite/book-story/issues/173) | Moon+ | Orta |
| AniList takibi | [LNReader, +16](https://github.com/lnreader/lnreader/issues/42) | Mihon, Aidoku | Düşük-orta; manga okursan anlamlı |
| Resimdeki yazıyı çevirme | [Readest, +1](https://github.com/readest/readest/issues/173) | Koodo'da OCR, Kototoro | Düşük, deneysel |
| Uygulama kilidi (listende B10) | Oy verisi bulunmadı | Koodo, Moon+ Pro | Düşük |

**Eşitleme neden yeniden gündemde?** Listende B8, bulut hizmeti gerektirdiği için sunucusuz yaklaşımla çelişiyor diye duruyor. Senin kendi Drive ya da WebDAV alanın kullanılırsa uygulamanın sunucusu olmaz. Mihon isteğinde bir katkıcı, sunucusuz ve Google Drive ile çalışan bir sürüm anlatıyor ([Mihon #1432](https://github.com/mihonapp/mihon/issues/1432)).

**Sözlüğün ayırt edici, ama yaygın bir istek değil.** LNReader'da neredeyse aynısını isteyen kayıt yalnızca [+1](https://github.com/lnreader/lnreader/issues/965) almış. İncelenen uygulamaların tanıtımlarında makine çevirisine uygulanan kişisel sözlük geçmiyor. Okurlar daha çok sonucu anlatıyor: isimlerin bölümden bölüme değişmesi, "he/she" karışması.

**En yakın örnekler.** Kitap tarafında [Readest](https://github.com/readest/readest) en yakını: web teknolojisi kullanıyor, tüm kitabı DeepL ile çevirebiliyor ve birçok dosya türünü açıyor. Novel tarafında [Tsundoku](https://github.com/tsundoku-otaku/tsundoku) sana benziyor. İncelediklerimin hiçbiri kitap, çizgi roman, manga ve novel'ı eşit güçte kapsadığını belgelemiyor.

**Sadelik.** KOReader'ı bırakan iki kişi [karmaşık arayüzü](https://news.ycombinator.com/item?id=43544924) ve [ağırlığı](https://news.ycombinator.com/item?id=49097889) neden göstermiş. Bunlar tek tek yorumlar, ölçüm değil. Yine de "genel uygulama" hedefinin asıl riski bence bu: okuma ekranı sade kalmalı.

## Hangi kaynaklar eklenebilir?

Durum etiketleri benim değerlendirmem:

- **Eklenebilir:** teknik yol ve şartlar uygun görünüyor.
- **Koşullu:** yanında yazan sınırla eklenebilir.
- **Karar senin:** riski ya da ödünü sen tartmalısın.
- **Ekleme:** yasak var ya da izin ve uygun bir yol bulunmadı.

### Kitaplar

| Kaynak | Türkçe içerik | Durum | Açıklama |
|---|---|---|---|
| Telefondaki dosyalar | Sende ne varsa | **Eklenebilir** | En sağlam yol |
| [Vikikaynak](https://tr.wikisource.org/w/api.php?action=query&meta=siteinfo&siprop=statistics&format=json) | 20.211 içerik **sayfası** (kitap değil) | **Eklenebilir** | En iyi Türkçe kaynak. [Romanlar kategorisinde yalnızca 2 eser](https://tr.wikisource.org/w/api.php?action=query&list=categorymembers&cmtitle=Kategori:Romanlar&format=json) var; [Aşk-ı Memnu tamamlanmamış](https://tr.wikisource.org/w/api.php?action=query&prop=categories&titles=A%C5%9Fk-%C4%B1_Memnu&cllimit=20&format=json) işaretli |
| [Project Gutenberg](https://www.gutenberg.org/cache/epub/feeds/pg_catalog.csv.gz) | **0** (İngilizce 63.383) | **Eklenebilir** | Çevrilecek klasikler. Eski XML OPDS yayını [2027'de kapanacak](https://www.gutenberg.org/ebooks/offline_catalogs.html); yeni biçim de desteklenmeli |
| [İngilizce Vikikaynak](https://en.wikisource.org/w/api.php?action=query&meta=siteinfo&siprop=statistics&format=json) | Yok; 1.147.113 İngilizce içerik sayfası | **Eklenebilir** | Vikikaynak bitince ek işi az |
| [Vikikitap](https://tr.wikibooks.org/w/api.php?action=query&meta=siteinfo&siprop=statistics&format=json) | 1.100 sayfa | **Eklenebilir** | Ders kitabı ağırlıklı, öncelik düşük |
| [Standard Ebooks](https://standardebooks.org/feeds) | Görülmedi | **Koşullu** | Yalnızca yeni çıkanlar açık (testte 15 kitap). Tam liste için destekçi girişi gerekiyor |
| [unglue.it](https://unglue.it/api/help) | Az; tam sayı ölçülmedi | **Eklenebilir** | OPDS ile gelir |
| [Internet Archive (kitap)](https://archive.org/advancedsearch.php?q=mediatype%3Atexts+AND+language%3A%28tur+OR+Turkish%29&fl%5B%5D=identifier&rows=3&output=json) | 37.535 metin kaydı | **Koşullu** | Kamu malı işaretli olan 2.722 kayıt, doğrulanmış sayı değil **üst tahmin**. Lisans süzgeci ve "hakları doğrulanmadı" uyarısı şart |
| [TBMM Açık Erişim](https://acikerisim.tbmm.gov.tr/server/api/discover/search/objects?query=dc.language.iso:tr&dsoType=item&size=1) | 1.752 kayıt | **Koşullu** | PDF. [1.771 kayıt da Osmanlıca](https://acikerisim.tbmm.gov.tr/server/api/discover/search/objects?query=dc.language.iso:ot&dsoType=item&size=1). Açık bir kullanım izni görülmedi |
| [Kültür Bakanlığı e-Kitap](https://ekitap.ktb.gov.tr/TR-476545/eski-turk-edebiyati.html) | Var, sayı ölçülmedi | **Koşullu** | API bulunmadı: tarayıcıda aç, PDF'yi içe aktar |
| [Yazma Eserler Kurumu](https://ekitap.yek.gov.tr/urun/divan-i-hikmet_881.aspx) | Var, sayı ölçülmedi | **Koşullu** | Aynı yöntem |
| [Milli Kütüphane](https://dijital-kutuphane.mkutup.gov.tr/) | Var, sayı ölçülmedi | **Koşullu** | Yalnızca bağlantı verilsin |
| [LibriVox](https://librivox.org/api/info) (sesli kitap) | [0 bulundu](https://archive.org/advancedsearch.php?q=collection%3Alibrivoxaudio+AND+language%3A%28tur+OR+Turkish%29&fl%5B%5D=identifier&rows=20&output=json) | **Koşullu** | Kaynak uygun; İngilizce dinlemek istersen |
| [Open Library](https://openlibrary.org/search.json?q=language%3Atur&fields=key,title&limit=1) | Katalogda 123.863 eser, 535'i açık metinli | **Koşullu** | Yalnızca kapak ve künye bilgisi için. 535, okunabilir Türkçe baskı sayısı değil: ilk sonuç, İngilizce taramaları olan *Pride and Prejudice* |
| [OAPEN](https://memo.oapen.org/file/oapen/OAPENLibrary.csv) / DOAB | OAPEN'de 14; DOAB ölçülmedi | **Ekleme** (şimdilik) | Akademik ve Türkçesi çok az |
| [Google Books](https://developers.google.com/books/docs/v1/using) | Ölçülmedi | **Ekleme** | Anahtar istiyor; APK içindeki anahtar çıkarılabilir |
| [HathiTrust](https://catalog.hathitrust.org/api/volumes/brief/oclc/424023.json) | Ölçülmedi | **Ekleme** | API metin değil, künye ve bağlantı veriyor |
| [Gutendex](https://gutendex.com/) | 0 | **Ekleme** | Gutenberg'in resmî olmayan API'si; sürekli kullanım için kendi sunucunu kurmanı istiyor |
| [DergiPark](https://dergipark.org.tr/robots.txt) | Dergi makaleleri; sayı ölçülmedi | **Ekleme** | Kitap değil |
| [Feedbooks](https://en.wikipedia.org/wiki/Feedbooks), [ManyBooks](https://manybooks.net/robots.txt) | Ölçülmedi | **Ekleme** | İlki kapanmış, ikincisinde API bulunmadı |

Gutenberg, Standard Ebooks ve LibriVox'taki "kamu malı" ifadesi ABD hukukuna göredir. Bir hukuk bürosu sayfasının arama özetine göre Türkiye'de koruma, yazarın ölümünden sonra 70 yıl sürüyor ([İMER](https://imer.av.tr/avukat-araclari/telif-koruma-suresi-hesaplama)). Bunu yasa metninden doğrulamadım.

### Çizgi roman ve manga

| Kaynak | Türkçe içerik | Durum | Açıklama |
|---|---|---|---|
| Telefondaki CBZ / PDF / CBR | Sende ne varsa | **Eklenebilir** | İlk çizgi roman adımı bu olmalı |
| [Pepper&Carrot](https://www.peppercarrot.com/0_sources/episodes.json) | 39 bölümün 8'i | **Eklenebilir** | [CC BY 4.0](https://www.peppercarrot.com/en/license/index.html) (ad belirterek kullanım). Hazır Türkçe çeviri gösterilmeli; yazar otomatik çeviriyi [teşvik etmiyor](https://www.davidrevoy.com/article1178/license-update-ai-derivation-prohibited-on-all-my-art-lore-stories-and-comics) |
| [xkcd](https://xkcd.com/license.html) | Yok (İngilizce) | **Eklenebilir** | Kaynak belirtilerek ve ticari olmayan kullanımla |
| [Internet Archive (çizgi roman)](https://archive.org/advancedsearch.php?q=mediatype:texts+AND+subject:comics+AND+language:(tur+OR+Turkish)&fl[]=title&rows=10&output=json) | 10 kayıt | **Koşullu** | Yalnızca elle denetlenmiş liste. Modern ticari bir seri [kamu malı süzgecinden bile geçiyor](https://archive.org/advancedsearch.php?q=mediatype:texts+AND+collection:comics+AND+licenseurl:*publicdomain*&fl[]=title&sort[]=downloads+desc&rows=3&output=json) |
| [Digital Comic Museum](https://digitalcomicmuseum.com/about.html), [Comic Book Plus](https://comicbookplus.com/?cid=1507) | İngilizce ağırlıklı; Türkçe ölçülmedi | **Koşullu** | Tarayıcıdan indir, dosyayı içe aktar. Ücretsiz üyelik istiyorlar. Sitelerin bilgi sayfaları doğrudan açılamadı; bilgi arama özetlerinden |
| [Wikimedia Commons](https://commons.wikimedia.org/wiki/Category:Little_Nemo) | Ölçülmedi | **Koşullu** | Küçük koleksiyon; lisans dosya dosya değişiyor |
| [Library of Congress](https://www.loc.gov/apis/json-and-yaml/working-within-limits/) | Ölçülmedi | **Ekleme** (şimdilik) | Deneme isteği engellendi; haklar esere göre değişiyor |
| Komga / Kavita | Kendi arşivin | **Karar senin** | [Komga](https://komga.org/docs/guides/opds/) ve [Kavita](https://wiki.kavitareader.com/guides/features/opds/) için ayrı bir ev sunucusu gerekir; uygulama onsuz da çalışır |
| [MangaDex](https://api.mangadex.org/manga?limit=1&availableTranslatedLanguage[]=tr&contentRating[]=safe&contentRating[]=suggestive&contentRating[]=erotica) | 3.478 manga, [45.605 bölüm](https://api.mangadex.org/chapter?limit=1&translatedLanguage[]=tr) | **Karar senin** | Aşağıda ayrı bölüm var. Manga sayısı yetişkin içerikli eserleri de kapsıyor |
| [NamiComi](https://api.namicomi.com/title/search?limit=1&availableTranslatedLanguages[]=tr) | 4.749 eserden 1'i | **Koşullu** | Şartları bulunamadı; önce yazılı izin iste |
| [WEBTOON](https://www.webtoons.com/en/terms) | Ölçülmedi | **Ekleme** | Şartları izinsiz otomatik erişimi yasaklıyor (metnin yaklaşık %45'i okundu) |
| MANGA Plus, Tapas, GlobalComix, K MANGA | [MANGA Plus'ın listelenen dilleri arasında Türkçe yok](https://wikipedia.com/wiki/Manga_Plus); diğerleri ölçülmedi | **Ekleme** | Açık API bulunmadı, şartları okunamadı. En fazla bağlantı verilebilir |

### Web novel siteleri

İncelenen yedi sitenin hiçbirinde bölüm metni veren resmî bir API bulunmadı.

| Kaynak | Türkçe içerik | Durum | Açıklama |
|---|---|---|---|
| [Re:Library](https://re-library.com/terms-of-service/) (mevcut) | İngilizce; Türkçe ölçülmedi | **Karar senin** | İzinsiz içerik çekmek yasak. İzin gelene kadar genişletme, kilitli bölümlere dokunma |
| [AO3](https://archiveofourown.org/tos_faq) | Ölçülmedi | **Koşullu** | Yalnızca senin açtığın eser. [Arama ve indirme adresleri botlara kapalı](https://archiveofourown.org/robots.txt) |
| [Royal Road](https://www.royalroad.com/tos) | Ölçülmedi | **Ekleme** | Otomatik çekme yasak. En fazla RSS (yeni bölüm duyurusu) ve siteye bağlantı |
| [Wattpad](https://policies.wattpad.com/terms/) | Ölçülmedi | **Ekleme** | Yazarın onayı olmadan çeviri de yasak |
| [Syosetu](https://syosetu.com/site/rule/) | Japonca; Türkçe ölçülmedi | **Ekleme** | Resmî API dışında otomatik erişim yasak; API'de bölüm metni görülmedi |
| [Scribble Hub](https://www.scribblehub.com/terms-of-service/), [Kakuyomu](https://kakuyomu.jp/legal/tos) | Ölçülmedi | **Ekleme** (şimdilik) | Kural belirsiz; bu, izin olduğu anlamına gelmez |

## MangaDex: kapı açık, ama içerik çoğunlukla hayran çevirisi

**Neden cazip?** Okumak için hesap ya da anahtar istemiyor ve [2026'da 2.737 Türkçe bölüm](https://api.mangadex.org/chapter?limit=1&translatedLanguage[]=tr&publishAtSince=2026-01-01T00:00:00) eklenmiş. Uygulama geliştirmeye de izin veriyor: MangaDex ile çeviri grubunu belirtmek zorunlu, reklam ve ücretli hizmet yasak ([MangaDex belgesi](https://api.mangadex.org/docs/)).

**Sorun ne?** API'nin açık olması, içindeki eserlerin izinli olduğu anlamına gelmez. Site izin verse bile sahibi olmadığı hakkı sana veremez. Çeviri izni verme hakkı eser sahibinindir ([Bern Sözleşmesi, madde 8](https://www.law.cornell.edu/treaties/berne/8.html)). Türkçesi bulunan en çok takip edilen eserler arasında *Solo Leveling*, *Berserk* ve *Chainsaw Man* gibi ticari seriler var ([canlı sorgu](https://api.mangadex.org/manga?limit=8&availableTranslatedLanguage[]=tr&order[followedCount]=desc)). Türkçe bölümlerin kaçının izinli olduğu belirlenemedi.

**Kalıcı mı?** Mayıs 2025'te büyük bir kaldırma yaşandı, ama rakamlar çelişiyor: [700'den fazla seri](https://animecorner.me/mangadex-manga-deleted-dmca-takedown-action/), [yaklaşık 7.000 eser](https://animecorner.me/mangadex-responds-no-shut-down-7000-titles-dmca-takedowns/) ve [7.000'den fazla *bildirim*](https://respawn.outlookindia.com/pop-culture/pop-culture-news/worlds-biggest-unofficial-manga-site-mangadex-goes-corporate). Kısacası bölümler bir gün yok olabilir.

**Benzer uygulamaların başına gelenler.** Tachiyomi'nin geliştirilmesi 2024'te Kakao'nun talepleri sonrasında durdu ([TorrentFreak](https://torrentfreak.com/tachiyomi-manga-reader-how-threats-can-motivate-pirates-boost-engagement-240113/)). Kotatsu da 2025'te kapanırken aynı şirketi neden gösterdi ([Kotatsu](https://github.com/KotatsuApp/Kotatsu)). Değerlendirmem: Bu örneklerde baskının nedeni okuyucu olmak değil, lisanssız kaynakları sunmak ya da öne çıkarmaktı. "Kaynağı kullanıcı ekliyor" demek de tam bir koruma değil: Çin'de 2026'da, kaynak dosyalarını kullanıcının eklediği ve gelir elde eden bir okuma uygulaması için iki kişi hapis cezası aldı ([The Paper](https://www.thepaper.cn/newsDetail_forward_32966194)). Kişisel ve ücretsiz bir uygulamanın durumu farklıdır.

**Değerlendirmem:** İlk sürümlerde ekleme. Eklemek istersen varsayılan olarak kapalı olsun, kaynaklar görünsün, toplu indirme bulunmasın ve istek sınırına uyulsun. Kişisel kullanım riski azaltabilir, ama izinsiz içeriği izinli yapmaz.

## Teknik seçimler ve önce telefonda denenecekler

Aşağıdaki kütüphanelerin hiçbiri Android WebView içinde denenmedi. Seçimler, belge ve kaynak kodu okumasına dayanıyor.

| İş | Önerim | Neden ve sınırı |
|---|---|---|
| EPUB, MOBI, FB2 | [foliate-js](https://github.com/johnfactotum/foliate-js) | Serbest lisanslı (MIT); arama, OPDS ve sözlük parçaları da var. Yazarı "kararlı değil" diyor, bu yüzden sürümü sabitle |
| PDF | [pdf.js](https://github.com/mozilla/pdf.js/wiki/Frequently-Asked-Questions) | Yalnızca PDF açılınca yüklensin. Eski cihaz sürümü bile Chrome 125+ istiyor. foliate-js [5.5.207'yi bekliyor](https://github.com/johnfactotum/foliate-js/blob/main/pdf.js), en yeni sürüm uymayabilir |
| CBZ | [zip.js](https://github.com/gildas-lormeau/zip.js) ve kendi resim ekranımız | foliate-js [okuma yönünü ayarlamıyor ve `.JPG` uzantılı sayfaları atlıyor](https://github.com/johnfactotum/foliate-js/blob/main/comic-book.js) |
| CBR | Önce "CBZ'ye çevir" uyarısı, sonra [node-unrar-js](https://github.com/YuJianrong/node-unrar.js) ya da [libarchive.js](https://github.com/nika-begiashvili/libarchivejs) | İlki küçük, ikincisi 7z de açıyor. İkisi de iki yılı aşkın süredir yeni sürüm çıkarmamış |
| Kaynaklar | Uygulamanın içinde, denetlenmiş modüller | İnternetten eklenti kodu indirip çalıştırmak güvenliği zayıflatır |

**İlk EPUB'dan önce CSP şart.** Bir kitap dosyasının içinde kod bulunabilir. foliate-js'in yazarı, kitap kodunu engelleyen bir CSP olmadan bu kütüphaneyi **ya da başka bir e-kitap kütüphanesini** kullanmayın diyor ([README](https://github.com/johnfactotum/foliate-js)). Uygulamada şu an CSP bulamadım. Kötü niyetli bir kitap, uygulamanın verilerine erişebilir.

**Çeviri maliyeti.** `docs/plan.md`'ye göre DeepL hakkın tek seferlik 1.000.000 karakter, yani yaklaşık 50-65 bölüm. Tam kitap çevirmek bunu hızla bitirir. Önerim, kitaplarda varsayılanın Google olması ve yalnızca açılan bölümün çevrilmesi. foliate-js'in [bölüm yüklenirken içeriği değiştirme noktası](https://github.com/johnfactotum/foliate-js) sözlük için uygun görünüyor; bu da denenmedi.

**Resimdeki yazı (OCR).** ML Kit'in *yazı tanıma* parçası, kaldırdığın ML Kit *çevirisinden* ayrı bir araçtır ve yazı sistemi başına [yaklaşık 4 MB](https://developers.google.com/ml-kit/vision/text-recognition/v2/android) ekler. Okunan yazı yine Google ya da DeepL'e gider. Benzer bir uygulama, yoğun ve süslü yazılarda sonucun [zayıf olabildiğini](https://kototoro-app.github.io/Kototoro/automatic-translation) söylüyor.

**Büyük işe başlamadan önce telefonda bakılacaklar:**

1. WebView sürümü kaç? pdf.js'in istediği Chrome 125'i karşılıyor mu?
2. Büyük bir EPUB foliate-js ile akıcı açılıyor, kalınan yer korunuyor mu?
3. Yüzlerce MB'lık CBZ ya da PDF belleği doldurup uygulamayı kapatıyor mu?
4. CSP açıkken kitap, uzaktaki resimler ve CBR açıcısı çalışıyor mu? Kitap içindeki deneme kodu engelleniyor mu?
5. Türkçe heceleme gerçekten çalışıyor mu? Kodda `hyphens: auto` zaten açık. Türk bir okurun hecelemesiz Google Play Kitaplar şikâyetini [207 kişi yararlı bulmuş](https://play.google.com/store/apps/details?id=com.google.android.apps.books&hl=tr&gl=TR).
6. Android'in Türkçe sesine doğrudan erişiliyor mu, yoksa ek parça mı gerekiyor?
7. Uygulama silinip kurulunca yedek dönüyor mu, DeepL anahtarı da geri geliyor mu?

## Senin vermen gereken kararlar

| Karar | Önerim |
|---|---|
| Otomatik yedek yapılsın mı, nereye? | Evet; uygulama içine ve seçtiğin bir klasöre |
| Android'in bulut yedeği ne olsun? | Yalnızca anahtarsız yedek dosyasını içersin |
| Re:Library'ye izin e-postası yazılsın mı? | Evet; kişisel kullanım ve çeviri için yazılı izin iste. Site izni, asıl yazarların haklarını kapsamayabilir |
| Re:Library izin vermezse ya da yanıtlamazsa? | Yeni özellik ekleme. Ret gelirse içerik çekmeyi kaldır |
| Sitelere hangi iletişim adresi bildirilsin? | Kişisel e-posta yerine bir proje sayfası |
| Uygulama yalnızca sende mi kalacak, dağıtılacak mı? | Şimdilik kişisel. Dağıtım; lisans, telif ve Google'ın [geliştirici doğrulaması](https://developer.android.com/developer-verification/guides?hl=en) konularını büyütür |
| Önce kitap mı, çizgi roman mı? | Kitap. En çok manga okuyorsan 4. aşama öne alınabilir |
| MangaDex eklensin mi? | Şimdilik hayır |
| Kendi bulutunla eşitleme ve Komga/Kavita, "sunucusuz" kuralına uyar mı? | İsteğe bağlı oldukları sürece bence uyar |

## Araştırmanın sınırları

- **Hiçbir Reddit konusu okunamadı.** Site erişimi reddetti. Kullanıcı istekleri GitHub, Hacker News, MobileRead ve mağaza yorumlarından geldi; r/noveltranslations gibi topluluklar eksik.
- **Hiçbir şey Android WebView içinde denenmedi.** Kaynaklar bilgisayardan birkaç hafif istekle sınandı; Türkiye'deki bir telefonda sonuç farklı olabilir.
- **Türk hukuku araştırılmadı.** Kişisel kullanım istisnası ile çeviri ve saklama hakları bilinmiyor.
- **Talep sıralaması ölçüm değildir.** Mağaza yorumları çok küçük bir örnek; okurları temsil eden bir anket bulunamadı.
- **Sayılar o güne aittir.** Bazı sitelerin şartları okunamadı. "Bulunmadı" ifadesi, kesin olarak yok demek değildir.

## Sonuç

"Her kaynağa bağlanan uygulama" yerine "her dosyayı açan, birkaç temiz kaynağı olan ve iyi çeviren uygulama" hedefi daha dayanıklı. Site değişse ya da kapansa bile kitapların, notların ve sözlüğün sende kalır. Türkçe içerik açığını da büyük bir Türkçe katalog değil, İngilizce açık kitaplar ile senin çeviri ve sözlük sistemin kapatır.

Başlangıç için önerim, 0. aşamayı onaylaman ve Re:Library'ye izin e-postasını göndermen. Ardından tek bir EPUB'la yapılacak telefon denemesi, sonraki aşamaların gerçekçi olup olmadığını gösterir.
