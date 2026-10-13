import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chunkTexts } from '../public/lib/translator.js';

test('chunkTexts sırayı korur ve parça sınırını aşmaz', () => {
  const texts = ['a'.repeat(10), 'b'.repeat(10), 'c'.repeat(10)];
  const chunks = chunkTexts(texts, 25);
  assert.deepEqual(chunks, [[texts[0], texts[1]], [texts[2]]]);
  assert.deepEqual(chunks.flat(), texts);
});

test('chunkTexts sınırdan uzun tek paragrafı kendi parçasına koyar', () => {
  const long = 'x'.repeat(50);
  assert.deepEqual(chunkTexts(['a', long, 'b'], 20), [['a'], [long], ['b']]);
});
