import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DOMParser } from 'linkedom';
import { zipSync, strToU8 } from '../public/vendor/fflate.js';
import { parseEpub, buildChapters, resolvePath } from '../public/lib/epub.js';
import { normalizeChapterUrl, isBookUrl, bookUrl } from '../public/lib/parser.js';
import { sourceView } from '../public/lib/chapters.js';
import { sameLanguage } from '../public/lib/i18n.js';
import { translateWithFallback } from '../public/lib/engines.js';

const parse = (text, type) => new DOMParser().parseFromString(text, type === 'text/html' ? type : 'text/xml');
const page = (body) => `<html xmlns="http://www.w3.org/1999/xhtml"><head><title>x</title></head><body>${body}</body></html>`;

function epub(pages, { toc = '', lang = 'en-GB', extra = {} } = {}) {
  const names = Object.keys(pages);
  const opf = `<package xmlns="http://www.idpf.org/2007/opf"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:title>Deneme Kitabı</dc:title><dc:creator>Yazar</dc:creator><dc:language>${lang}</dc:language></metadata>
    <manifest>${names.map((n, i) => `<item id="p${i}" href="text/${n}" media-type="application/xhtml+xml"/>`).join('')}
    <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/></manifest>
    <spine toc="ncx">${names.map((n, i) => `<itemref idref="p${i}"/>`).join('')}</spine></package>`;
  const files = {
    'META-INF/container.xml': '<container><rootfiles><rootfile full-path="OEBPS/book.opf"/></rootfiles></container>',
    'OEBPS/book.opf': opf,
    'OEBPS/toc.ncx': `<ncx><navMap>${toc}</navMap></ncx>`,
    ...Object.fromEntries(names.map((n) => [`OEBPS/text/${n}`, page(pages[n])])),
    ...extra,
  };
  return zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, typeof v === 'string' ? strToU8(v) : v])));
}
const point = (title, src) => `<navPoint><navLabel><text>${title}</text></navLabel><content src="${src}"/></navPoint>`;
const texts = (chapter) => chapter.blocks.filter((b) => b.type === 'p').map((b) => b.en);

test('kitap içindekilere göre bölünür; aynı sayfadaki iki bölüm ayrılır, tekrarlanan başlık atılır', () => {
  const book = parseEpub(epub(
    { 'a.xhtml': '<h2 id="c1">Bir</h2><p>Birinci  metin.</p><h2 id="c2">İki</h2><p>İkinci<br/>metin.</p>' },
    { toc: point('Bir', 'text/a.xhtml#c1') + point('İki', 'text/a.xhtml#c2') },
  ), { parse });
  assert.equal(book.title, 'Deneme Kitabı');
  assert.equal(book.author, 'Yazar');
  assert.equal(book.lang, 'en');
  assert.deepEqual(book.chapters.map((c) => [c.title, texts(c)]), [['Bir', ['Birinci metin.']], ['İki', ['İkinci', 'metin.']]]);
});

test('içindekiler yoksa her sayfa bir bölüm olur ve adını ilk başlıktan alır', () => {
  const book = parseEpub(epub({ 'a.xhtml': '<h1>Giriş</h1><p>A</p>', 'b.xhtml': '<div>B<span> devam</span></div>' }), { parse });
  assert.deepEqual(book.chapters.map((c) => [c.title, texts(c)]), [['Giriş', ['A']], ['Bölüm 2', ['B devam']]]);
});

test('kitaptaki kod ve stil alınmaz, uzaktaki resimler yok sayılır', () => {
  const book = parseEpub(epub({
    'a.xhtml': '<script>alert(1)</script><style>p{}</style><p onclick="x()">Metin</p><img src="https://izleyici.example/p.png"/><img src="javascript:alert(1)"/><iframe src="x">gizli</iframe>',
  }), { parse });
  assert.deepEqual(book.chapters[0].blocks, [{ type: 'p', en: 'Metin' }]);
});

test('kitabın resimleri yoluyla bulunur, dosyada olmayan resim atılır', () => {
  const book = parseEpub(epub(
    { 'a.xhtml': '<p>Metin</p><img src="../img/a%20b.png"/><img src="../img/yok.png"/>' },
    { extra: { 'OEBPS/img/a b.png': new Uint8Array([1, 2, 3]) } },
  ), { parse });
  assert.deepEqual(book.chapters[0].blocks[1], { type: 'img', src: 'OEBPS/img/a b.png' });
  assert.equal(book.chapters[0].blocks.length, 2);
  assert.deepEqual([...book.images.keys()], ['OEBPS/img/a b.png']);
});

test('bozuk, kitap olmayan ve kopya korumalı dosyalar anlaşılır hata verir', () => {
  assert.throws(() => parseEpub(new Uint8Array([1, 2, 3]), { parse }), /bozuk ya da EPUB değil/);
  assert.throws(() => parseEpub(zipSync({ 'a.txt': strToU8('x') }), { parse }), /EPUB kitabı değil/);
  const drm = '<encryption><EncryptedData><EncryptionMethod Algorithm="http://www.w3.org/2001/04/xmlenc#aes256-cbc"/></EncryptedData></encryption>';
  assert.throws(() => parseEpub(epub({ 'a.xhtml': '<p>A</p>' }, { extra: { 'META-INF/encryption.xml': drm } }), { parse }), /DRM/);
});

