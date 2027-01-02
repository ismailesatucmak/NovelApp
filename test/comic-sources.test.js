import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { DOMParser } from 'linkedom';
import { isLocalUrl, isPagedUrl, isSourceUrl, normalizeChapterUrl } from '../public/lib/parser.js';
import { fetchPage, pageUrls, readSeries, readTitles, siteLanguage } from '../public/lib/peppercarrot.js';
import { findSeries, heldPageCount, loadSourcePage, seriesRecord, setOpenChapter } from '../public/lib/comic-sources.js';
import { readResults } from '../public/lib/official-links.js';

const SERIES = 'kaynak:peppercarrot/pepper-carrot/';
const langs = {
  tr: { iso_code: 'tr', iso_version: 1, translators: ['Ümit Kaya'] },
  en: { iso_code: 'en', iso_version: 1, translators: ['David Revoy'] },
  cn: { iso_code: 'zh', iso_version: 1, translators: ['A'] },
  at: { iso_code: 'ast', iso_version: 2 },
};
const episodes = [
  { name: 'ep02_Rainbow-potions', total_pages: 6, translated_languages: ['en'] },
  { name: 'ep01_Potion-of-Flight', total_pages: 4, translated_languages: ['en', 'tr'] },
  { name: '../kotu', total_pages: 3, translated_languages: ['en'] },
  { name: 'ep03_Bos', total_pages: 0, translated_languages: ['en'] },
];
const html = `<figure><figcaption><a href="https://www.peppercarrot.com/tr/webcomic/ep01_Potion-of-Flight.html">1. Bölüm:
  Uçuş İksiri</a><br><span>Published on 2014-05-10.</span></figcaption></figure><figcaption><a href="/x">Başka</a></figcaption>`;
const parse = (text) => new DOMParser().parseFromString(`<html><body>${text}</body></html>`, 'text/html');

// ---------- Adresler ----------
test('kaynak adresi sayfa okuyucuda açılır ama telefondaki dosya sayılmaz', () => {
  for (const url of [SERIES, `${SERIES}12/`]) {
    assert.ok(isSourceUrl(url) && isPagedUrl(url));
    assert.equal(isLocalUrl(url), false);
    assert.equal(normalizeChapterUrl(url), url);
  }
  for (const url of ['kaynak:x/', 'kaynak:peppercarrot/a/b/c/', 'kaynak:../a/', 'https://kaynak.com/a/']) assert.equal(isSourceUrl(url), false);
  assert.ok(isLocalUrl('cizgi:0123456789abcdef/') && isLocalUrl('sayfa:0123456789abcdef/1/') && isLocalUrl('kitap:0123456789abcdef/'));
});

// ---------- Pepper&Carrot ----------
test('dil kodu sitenin koduna çevrilir; site o dilde yoksa İngilizce', () => {
  assert.deepEqual(['tr', 'zh-CN', 'ja', undefined].map((l) => siteLanguage(langs, l)), ['tr', 'cn', 'en', 'en']);
});

test('bölümler sıralanır, çevrilmemiş bölüm İngilizce gelir, bozuk kayıt atılır', () => {
  const s = readSeries({ episodes, langs, titles: readTitles(html, parse) }, 'tr');
  assert.deepEqual(s.chapters.map(({ id, title, date, lang, pages }) => ({ id, title, date, lang, pages })), [
    { id: '1', title: '1. Bölüm: Uçuş İksiri', date: '2014-05-10', lang: 'tr', pages: 5 },
    { id: '2', title: '2. Rainbow potions', date: null, lang: 'en', pages: 7 },
  ]);
  assert.equal(s.lang, 'tr');
  assert.deepEqual(s.translators, ['Ümit Kaya']);
  assert.equal(s.cover, 'https://www.peppercarrot.com/0_sources/ep01_Potion-of-Flight/low-res/Pepper-and-Carrot_by-David-Revoy_E01.jpg');
  const pages = pageUrls(s.chapters[0]);
  assert.equal(pages.length, 5);
  assert.equal(pages[4], 'https://www.peppercarrot.com/0_sources/ep01_Potion-of-Flight/low-res/tr_Pepper-and-Carrot_by-David-Revoy_E01P04.jpg');
});

