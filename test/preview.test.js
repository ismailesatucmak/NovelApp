import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DOMParser } from 'linkedom';
import { pickPreview } from '../public/lib/preview.js';
import { readPreview } from '../public/lib/gutenberg.js';
import { preview } from '../public/lib/wikisource.js';

const p = (en) => ({ type: 'p', en });
const prose = (n = 8) => Array.from({ length: n }, (_, i) => p(`${i}. ${'Uzun bir paragraf cümlesi '.repeat(5)}.`));

test('içindekiler ve resim satırları atlanır, ilk üç gerçek bölüm gösterilir', () => {
  const list = { title: 'İçindekiler', blocks: Array.from({ length: 300 }, (_, i) => p(`CHAPTER ${i}`)) };
  const chapters = ['A', 'B', 'C', 'D'].map((title) => ({ title, blocks: [p('[Illustration: kapak]'), ...prose()] }));
  const out = pickPreview([list, ...chapters]);
  assert.deepEqual(out.map((c) => c.title), ['A', 'B', 'C']);
  assert.equal(out[0].blocks.length, 8);
});

test('parçalanmış bölüm birleşir, çok uzunu ve yarım kalanı işaretlenir', () => {
  const [joined, short] = pickPreview([{ title: 'Önsöz', blocks: prose() }, { title: 'Önsöz (2)', blocks: prose() }, { title: 'Son', blocks: prose() }], { isPartial: true });
  assert.equal(joined.blocks.length, 16);
  assert.equal(joined.isCut, false);
  assert.equal(short.isCut, true);
  const [long] = pickPreview([{ title: 'Uzun', blocks: prose(500) }]);
  assert.ok(long.isCut && long.blocks.length < 300);
});

test('çok kısa eser olduğu gibi gösterilir', () => {
  assert.deepEqual(pickPreview([{ title: 'Şiir', blocks: [p('Tek satır')] }]).map((c) => c.title), ['Şiir']);
  assert.deepEqual(pickPreview([]), []);
});

test('Gutenberg metninin başı: sınır harfin ortasına düşse de bozulmaz, künye alınmaz', () => {
  const chapter = (n) => `CHAPTER ${n}\n\n${Array.from({ length: 6 }, () => 'It was a café “day” and the wind was blowing over the old town while they walked to the house.').join('\n\n')}\n\n\n`;
  const text = `The Project Gutenberg eBook of X\n\nLegal words.\n\n*** START OF THE PROJECT GUTENBERG EBOOK X ***\n\n\n${[1, 2, 3, 4, 5].map(chapter).join('')}`;
  const bytes = new TextEncoder().encode(text);
  const limit = bytes.lastIndexOf(0xc3) + 1; // é'nin iki baytının arası
  const { chapters } = readPreview(bytes.subarray(0, limit), 'X', { limit });
  assert.deepEqual(chapters.map((c) => c.title), ['CHAPTER 1', 'CHAPTER 2', 'CHAPTER 3']);
  const shown = JSON.stringify(chapters);
  assert.match(shown, /café “day”/);
  assert.doesNotMatch(shown, /Legal|Ã/);
});

test('Vikikaynak: sadece ilk bölümlerin sayfaları istenir', async () => {
  const output = (html) => `<div class="mw-parser-output">${html}</div>`;
  const link = (t) => `<a title="${t}">${t}</a>`;
  const pages = { Eser: `<span id="ws-author">Yazar</span>${link('Eser/1. kısım')}`, 'Eser/1. kısım': `${link('Eser/1. kısım/B')}${link('Eser/1. kısım/A')}` };
  for (const t of ['1. kısım/A', '1. kısım/B', '2. kısım', '3. kısım', '4. kısım']) pages[`Eser/${t}`] = `<p>${`${t} metni uzunca `.repeat(60)}</p>`;
  const asked = [];
  const request = async (url) => {
    const q = new URL(url).searchParams;
    asked.push(q.get('page') || 'liste');
    if (q.get('generator')) return { query: { pages: Object.keys(pages).filter((t) => t !== 'Eser').map((title) => ({ title, length: 9 })) } };
    return { parse: { title: q.get('page'), text: output(pages[q.get('page')]) } };
  };
  const parse = (html) => new DOMParser().parseFromString(`<html><body>${html}</body></html>`, 'text/html');
  const { author, chapters } = await preview({ title: 'Eser' }, { request, parse });
  assert.equal(author, 'Yazar');
  assert.deepEqual(chapters.map((c) => c.title), ['B', 'A', '2. kısım']);
  assert.deepEqual(asked, ['Eser', 'liste', 'Eser/1. kısım', 'Eser/1. kısım/B', 'Eser/1. kısım/A', 'Eser/2. kısım']);
  assert.equal(await preview({ title: 'Eser' }, { request, parse, isCancelled: () => true }), null);
});