test('buildChapters uzun bölümü parçalar, sadece başlıktan oluşan kısmı sonraki ada ekler', () => {
  const p = (en) => ({ type: 'p', en });
  const long = buildChapters([p('a'.repeat(60)), p('b'.repeat(60)), p('c')], [{ title: 'Uzun', at: 0 }], { maxChars: 100 });
  assert.deepEqual(long.map((c) => c.title), ['Uzun', 'Uzun (2)']);
  const parts = buildChapters([{ ...p('Kısım I'), heading: true }, p('metin')], [{ title: 'Kısım I', at: 0 }, { title: 'Bölüm 1', at: 1 }]);
  assert.deepEqual(parts.map((c) => c.title), ['Kısım I · Bölüm 1']);
});

test('resolvePath kitabın dışına çıkan adresleri kabul etmez', () => {
  assert.deepEqual(resolvePath('OEBPS/t/a.html', '../i/x.png#y'), { path: 'OEBPS/i/x.png', hash: 'y' });
  assert.equal(resolvePath('a.html', 'https://example.com/x.png'), null);
});

test('kitap adresi olduğu gibi kabul edilir, benzer görünen sahte adres edilmez', () => {
  const url = bookUrl('0123456789abcdef', 3);
  assert.equal(normalizeChapterUrl(url), 'kitap:0123456789abcdef/3/');
  assert.equal(isBookUrl('kitap:0123456789abcdef/../x'), false);
  assert.throws(() => normalizeChapterUrl('kitap:kötü'), /http/);
});

test('kitap seçili dildeyse çevrilmeden gösterilir; dil bölgesi fark etmez', () => {
  assert.equal(sameLanguage('en-US', 'en'), true);
  assert.equal(sameLanguage(null, 'tr'), false);
  const view = sourceView({ title: 'Bölüm', blocks: [{ type: 'p', en: 'Metin' }], translations: {} }, 'tr');
  assert.deepEqual([view.titleTr, view.engine, view.sourceOnly], ['Bölüm', null, true]);
});

test('kaynak dil çeviri motoruna iletilir', async () => {
  let seen;
  const engines = { google: { isAvailable: () => true, translate: async (t, lang, source) => { seen = source; return t; } } };
  await translateWithFallback(['x'], 'tr', { engines, source: 'de' });
  assert.equal(seen, 'de');
});

const blocksOf = async (body) => (await parseEpub(epub({ 'a.xhtml': body }), { parse })).chapters[0].blocks;

test('italik ve kalın yazının yeri saklanır, metin düz kalır', async () => {
  const [a, b, c] = await blocksOf('<p>Bir\n <i> çok </i> <b>iri <em>söz</em></b>.</p><p><span style="font-style: italic">Eğik</span> <i style="font-style:normal">düz</i></p><p>Sade</p>');
  assert.deepEqual(a, { type: 'p', en: 'Bir çok iri söz.', marks: [[4, 7, 'i'], [12, 15, 'i'], [8, 15, 'b']] });
  assert.deepEqual(b, { type: 'p', en: 'Eğik düz', marks: [[0, 4, 'i']] });
  assert.deepEqual(c, { type: 'p', en: 'Sade' });
});

test('şiir satır satır ayrılır, boş satır kıtayı bitirir', async () => {
  const lines = (blocks) => blocks.map((b) => [b.en, b.verse]);
  assert.deepEqual(lines(await blocksOf('<p class="poem">Bir<br/>\niki<br/><br/>üç<br/>dört</p><p>Düz</p>')),
    [['Bir', 1], ['iki', 2], ['üç', 1], ['dört', 2], ['Düz', undefined]]);
  assert.deepEqual(lines(await blocksOf('<div class="stanza"><p>Bir</p><p>iki</p></div><div class="stanza"><div class="line">üç</div></div>')),
    [['Bir', 1], ['iki', 2], ['üç', 2]]);
});

test('başlıktaki satır sonu ve elle bölünmüş düz yazı şiir sayılmaz, süs satırları tek çizgi olur', async () => {
  const long = 'Bu satır, elle bölünmüş düz yazının bir satırıdır ve altmış harften uzundur';
  const blocks = await blocksOf(`<p>Giriş</p><h2>BİR<br/>Ad</h2><p>${long}<br/>${long}</p><p><br/></p><p>* *<br/><br/>* *</p><p>Son</p>`);
  assert.deepEqual(blocks.slice(1), [{ type: 'p', en: 'BİR Ad', heading: true }, { type: 'p', en: `${long} ${long}` }, { type: 'hr' }, { type: 'p', en: 'Son' }]);
});
