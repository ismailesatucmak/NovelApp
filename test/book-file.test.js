import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DOMParser } from 'linkedom';
import { unzipSync, zipSync, strToU8, strFromU8 } from '../public/vendor/fflate.js';
import { createBookFile, readOwnRecord, OWN_FILE } from '../public/lib/book-file.js';
import { parseEpub } from '../public/lib/epub.js';
import { safeFileName, saveUserFile } from '../public/lib/save-file.js';
import { sanitizePrefs } from '../public/lib/prefs.js';

const ID = '0123456789abcdef';
const parse = (text, type) => new DOMParser().parseFromString(text, type === 'text/html' ? type : 'text/xml');
const png = { bytes: new Uint8Array([1, 2, 3]), type: 'image/png' };
const book = {
  title: 'Ali & "Veli" <1>', author: 'Yazar', lang: 'en', summary: 'Özet', cover: new Uint8Array([9, 9]),
  chapters: [
    { title: 'Bir', url: 'x', blocks: [{ type: 'p', en: 'Bir' }, { type: 'p', en: 'a < b & c' }, { type: 'img', src: 'img:k/OEBPS/a.png' }, { type: 'hr' }] },
    { title: 'İki', blocks: [{ type: 'p', en: 'Başlık', heading: true }, { type: 'img', src: 'kayip' }, { type: 'p', en: 'son\u0001' }] },
  ],
  images: new Map([['img:k/OEBPS/a.png', png]]),
};

test('indirilen kitap geri eklenince kimliği, bölümleri ve blok sırası aynıdır', () => {
  const back = parseEpub(createBookFile(ID, book), { parse });
  assert.equal(back.id, ID);
  assert.deepEqual([back.title, back.author, back.lang, back.summary], [book.title, 'Yazar', 'en', 'Özet']);
  assert.deepEqual(back.chapters[0].blocks, [{ type: 'p', en: 'Bir' }, { type: 'p', en: 'a < b & c' }, { type: 'img', src: 'kitap/resim/1.png' }, { type: 'hr' }]);
  assert.deepEqual(back.chapters[1].blocks.map((b) => b.type), ['p', 'hr', 'p']);
  assert.deepEqual([...back.images.get('kitap/resim/1.png').bytes], [1, 2, 3]);
  assert.deepEqual([...back.cover.bytes], [9, 9]);
});

test('indirilen dosya başka okuyucular için de geçerli bir EPUB', () => {
  const files = unzipSync(createBookFile(ID, book));
  assert.equal(Object.keys(files)[0], 'mimetype');
  assert.equal(strFromU8(files.mimetype), 'application/epub+zip');
  assert.ok(!strFromU8(files['kitap/b2.xhtml']).includes('\u0001'));
  delete files[OWN_FILE];
  const plain = parseEpub(zipSync(files), { parse });
  assert.equal(plain.id, undefined);
  assert.equal(plain.title, book.title);
  assert.deepEqual(plain.chapters.map((c) => c.title), ['Bir', 'İki']);
  assert.equal(plain.images.size, 1);
});

test('readOwnRecord bozuk ya da kurcalanmış kaydı reddeder', () => {
  const good = { format: 1, id: ID, title: 'x', chapters: [{ title: 'a', blocks: [{ type: 'p', en: 'm' }] }] };
  assert.ok(readOwnRecord(JSON.stringify(good)));
  const bad = [{ ...good, id: '../x' }, { ...good, format: 2 }, { ...good, chapters: [] },
    { ...good, chapters: [{ title: 'a', blocks: [{ type: 'img', src: 'https://kotu.site/x.png' }] }] }, { ...good, chapters: [{ title: 'a', blocks: [{ type: 'script' }] }] }];
  for (const b of bad) assert.equal(readOwnRecord(JSON.stringify(b)), null);
  assert.equal(readOwnRecord('{'), null);
});

test('safeFileName dosya adında yasak karakterleri atar', () => {
  assert.equal(safeFileName('A/B: "C"?  D.', 'epub').base, 'A B C D');
  assert.equal(safeFileName('../..', 'epub').base, 'Kitap');
  assert.equal(safeFileName('', 'epub').base, 'Kitap');
});

test('saveUserFile parçalar halinde yazar, var olan dosyanın üzerine yazmaz', async () => {
  const files = new Map([['NovelCeviri/Kitaplar/Ad.epub', 'eski']]);
  const decode = (d) => Buffer.from(d, 'base64');
  const Filesystem = {
    stat: async ({ path }) => { if (!files.has(path)) throw new Error('yok'); },
    writeFile: async ({ path, data }) => { files.set(path, decode(data)); },
    appendFile: async ({ path, data }) => { files.set(path, Buffer.concat([files.get(path), decode(data)])); },
  };
  const bytes = Uint8Array.from({ length: 2_000_001 }, (_, i) => i % 251);
  const result = await saveUserFile(bytes, { title: 'Ad', extension: 'epub' }, { cap: { isNativePlatform: () => true, Plugins: { Filesystem } } });
  assert.deepEqual(result, { where: 'documents', name: 'Ad (2).epub' });
  assert.equal(files.get('NovelCeviri/Kitaplar/Ad.epub'), 'eski');
  assert.ok(files.get('NovelCeviri/Kitaplar/Ad (2).epub').equals(Buffer.from(bytes)));
});

test('kendiliğinden indirme açıkça seçilmedikçe kapalıdır', () => {
  assert.equal(sanitizePrefs({}).autoDownload, false);
  assert.equal(sanitizePrefs({ autoDownload: 'evet' }).autoDownload, false);
  assert.equal(sanitizePrefs({ autoDownload: true }).autoDownload, true);
});

test('italik, kalın ve şiir satırları indirilen dosyada korunur (iç kayıt olmadan da)', () => {
  const blocks = [
    { type: 'p', en: 'Bir <iki> üç', marks: [[4, 9, 'i'], [0, 9, 'b']] },
    { type: 'p', en: 'satır', verse: 1 },
    { type: 'p', en: 'son', verse: 2, marks: [[0, 3, 'i']] },
  ];
  const bytes = createBookFile(ID, { ...book, chapters: [{ title: 'Bir', blocks }] });
  assert.deepEqual(parseEpub(bytes, { parse }).chapters[0].blocks, blocks);
  const files = unzipSync(bytes);
  delete files[OWN_FILE];
  const plain = parseEpub(zipSync(files), { parse }).chapters[0].blocks;
  assert.deepEqual(plain.map((b) => [b.en, b.verse]), [['Bir <iki> üç', undefined], ['satır', 1], ['son', 2]]);
  assert.deepEqual(plain[2].marks, [[0, 3, 'i']]);
  // Bozuk biçim metni düşürmez
  const own = { format: 1, id: ID, title: 'x', chapters: [{ title: 'a', blocks: [{ type: 'p', en: 'm', verse: 7, marks: [[0, 99, 'i']] }] }] };
  assert.deepEqual(readOwnRecord(JSON.stringify(own)).chapters[0].blocks, [{ type: 'p', en: 'm' }]);
});
