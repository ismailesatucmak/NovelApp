import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildQueue, findChunk, splitSentences } from '../public/lib/speech.js';
import { nextRate, sanitizePrefs } from '../public/lib/prefs.js';

const texts = (s, lang = 'tr') => splitSentences(s, lang).map((c) => c.text);

test('metin cümlelere bölünür ve konumlar metinle birebir tutar', () => {
  const text = 'Kapı açıldı.  “Kim o?” dedi. Ses yoktu…';
  const chunks = splitSentences(text, 'tr');
  assert.deepEqual(chunks.map((c) => c.text), ['Kapı açıldı.', '“Kim o?” dedi.', 'Ses yoktu…']);
  for (const c of chunks) assert.equal(text.slice(c.start, c.end), c.text);
});

test('kısaltmadan sonra cümle bölünmez', () => {
  assert.deepEqual(texts('Mr. Smith came in. He sat.', 'en'), ['Mr. Smith came in.', 'He sat.']);
  assert.deepEqual(texts('Dr. Ali geldi.'), ['Dr. Ali geldi.']);
});

test('harf içermeyen parçalar okunmaz', () => {
  assert.deepEqual(texts('* * *'), []);
  assert.deepEqual(texts(''), []);
});

test('çok uzun cümle bölünür, hiçbir kelime kaybolmaz', () => {
  const long = `${'kelime '.repeat(300)}son.`;
  const chunks = splitSentences(long, 'tr');
  assert.ok(chunks.length > 2 && chunks.every((c) => c.text.length <= 600));
  assert.equal(chunks.map((c) => c.text).join(' '), long);
  assert.equal(splitSentences('あ'.repeat(1300), 'ja').map((c) => c.text).join('').length, 1300);
});

test('Intl.Segmenter olmayan telefonda da bölünür', () => {
  const original = Intl.Segmenter;
  Intl.Segmenter = undefined;
  try {
    assert.deepEqual(texts('Bir. İki! Üç'), ['Bir.', 'İki!', 'Üç']);
  } finally {
    Intl.Segmenter = original;
  }
});

test('seçilen yerin cümlesi bulunur', () => {
  const queue = buildQueue([{ bi: -1, text: 'Başlık' }, { bi: 0, text: 'Bir. İki.' }, { bi: 3, text: 'Üç.' }], 'tr');
  assert.equal(queue.length, 4);
  assert.equal(findChunk(queue, 0, 5), 2);
  assert.equal(findChunk(queue, 0, 4), 1 + 1);
  assert.equal(findChunk(queue, 1), 3);
  assert.equal(findChunk(queue, 9), -1);
});

test('okuma hızı sınırlar içinde kalır ve düğme başa döner', () => {
  assert.equal(sanitizePrefs({ ttsRate: 9 }).ttsRate, 2.5);
  assert.equal(sanitizePrefs({}).ttsRate, 1);
  assert.equal(nextRate(1), 1.25);
  assert.equal(nextRate(2), 0.75);
  assert.equal(nextRate(1.1), 1.25);
});
