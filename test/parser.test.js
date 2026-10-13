import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DOMParser } from 'linkedom';
import * as parser from '../public/lib/parser.js';

const { normalizeChapterUrl, novelFromIndexUrl } = parser;
// Tarayıcıdaki DOMParser yerine testlerde linkedom kullanılır
const parse = (html) => new DOMParser().parseFromString(html, 'text/html');
const parseChapter = (html, url) => parser.parseChapter(html, url, parse);

// Re:Library sayfa yapısını taklit eden sentetik örnek (gerçek hikaye metni içermez)
const NAV = `
<div class="prevPageLink PageLink"><a href="https://re-library.com/translations/x/chapter-1/#series-title">⇐ Previous</a></div>
<div class="nextPageLink PageLink"><a href="https://re-library.com/translations/x/chapter-3/#series-title">Next ⇒</a></div>
<div class="PageLink"><a href="https://re-library.com/translations/x/">⌈ Index ⌋</a></div>`;

const LD = `<script type="application/ld+json">${JSON.stringify({ '@graph': [{ '@type': 'BreadcrumbList', itemListElement: [
  { position: '1', item: { '@id': 'https://re-library.com', name: 'Home' } },
  { position: '2', item: { '@id': 'https://re-library.com/translations/x/', name: 'My Test Novel &#8211; Two' } },
] }] })}</script>`;

const HTML = `<html><head><title>Chapter 2 - Test | Re:Library</title>${LD}</head><body>
<h1 class="entry-title">Chapter 2 - Test</h1>
<div class="entry-content">
<p style="text-align:right"><a href="#respond" class="su-button">Leave a comment</a></p>
<hr />${NAV}<hr />
<table><tr><td>Author: Someone</td></tr></table>
<p><span id="more-1"></span></p>
<p>First line.</p>
<p>“Second&nbsp;line,” she said.</p>
<div class='code-block code-block-1'><div class="ad-slot">ad</div></div>
<hr />
<p>After break.</p>
<p style="text-align:center"><img src="https://example.com/a.jpg" alt="a"></p>
<hr />${NAV}
<hr id="ref" /><p>　</p>
</div></body></html>`;

test('hikaye paragraflarını, ayırıcıları ve görselleri ayıklar', () => {
  const ch = parseChapter(HTML, 'https://re-library.com/translations/x/chapter-2/');
  assert.equal(ch.title, 'Chapter 2 - Test');
  assert.deepEqual(ch.blocks, [
    { type: 'p', en: 'First line.' },
    { type: 'p', en: '“Second line,” she said.' },
    { type: 'hr' },
    { type: 'p', en: 'After break.' },
    { type: 'img', src: 'https://example.com/a.jpg' },
  ]);
});

test('önceki/sonraki/içindekiler bağlantılarını normalize eder', () => {
  const ch = parseChapter(HTML, 'https://re-library.com/translations/x/chapter-2/');
  assert.equal(ch.prev, 'https://re-library.com/translations/x/chapter-1/');
  assert.equal(ch.next, 'https://re-library.com/translations/x/chapter-3/');
  assert.equal(ch.index, 'https://re-library.com/translations/x/');
});

test('içerik yoksa hata verir', () => {
  assert.throws(() => parseChapter('<html><body>yok</body></html>', 'https://re-library.com/a/'));
});

test('normalizeChapterUrl: hash ve sorguyu siler, sondaki / ekler', () => {
  assert.equal(
    normalizeChapterUrl('http://re-library.com/translations/x/chapter-2#series-title'),
    'https://re-library.com/translations/x/chapter-2/',
  );
});

test('normalizeChapterUrl: izin verilmeyen siteleri ve geçersiz bağlantıları reddeder', () => {
  assert.throws(() => normalizeChapterUrl('https://evil.example.com/re-library.com/'));
  assert.throws(() => normalizeChapterUrl('http://127.0.0.1:3000/'));
  assert.throws(() => normalizeChapterUrl('file:///etc/passwd'));
  assert.throws(() => normalizeChapterUrl('saçma'));
});

test('novel adını breadcrumb verisinden alır', () => {
  const ch = parseChapter(HTML, 'https://re-library.com/translations/x/chapter-2/');
  assert.deepEqual(ch.novel, { url: 'https://re-library.com/translations/x/', title: 'My Test Novel – Two' });
});

