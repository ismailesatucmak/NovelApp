import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DOMParser } from 'linkedom';
import { readCatalog } from '../public/lib/gutenberg.js';
import { batches, download, search } from '../public/lib/wikisource.js';

const epubLink = (id) => ({ type: 'application/epub+zip', href: `https://www.gutenberg.org/cache/epub/${id}/pg${id}-images-3.epub`, length: 189249 });
const publication = (id, extra = {}, links = [epubLink(id)]) => ({
  metadata: { identifier: `https://www.gutenberg.org/ebooks/${id}`, title: 'Alice\r\nResimli', language: 'en', author: { name: 'Carroll, Lewis' }, ...extra },
  links,
});

test('Gutenberg kataloğu okunur; EPUB dosyası olmayan ya da başka siteyi gösteren kayıt atılır', () => {
  const { items, next } = readCatalog({
    links: [{ rel: 'next', href: '/opds/search?query=a&page=2' }],
    publications: [
      { ...publication(11), images: [
        { type: 'image/jpeg', href: 'https://www.gutenberg.org/k.jpg', width: 66 },
        { type: 'image/jpeg', href: 'https://www.gutenberg.org/b.jpg', width: 200 },
        { type: 'image/jpeg', href: 'https://kotu.site/x.jpg', width: 900 },
      ] },
      publication(12, { author: [{ name: 'Homer' }, { name: 'Pope, Alexander' }], language: ['en', 'el'] }),
      publication(13, {}, [{ type: 'text/html', href: 'https://www.gutenberg.org/x' }]),
      publication(14, {}, [{ type: 'application/epub+zip', href: 'https://gutenberg.org.kotu.site/x.epub' }]),
    ],
  });
  assert.deepEqual(items[0], { key: 'gutenberg:11', title: 'Alice · Resimli', author: 'Lewis Carroll', lang: 'en', size: 189249, href: epubLink(11).href, cover: 'https://www.gutenberg.org/b.jpg' });
  assert.deepEqual(items.map((i) => i.author), ['Lewis Carroll', 'Homer, Alexander Pope']);
  assert.equal(next, 'https://www.gutenberg.org/opds/search?query=a&page=2');
  assert.deepEqual(readCatalog({ metadata: {}, publications: [] }), { items: [], next: null });
  assert.throws(() => readCatalog('<html>'), (e) => e.isUserError);
});

// ---------- Vikikaynak ----------
const parse = (html) => new DOMParser().parseFromString(`<html><body>${html}</body></html>`, 'text/html');
const output = (html) => `<div class="mw-parser-output">${html}</div>`;
const header = '<div class="ws-noexport">Üst kutu <span id="header_author_text">Yazar Adı</span></div>';
const link = (title) => `<li><a href="#" title="${title}">${title}</a></li>`;

function wiki(pages, broken = []) {
  const calls = [];
  const request = async (address) => {
    const q = new URL(address).searchParams;
    calls.push(q);
    if (q.get('generator')) {
      const found = Object.keys(pages).filter((t) => t.startsWith(q.get('gapprefix')));
      return { query: { pages: found.map((title) => ({ title, length: 10 })) } };
    }
    if (q.get('page')) {
      const title = q.get('page');
      return pages[title] === undefined ? { error: { code: 'missingtitle' } } : { parse: { title, text: output(pages[title]) } };
    }
    const text = q.get('text').replace(/\{\{:(.+?)\}\}/g, (_, t) => (broken.includes(t) ? `<a title="${t}">${t}</a>` : pages[t]));
    return { parse: { title: q.get('title'), text: output(text) } };
  };
  return { request, calls };
}

async function load(pages, broken) {
  const { request, calls } = wiki(pages, broken);
  const { book } = await download({ title: 'Eser' }, { parse, request });
  return { book, calls, outline: book.chapters.map((c) => [c.title, c.blocks.map((b) => b.en)]) };
}