test('ad sayfası değişse de bölümler listelenir; bölüm yoksa anlaşılır hata verilir', () => {
  assert.equal(readTitles('<p>yeni tasarım</p>', parse).size, 0);
  const s = readSeries({ episodes, langs, titles: new Map() }, 'ja');
  assert.deepEqual([s.lang, s.translators, s.chapters[0].title], ['en', [], '1. Potion of Flight']);
  assert.throws(() => readSeries({ episodes: '<html>', langs, titles: new Map() }, 'tr'), (e) => e.isUserError);
});

// ---------- Arama ve kayıt ----------
test('arama büyük küçük harf ve işaretlere takılmaz; boş arama hepsini verir', () => {
  for (const q of ['', 'pepper', 'PEPPER & carrot', 'Pepper and Carrot', 'revoy']) assert.equal(findSeries(q).length, 1, q);
  for (const q of ['berserk', 'pepper berserk', '???']) assert.equal(findSeries(q).length, 0, q);
});

test('yeni bölüm sadece sonradan eklenince "yeni" sayılır; kapak korunur', () => {
  const read = (list) => readSeries({ episodes: list, langs, titles: new Map() }, 'tr');
  const first = seriesRecord(SERIES, read(episodes.slice(1, 2)), null, { forLang: 'tr', cover: 'data:x' });
  assert.deepEqual([first.knownUrls, first.newUrls], [[`${SERIES}1/`], []]);
  const second = seriesRecord(SERIES, read(episodes), first, { forLang: 'tr' });
  assert.deepEqual([second.newUrls, second.cover], [[`${SERIES}2/`], 'data:x']);
  assert.deepEqual(seriesRecord(SERIES, read(episodes), { ...second, newUrls: [] }, { forLang: 'tr' }).newUrls, []);
});

test('bölüm adları sayfası gelmezse bilinen ad ve tarih korunur; dil değiştiyse korunmaz', () => {
  const read = (titles) => readSeries({ episodes, langs, titles }, 'tr');
  const first = seriesRecord(SERIES, read(readTitles(html, parse)), null, { forLang: 'tr' });
  const titleAfter = (forLang) => seriesRecord(SERIES, read(new Map()), first, { forLang }).groups[0].chapters[0];
  assert.deepEqual([titleAfter('tr').title, titleAfter('tr').date], ['1. Bölüm: Uçuş İksiri', '2014-05-10']);
  assert.deepEqual([titleAfter('en').title, titleAfter('en').date], ['1. Potion of Flight', null]);
});

// ---------- Geçici sayfalar ----------
const GIF = Uint8Array.from([...Buffer.from('GIF89a'), 2, 0, 3, 0, ...new Array(30).fill(0)]);
const page = (n) => `https://www.peppercarrot.com/0_sources/ep01_Potion-of-Flight/low-res/en_Pepper-and-Carrot_by-David-Revoy_E01P0${n}.jpg`;
let requests = [];
let respond;
beforeEach(() => {
  requests = [];
  respond = () => ({ status: 200, data: Buffer.from(GIF).toString('base64') });
  globalThis.Capacitor = { isNativePlatform: () => true, Plugins: { CapacitorHttp: { request: async (o) => { requests.push(o.url); return respond(o.url); } } } };
  setOpenChapter(`${SERIES}1/`);
});
afterEach(() => {
  setOpenChapter(null);
  delete globalThis.Capacitor;
});

test('sayfa bölüm boyunca bir kez istenir, bölüm değişince bellekten silinir', async () => {
  const blob = await loadSourcePage(page(1));
  assert.equal(blob.type, 'image/gif');
  assert.equal(await loadSourcePage(page(1)), blob);
  assert.deepEqual([requests.length, heldPageCount()], [1, 1]);
  setOpenChapter(`${SERIES}1/`);
  assert.equal(heldPageCount(), 1);
  setOpenChapter(`${SERIES}2/`);
  assert.equal(heldPageCount(), 0);
});