test('breadcrumb yoksa novel adını bağlantıdan üretir', () => {
  const ch = parseChapter(HTML.replace(LD, ''), 'https://re-library.com/translations/x/chapter-2/');
  assert.deepEqual(ch.novel, { url: 'https://re-library.com/translations/x/', title: 'X' });
  assert.deepEqual(novelFromIndexUrl('https://re-library.com/translations/a-wild-last-boss-appeared/'), {
    url: 'https://re-library.com/translations/a-wild-last-boss-appeared/',
    title: 'A Wild Last Boss Appeared',
  });
});

test('gezinme bağlantısı yoksa novel adresten çıkarılır', () => {
  const html = HTML.replace(LD, '').replaceAll(NAV, '');
  const ch = parseChapter(html, 'https://re-library.com/translations/some-novel/arc-1/');
  assert.deepEqual(ch.novel, { url: 'https://re-library.com/translations/some-novel/', title: 'Some Novel' });
});

test('more işareti olmayan sayfalarda üstteki gezinmeden sonra başlar', () => {
  const html = `<html><body><div class="entry-content"><hr />${NAV}<hr />
<p>Story one.</p><div class='code-block'>ad</div><p>Story two.</p><hr />${NAV}<p>Footer.</p></div></body></html>`;
  const ch = parseChapter(html, 'https://re-library.com/translations/x/chapter-2/');
  assert.deepEqual(ch.blocks, [{ type: 'p', en: 'Story one.' }, { type: 'p', en: 'Story two.' }]);
});

const INDEX = `<html><head><title>My Novel | Re:Library</title>
<meta property="og:image" content="https://re-library.com/wp-content/uploads/cover.jpg" /></head><body>
<h1 class="entry-title">My Novel</h1>
<div class="entry-content">
<div class="su-box"><div class="su-box-title">Synopsis:</div><div class="su-box-content"><p>Line one.</p><p>Line two.</p></div></div>
<div class="su-spoiler"><div class="su-spoiler-title">Volume 1</div><div class="su-spoiler-content">
<ul class="rl-subpages"><li><a href="https://re-library.com/translations/my-novel/chapter-1/">Chapter 1</a></li>
<li><a href="/translations/my-novel/chapter-2/#series-title">Chapter 2</a></li></ul></div></div>
</div>
<div class="su-spoiler"><div class="su-spoiler-title">Volume 2</div>
<ul class="rl-subpages"><li><a href="https://re-library.com/translations/my-novel/chapter-3/">Chapter 3</a></li>
<li><a href="https://re-library.com/translations/my-novel/chapter-1/">Chapter 1 again</a></li>
<li><a href="https://evil.example.com/x/">Bad</a></li></ul></div>
</body></html>`;

test('parseNovelIndex grupları, bölümleri, kapağı ve özeti çıkarır', () => {
  const idx = parser.parseNovelIndex(INDEX, 'https://re-library.com/translations/my-novel/', parse);
  assert.equal(idx.title, 'My Novel');
  assert.equal(idx.cover, 'https://re-library.com/wp-content/uploads/cover.jpg');
  assert.equal(idx.summary, 'Line one.\nLine two.');
  assert.equal(idx.chapterCount, 3);
  assert.deepEqual(idx.groups.map((g) => g.title), ['Volume 1', 'Volume 2']);
  assert.deepEqual(idx.groups[0].chapters[1], { url: 'https://re-library.com/translations/my-novel/chapter-2/', title: 'Chapter 2' });
  assert.deepEqual(idx.groups[1].chapters.map((c) => c.title), ['Chapter 3']); // tekrar ve yabancı site atlanır
});

test('parseNovelIndex kapak yoksa ve liste yoksa boş döner', () => {
  const html = INDEX.replace('cover.jpg', 'no-image.png').replace(/<ul class="rl-subpages">[\s\S]*?<\/ul>/g, '');
  const idx = parser.parseNovelIndex(html, 'https://re-library.com/translations/my-novel/', parse);
  assert.equal(idx.cover, null);
  assert.equal(idx.chapterCount, 0);
  assert.deepEqual(idx.groups, []);
});
