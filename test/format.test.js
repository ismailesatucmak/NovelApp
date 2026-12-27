import { test } from 'node:test';
import assert from 'node:assert/strict';
import { balanceUnderscores, marksFor, readMarks, readUnderscores, splitByMarks } from '../public/lib/format.js';
import { locateHighlight } from '../public/lib/annotations.js';

const block = (en, ...phrases) => ({ type: 'p', en, marks: phrases.map((p) => [en.indexOf(p), en.indexOf(p) + p.length, 'i']) });
const shown = (b, tr) => marksFor(b, tr).map(([s, e]) => tr.slice(s, e));

test('özgün metinde biçim olduğu gibi, tamamı italik paragrafın çevirisi de tamamen italiktir', () => {
  const b = block('It was very odd.', 'very');
  assert.deepEqual(shown(b, b.en), ['very']);
  assert.deepEqual(shown(block('[The end.]', 'The end'), '[Son.]'), ['[Son.]']);
});

test('çeviride aynen kalan ad işaretlenir, tek sözcük vurgusu tahmin edilmez', () => {
  assert.deepEqual(shown(block('He read Hamlet twice.', 'Hamlet'), 'Hamlet’i iki kez okudu.'), ['Hamlet']);
  assert.deepEqual(shown(block('Where can I go?', 'can'), 'Benim can dostum nerede?'), []);
  assert.deepEqual(shown(block('He read Hamlet to Hamlet.', 'Hamlet'), 'Hamlet okudu.'), []);
});

test('italik cümle, cümle sayısı aynıysa çevirideki sırasıyla eşleşir', () => {
  const b = block('He stopped. Who is there? Nobody spoke.', 'Who is there?');
  assert.deepEqual(shown(b, 'Durdu. Kim var orada? Kimse konuşmadı.'), ['Kim var orada?']);
  assert.deepEqual(shown(b, 'Durdu, kim var orada? Kimse konuşmadı.'), []);
  assert.deepEqual(shown(block('He stopped. Who is there? Nobody spoke.', 'Who is'), 'Durdu. Kim var orada? Kimse konuşmadı.'), []);
});

test('_italik_ yazımı okunur; dosya_adi ve tek alt çizgi kalır', () => {
  assert.deepEqual(readUnderscores('a _very big_ dog, _I_.'), { text: 'a very big dog, I.', marks: [[2, 10, 'i'], [16, 17, 'i']] });
  for (const text of ['dosya_adi_son', '____', 'tek _ çizgi', '_açık kaldı']) assert.deepEqual(readUnderscores(text), { text, marks: [] });
  assert.deepEqual(balanceUnderscores(['_bir', 'iki', 'üç_']), ['_bir_', '_iki_', '_üç_']);
  assert.deepEqual(balanceUnderscores(['_bir', 'iki']), ['_bir', 'iki']);
});

test('bozuk biçim bilgisi atılır; metin sınırlardan bölünür', () => {
  assert.deepEqual(readMarks([[0, 2, 'i'], [2, 9, 'i'], [1, 1, 'b'], [0, 1, 'x'], null, ['0', 1, 'i']], 5), [[0, 2, 'i']]);
  assert.deepEqual(readMarks('x', 5), []);
  assert.deepEqual(splitByMarks('abc', [[1, 2, 'i']]).map((r) => [r.text, r.i]), [['a', false], ['b', true], ['c', false]]);
});

test('paragraf sırası kayınca vurgu alıntının geçtiği en yakın paragrafta bulunur', () => {
  const blocks = ['Başka.', 'Şiir', 'satırı', 'Alıntının geçtiği yer burası.'].map((en) => ({ type: 'p', en }));
  assert.deepEqual(locateHighlight(blocks, { bi: 1, start: 0, end: 17, quote: 'Alıntının geçtiği' }), { bi: 3, start: 0, end: 17 });
  assert.equal(locateHighlight(blocks, { bi: 0, start: 0, end: 5, quote: 'satır' }), null);
  assert.equal(locateHighlight(blocks, { bi: 0, start: 0, end: 9, quote: 'hiç geçmeyen bir söz' }), null);
});