test('Vikikaynak eseri içindekiler sırasıyla tek kitap olur; site süsleri ve liste sayfaları alınmaz', async () => {
  const { book, calls, outline } = await load({
    Eser: `${header}<ul>${link('Eser/Önsöz')}${link('Eser/1. bölüm')}${link('Eser/2. bölüm')}</ul><div class="licenseContainer">Telif</div>`,
    'Eser/1. bölüm': `<table class="ombox"><tr><td>Uyarı</td></tr></table>${header}${link('Eser/1. bölüm/Z')}${link('Eser/1. bölüm/A')}`,
    'Eser/1. bölüm/A': '<p>A met\u00adni <sup class="pagenum">12</sup><i>eğik</i></p>',
    'Eser/1. bölüm/Z': '<p>Z metni, bkz. <a title="Eser/2. bölüm">2</a></p>',
    'Eser/2. bölüm': '<p>İkinci</p>',
    'Eser/10. bölüm': '<p>Listede yok</p>',
    'Eser/Önsöz': '<p>Ön</p>',
  });
  assert.deepEqual(outline, [
    ['Önsöz', ['Ön']],
    ['1. bölüm · Z', ['Z metni, bkz. 2']],
    ['A', ['A metni eğik']],
    ['2. bölüm', ['İkinci']],
    ['10. bölüm', ['Listede yok']],
  ]);
  assert.equal(book.author, 'Yazar Adı');
  assert.equal(book.lang, 'tr');
  assert.match(book.summary, /tr\.wikisource\.org\/wiki\/Eser/);
  assert.equal(calls.length, 4); // eser sayfası + alt sayfa listesi + içindekiler sayfası + tek toplu istek
});

test('tek sayfalık eser okunur; toplu yanıtta eksik kalan sayfa ayrıca istenir', async () => {
  assert.deepEqual((await load({ Eser: `${header}<p>Metin</p>` })).outline, [['Eser', ['Metin']]]);
  const { outline, calls } = await load({ Eser: '', 'Eser/1': '<p>bir</p>', 'Eser/2': '<p>iki</p>' }, ['Eser/2']);
  assert.deepEqual(outline, [['1', ['bir']], ['2', ['iki']]]);
  assert.equal(calls.length, 4);
});

test('boş ya da olmayan eser anlaşılır hata verir; vazgeçilince istek kesilir', async () => {
  await assert.rejects(load({ Eser: header }), (e) => e.isUserError && /boş/.test(e.message));
  await assert.rejects(load({}), (e) => e.isUserError && /bulunamadı/.test(e.message));
  const { request, calls } = wiki({ Eser: '', 'Eser/1': '<p>bir</p>' });
  assert.equal(await download({ title: 'Eser' }, { parse, request, isCancelled: () => true }), null);
  assert.equal(calls.length, 2);
});

test('arama alt sayfaları esere toplar', async () => {
  const request = async () => ({ continue: { sroffset: 30 }, query: { search: [{ title: 'Nutuk/2. bölüm' }, { title: 'Nutuk' }, { title: 'Kesik Bıyık' }] } });
  const { items, next } = await search('x', null, { request });
  assert.deepEqual(items.map((i) => i.key), ['vikikaynak:tr:Nutuk', 'vikikaynak:tr:Kesik Bıyık']);
  assert.equal(next, 30);
});

test('toplu istekler sayfa sayısı, metin boyu ve adres uzunluğuyla sınırlanır', () => {
  const pages = (n, length, title = 'Eser/') => Array.from({ length: n }, (_, i) => ({ title: title + i, length }));
  assert.deepEqual(batches(pages(45, 10)).map((b) => b.length), [20, 20, 5]);
  assert.deepEqual(batches(pages(3, 200000)).map((b) => b.length), [1, 1, 1]);
  assert.ok(batches(pages(20, 10, 'ğ'.repeat(200))).length > 1);
  assert.deepEqual(batches([]), []);
});