test('önceki bölümün geç gelen sayfası yeni bölümün belleğine karışmaz', async () => {
  let release;
  const gate = new Promise((r) => { release = r; });
  const normal = respond;
  respond = async () => { await gate; return normal(); };
  const late = loadSourcePage(page(1));
  setOpenChapter(`${SERIES}2/`);
  const others = [1, 2, 3, 4, 5, 6].map((n) => loadSourcePage(page(n)));
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(requests.length, 7, 'eski bölümün isteği yenisini bekletmez');
  release();
  await Promise.all([late, ...others]);
  assert.equal(heldPageCount(), 6);
});

test('aynı anda en fazla altı sayfa istenir; sırada beklerken uzaklaşılan sayfa hiç istenmez', async () => {
  let release;
  const gate = new Promise((r) => { release = r; });
  const normal = respond;
  respond = async () => { await gate; return normal(); };
  let isWanted = true;
  const jobs = [1, 2, 3, 4, 5, 6].map((n) => loadSourcePage(page(n)));
  const extra = loadSourcePage(page(7), { isWanted: () => isWanted });
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(requests.length, 6);
  isWanted = false;
  release();
  await Promise.all(jobs);
  assert.equal(await extra, undefined);
  assert.equal(requests.length, 6);
  assert.ok(await loadSourcePage(page(7)));
});

test('alınamayan sayfa yeniden istenebilir', async () => {
  const normal = respond;
  respond = () => { throw new Error('ağ yok'); };
  await assert.rejects(loadSourcePage(page(1)));
  respond = normal;
  assert.ok(await loadSourcePage(page(1)));
});

test('.jpg yoksa .gif istenir; başka hatada istenmez, başka siteye gidilmez', async () => {
  const normal = respond;
  respond = (url) => (url.endsWith('.gif') ? normal() : { status: 404, data: '' });
  assert.ok((await fetchPage(page(2))).length);
  assert.deepEqual(requests.map((u) => u.slice(-7)), ['P02.jpg', 'P02.gif']);
  requests = [];
  respond = () => ({ status: 500, data: '' });
  await assert.rejects(fetchPage(page(2)), (e) => e.status === 500);
  await assert.rejects(fetchPage('https://kotu.site/0_sources/ep01_a/low-res/a.jpg'));
  assert.equal(requests.length, 1);
});

// ---------- AniList ----------
test('resmî bağlantılar: sosyal medya ve web dışı adres atılır, okuma dili ve okuma yerleri önce gelir', () => {
  const externalLinks = [
    { url: 'https://x.com/a', site: 'Twitter', type: 'SOCIAL' },
    { url: 'javascript:alert(1)', site: 'Kötü', type: 'STREAMING', language: 'English' },
    { url: 'https://ja.site', site: 'J', type: 'STREAMING', language: 'Japanese' },
    { url: 'https://en.site/i', site: 'Official Site', type: 'INFO', language: 'English' },
    { url: 'https://en.site', site: 'E', type: 'STREAMING', language: 'English' },
    { url: 'https://tr.site', site: 'T', type: 'INFO', language: 'Turkish' },
  ];
  const [a] = readResults({ data: { Page: { media: [{ title: { romaji: 'Beruseruku', english: 'Berserk' }, status: 'RELEASING', startDate: { year: 1989 }, endDate: { year: null }, countryOfOrigin: 'JP', siteUrl: 'https://anilist.co/manga/1', externalLinks }] } } }, 'tr');
  assert.deepEqual(a.links.map((l) => l.site), ['T', 'E', 'Resmî site', 'J']);
  assert.deepEqual([a.title, a.otherTitle, a.kind, a.years, a.state, a.chapters], ['Berserk', 'Beruseruku', 'Manga', '1989', 'sürüyor', null]);
  assert.throws(() => readResults({ errors: [] }, 'tr'), (e) => e.isUserError);
});
