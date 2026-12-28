import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readZipEntry, readZipIndex } from '../public/lib/zip.js';
import { comicFileParts, comicInfoXml } from '../public/lib/comics.js';
import { clampPan, swipeDirection, zoomAround, MAX_ZOOM } from '../public/ui/comic-gestures.js';
import { pagesToKeep, startPage } from '../public/ui/comic.js';
import { saveUserFile } from '../public/lib/save-file.js';
import { bookmarkSnippet } from '../public/lib/annotations.js';

test('indirilen CBZ yeniden okunabilir ve eski kimliğini taşır', async () => {
  const pages = [{ name: 'Bölüm 1/1.jpg', src: 'a' }, { name: 'Bölüm 1/2.jpg', src: 'b' }];
  const data = { a: new Uint8Array(5000).fill(1), b: new Uint8Array(10).fill(2) };
  const parts = [];
  for await (const p of comicFileParts('0123456789abcdef', { title: 'A & B', isRtl: true }, pages, async (src) => data[src])) parts.push(p);
  const file = new File(parts, 'x.cbz');
  const { entries } = await readZipIndex(file);
  assert.deepEqual(entries.map((e) => e.name), ['novel-ceviri.json', 'ComicInfo.xml', 'Bölüm 1/1.jpg', 'Bölüm 1/2.jpg']);
  const read = (i) => readZipEntry(file, entries[i], { maxBytes: 1e6 });
  assert.equal(JSON.parse(new TextDecoder().decode(await read(0))).id, '0123456789abcdef');
  assert.deepEqual(await read(2), data.a);
  assert.match(comicInfoXml({ title: 'A & B', isRtl: true }), /<Title>A &amp; B<\/Title><Manga>YesAndRightToLeft/);
});

test('dosya parça parça yazılır; hata olursa yarım dosya silinir', async () => {
  const calls = [];
  const fs = {
    stat: async () => { throw new Error('yok'); },
    writeFile: async (o) => calls.push(['yaz', o.directory, atob(o.data)]),
    appendFile: async (o) => calls.push(['ekle', o.directory, atob(o.data)]),
    deleteFile: async (o) => calls.push(['sil', o.directory]),
    getUri: async () => ({ uri: 'x' }),
  };
  const cap = { isNativePlatform: () => true, Plugins: { Filesystem: fs, Share: { share: async () => {} } } };
  const bytes = (t) => new TextEncoder().encode(t);
  const options = { title: 'Ad', extension: 'cbz', type: 'x' };
  assert.deepEqual(await saveUserFile(async function* () { yield bytes('bir'); yield bytes('iki'); }, options, { cap }), { where: 'documents', name: 'Ad.cbz' });
  assert.deepEqual(calls, [['yaz', 'DOCUMENTS', 'bir'], ['ekle', 'DOCUMENTS', 'iki']]);
  calls.length = 0;
  await assert.rejects(saveUserFile(async function* () { yield bytes('bir'); throw new Error('sayfa yok'); }, options, { cap }), /sayfa yok/);
  assert.deepEqual(calls.filter((c) => c[0] === 'sil'), [['sil', 'DOCUMENTS'], ['sil', 'CACHE']]);
});

test('yakınlaştırma dokunulan noktayı yerinde tutar; sayfa boşluğa çekilemez', () => {
  const view = zoomAround({ scale: 1, x: 0, y: 0 }, 2, 100, 50);
  assert.deepEqual(view, { scale: 2, x: -100, y: -50 });
  assert.equal(zoomAround(view, 99, 0, 0).scale, MAX_ZOOM);
  assert.equal(zoomAround(view, 0.2, 0, 0).scale, 1);
  assert.deepEqual(clampPan({ scale: 2, x: 999, y: 999 }, { w: 400, h: 300 }, { w: 400, h: 800 }), { scale: 2, x: 200, y: 0 });
});

test('sürükleme ancak yeterince uzun ya da hızlıysa sayfa çevirir', () => {
  assert.equal(swipeDirection(-100, 5, 600, 400), 1);
  assert.equal(swipeDirection(100, 5, 600, 400), -1);
  assert.equal(swipeDirection(-50, 5, 600, 400), 0);
  assert.equal(swipeDirection(-50, 5, 60, 400), 1);
  assert.equal(swipeDirection(-100, 200, 100, 400), 0);
});

test('açık tutulan sayfalar ve başlangıç sayfası', () => {
  assert.deepEqual(pagesToKeep(0, 10), [0, 1, 2]);
  assert.deepEqual(pagesToKeep(9, 10), [9, 8]);
  assert.equal(startPage({ bi: 4, pct: 0.4 }, 10), 4);
  assert.equal(startPage({ bi: 9, pct: 1 }, 10), 0);
  assert.equal(startPage(null, 10), 0);
  assert.equal(startPage({ bi: 4, pct: 0.4 }, 10, { bi: Infinity }), 9);
  assert.equal(startPage({ bi: 40, pct: 0.4 }, 10), 9);
});

test('çizgi romanda yer iminin adı sayfa numarasıdır', () => {
  assert.equal(bookmarkSnippet([{ type: 'img' }, { type: 'img' }], { bi: 1, ratio: 0 }), 'Sayfa 2');
});
