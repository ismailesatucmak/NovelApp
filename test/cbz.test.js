import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DOMParser } from 'linkedom';
import { zipSync, strToU8 } from '../public/vendor/fflate.js';
import { bufferedFile, readZipEntry, readZipIndex } from '../public/lib/zip.js';
import { comicChapters, comparePaths, isEpubIndex, parseComicInfo, readComic } from '../public/lib/cbz.js';
import { imageInfo } from '../public/lib/image-info.js';
import { importBook, sniffFormat } from '../public/lib/books.js';
import { comicRecords } from '../public/lib/comics.js';
import { isBookUrl, isComicUrl, normalizeChapterUrl } from '../public/lib/parser.js';

const parse = (text) => new DOMParser().parseFromString(text, 'text/xml');
const png = (w, h, fill = 7) => {
  const b = new Uint8Array(200).fill(fill);
  b.set([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(b.buffer).setUint32(16, w);
  new DataView(b.buffer).setUint32(20, h);
  return b;
};
const zipFile = (files, name = 'Deneme_Seri.cbz') => new File([zipSync(files)], name);
const names = (chapters) => chapters.map((c) => [c.title, c.pages.map((p) => p.name)]);

test('ZIP tek tek okunur: sıkıştırılmış, sıkıştırılmamış ve ek alanı olan dosyalar', async () => {
  const text = strToU8('merhaba '.repeat(500));
  const file = zipFile({ 'a.txt': [text, { level: 9 }], 'ç/ö.txt': [text, { level: 0, extra: { 0x9999: new Uint8Array(9) } }] });
  const { entries } = await readZipIndex(file);
  assert.deepEqual(entries.map((e) => [e.name, e.method]), [['a.txt', 8], ['ç/ö.txt', 0]]);
  for (const e of entries) assert.deepEqual(await readZipEntry(file, e, { maxBytes: 1e6 }), text);
  await assert.rejects(readZipEntry(file, entries[0], { maxBytes: 100 }), /çok büyük/);
  await assert.rejects(readZipEntry(file, { ...entries[0], isEncrypted: true }, { maxBytes: 1e6 }), /parolalı/);
  await assert.rejects(readZipIndex(new File([zipSync({ a: text }).slice(0, 60)], 'x.cbz')), /bozuk/);
});

test('başlıktaki ek alanın boyu listedekinden farklı olsa da veri doğru yerden okunur', async () => {
  const data = strToU8('sayfa');
  const zip = zipSync({ a: [data, { level: 0 }] });
  // Yerel başlığa listede olmayan 4 baytlık ek alan sokulur
  const split = 30 + 1;
  const out = new Uint8Array([...zip.slice(0, split), 1, 2, 0, 0, ...zip.slice(split)]);
  out[28] = 4;
  const end = out.length - 22;
  new DataView(out.buffer).setUint32(end + 16, new DataView(out.buffer).getUint32(end + 16, true) + 4, true);
  const file = new File([out], 'x.cbz');
  const { entries } = await readZipIndex(file);
  assert.deepEqual(await readZipEntry(file, entries[0], { maxBytes: 100 }), data);
});

test('sayfalar doğal sırada, klasörler bölüm olur; artık dosyalar atlanır', async () => {
  const files = Object.fromEntries(
    ['Bölüm 10/1.png', 'Bölüm 2/10.PNG', 'Bölüm 2/2.png', '__MACOSX/Bölüm 2/._2.png', 'Bölüm 2/.gizli.png', 'kapak.jpg', 'not.txt', 'Thumbs.db']
      .map((n) => [n, png(1, 1)]),
  );
  const { entries } = await readZipIndex(zipFile(files));
  assert.deepEqual(names(comicChapters(entries)), [[null, ['kapak.jpg']], ['Bölüm 2', ['Bölüm 2/2.png', 'Bölüm 2/10.PNG']], ['Bölüm 10', ['Bölüm 10/1.png']]]);
  assert.ok(comparePaths('a/2.jpg', 'a/10.jpg') < 0);
  assert.throws(() => comicChapters([{ name: 'a.txt', size: 5 }]), /bulunamadı/);
  assert.throws(() => comicChapters([{ name: 'cilt1.cbz', size: 5 }]), /başka arşivler/);
});

test('ComicInfo.xml: ad, yazar ve okuma yönü; yoksa dosyanın adı', async () => {
  const xml = '\uFEFF<?xml version="1.0"?><ComicInfo><Title>İlk Gün</Title><Series>Fener</Series><Number>3</Number><Writer>A. Yazar</Writer><LanguageISO>en</LanguageISO><Manga>YesAndRightToLeft</Manga></ComicInfo>';
  assert.deepEqual(parseComicInfo(xml, parse), { title: 'Fener #3', author: 'A. Yazar', summary: null, lang: 'en', isRtl: true });
  const read = async (files) => {
    const file = zipFile(files);
    return readComic(file, (await readZipIndex(file)).entries, { parse });
  };
  const full = await read({ 'x/1.png': png(1, 1), 'x/ComicInfo.xml': strToU8(xml) });
  assert.deepEqual([full.title, full.isRtl, full.chapters[0].title], ['Fener #3', true, 'Fener #3']);
  const bare = await read({ '1.png': png(1, 1) });
  assert.deepEqual([bare.title, bare.isRtl], ['Deneme Seri', false]);
});

test('resmin türü ve boyu baştaki baytlardan okunur', () => {
  assert.deepEqual(imageInfo(png(800, 1200)), { type: 'image/png', w: 800, h: 1200 });
  const pad = (list) => Uint8Array.from([...list, ...Array(40).fill(0)]);
  const sof = [0xff, 0xc2, 0, 17, 8, 0x04, 0xb0, 0x03, 0x20];
  assert.deepEqual(imageInfo(pad([0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 1, ...sof])), { type: 'image/jpeg', w: 800, h: 1200 });
  const exif = [0xff, 0xe1, 0, 34, ...strToU8('Exif'), 0, 0, 0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 1, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0];
  assert.deepEqual(imageInfo(pad([0xff, 0xd8, ...exif, ...sof])), { type: 'image/jpeg', w: 1200, h: 800 });
  assert.deepEqual(imageInfo(pad([...strToU8('GIF89a'), 0x20, 3, 0xb0, 4])), { type: 'image/gif', w: 800, h: 1200 });
  const riff = (kind, rest) => pad([...strToU8('RIFF'), 0, 0, 0, 0, ...strToU8(`WEBP${kind}`), ...rest]);
  assert.deepEqual(imageInfo(riff('VP8X', [0, 0, 0, 0, 0, 0, 0, 0, 0x1f, 3, 0, 0xaf, 4, 0])), { type: 'image/webp', w: 800, h: 1200 });
  const bits = (800 - 1) | ((1200 - 1) << 14);
  assert.deepEqual(imageInfo(riff('VP8L', [0, 0, 0, 0, 0x2f, bits & 255, (bits >> 8) & 255, (bits >> 16) & 255, (bits >> 24) & 255])), { type: 'image/webp', w: 800, h: 1200 });
  assert.equal(imageInfo(strToU8('<html>resim değil, hata sayfası olabilir</html>')), null);
});

test('açılamayan türler açık bir mesajla geri çevrilir', async () => {
  await assert.rejects(importBook(new File(['Rar!\x1a\x07'], 'a.cbr')), /CBR/);
  await assert.rejects(importBook(new File(['%PDF-1.7'], 'a.pdf')), /bozuk/);
  assert.equal(await sniffFormat(new File(['Bölüm 1'], 'a.txt')), 'text');
  assert.equal(isEpubIndex([{ name: 'META-INF/container.xml' }]), true);
  assert.equal(isEpubIndex([{ name: '1.jpg' }]), false);
});

test('kayıtlar kitaplarla aynı biçimde, ayrı adresle tutulur', () => {
  const page = { type: 'img', src: 'x', w: 1, h: 2 };
  const { chapters, info } = comicRecords('0123456789abcdef', { title: 'Seri', lang: 'en', isRtl: true, chapters: [{ title: 'A', blocks: [page] }, { title: 'B', blocks: [page, page] }] });
  assert.deepEqual(chapters.map((c) => [c.url, c.prev, c.next]), [
    ['cizgi:0123456789abcdef/1/', null, 'cizgi:0123456789abcdef/2/'],
    ['cizgi:0123456789abcdef/2/', 'cizgi:0123456789abcdef/1/', null],
  ]);
  assert.deepEqual(info.groups[0].chapters.map((c) => c.pages), [1, 2]);
  assert.equal(isComicUrl(chapters[0].url) && !isBookUrl(chapters[0].url) && normalizeChapterUrl(chapters[0].url) === chapters[0].url, true);
});

test('dosya büyük parçalarla okunur: arka arkaya istekler yeni okuma yapmaz, içerik aynı kalır', async () => {
  const bytes = Uint8Array.from({ length: 1000 }, (_, i) => i % 251);
  const blob = new Blob([bytes]);
  let reads = 0;
  const file = bufferedFile({ name: 'a.cbz', size: blob.size, slice: (a, b) => { reads += 1; return blob.slice(a, b); } }, 100);
  const get = async (a, b) => new Uint8Array(await file.slice(a, b).arrayBuffer());
  for (const [a, b] of [[0, 30], [30, 90], [95, 100]]) assert.deepEqual(await get(a, b), bytes.slice(a, b));
  assert.equal(reads, 1);
  assert.deepEqual(await get(98, 130), bytes.slice(98, 130)); // parçanın sınırını aşan istek
  assert.deepEqual(await get(10, 20), bytes.slice(10, 20)); // geriye dönüş
  assert.deepEqual(await get(200, 700), bytes.slice(200, 700)); // parçadan büyük istek
  assert.deepEqual(await get(980, 1100), bytes.slice(980)); // dosyanın sonu
  assert.equal(reads, 5);
});
