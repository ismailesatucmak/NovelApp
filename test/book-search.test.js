import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findAll, fold, searchChapters, snippet } from '../public/lib/book-search.js';

test('sadeleştirme metnin uzunluğunu değiştirmez; Türkçe harfler, şapka ve büyük harf fark etmez', () => {
  for (const s of ['İstanbul IŞIK ılık', 'kâğıt “ne?”', 'straße 日本 👍']) assert.equal(fold(s).length, s.length);
  const text = 'İSTANBUL’da ışık. Island';
  assert.deepEqual(findAll(text, 'istanbul').map(([a, b]) => text.slice(a, b)), ['İSTANBUL']);
  assert.deepEqual(findAll(text, 'Işık').map(([a, b]) => text.slice(a, b)), ['ışık']);
  assert.deepEqual(findAll(text, 'island').map(([a, b]) => text.slice(a, b)), ['Island']);
  assert.deepEqual(findAll('aaaa', 'aa'), [[0, 2], [2, 4]]);
  assert.deepEqual(findAll('abc', 'a'), []);
});

test('eşleşmenin çevresi kelime ortasından kesilmez', () => {
  const text = `${'baştaki kelimeler '.repeat(10)}hedef ${'sondaki kelimeler '.repeat(10)}`.trim();
  const s = snippet(text, [text.indexOf('hedef'), text.indexOf('hedef') + 5]);
  assert.match(s.before, /^…(baştaki|kelimeler) /);
  assert.match(s.after, /(sondaki|kelimeler)…$/);
  assert.deepEqual(snippet('tek hedef', [4, 9]), { before: 'tek ', match: 'hedef', after: '' });
  const long = 'x'.repeat(300);
  assert.equal(snippet(long, [150, 152]).match, 'xx');
});

test('bölümler sırayla aranır; telefonda olmayan atlanır, iptal ve sınır çalışır', async () => {
  const chapters = { 1: ['bir hedef', 'hedef iki hedef'], 3: ['yok'], 4: Array(300).fill('hedef') };
  const getView = async (url) => (chapters[url] ? { url, blocks: [{ type: 'hr' }, ...chapters[url].map((en) => ({ type: 'p', en }))] } : null);
  const seen = [];
  const opts = { getView, textOf: (b) => b.en, onHits: (c, hits) => seen.push([c.url, hits.length, hits[0].bi]) };
  assert.deepEqual(await searchChapters(['1', '2', '3'], 'hedef', opts), { hits: 3, searched: 2, isFull: false });
  assert.deepEqual(seen, [['1', 3, 1]]);
  assert.equal((await searchChapters(['1', '4'], 'hedef', opts)).isFull, true);
  assert.equal(seen.at(-1)[1], 197);
  assert.equal(await searchChapters(['1'], 'hedef', { ...opts, isCancelled: () => true }), null);
});
