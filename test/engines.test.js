import { test } from 'node:test';
import assert from 'node:assert/strict';
import { engineOrder, translateWithFallback, EngineError } from '../public/lib/engines.js';

const ok = (prefix) => ({ isAvailable: () => true, translate: async (texts) => texts.map((t) => `${prefix}:${t}`) });
const fail = (reason, fallback = true) => ({
  isAvailable: () => true,
  translate: async () => {
    throw new EngineError(`${reason} hatası`, { reason, fallback });
  },
});
const off = { isAvailable: () => false, translate: async () => [] };

test('engineOrder tercih edilen motoru öne alır, kalite sırasını korur', () => {
  assert.deepEqual(engineOrder('google'), ['google', 'deepl', 'mlkit']);
  assert.deepEqual(engineOrder('deepl'), ['deepl', 'google', 'mlkit']);
  assert.deepEqual(engineOrder('mlkit'), ['mlkit', 'deepl', 'google']);
  assert.deepEqual(engineOrder('yok'), ['deepl', 'google', 'mlkit']);
});

test('tercih edilen motor çalışıyorsa onu kullanır', async () => {
  const r = await translateWithFallback(['a'], 'tr', { preferred: 'deepl', engines: { deepl: ok('D'), google: ok('G') } });
  assert.equal(r.engine, 'deepl');
  assert.deepEqual(r.texts, ['D:a']);
  assert.deepEqual(r.skipped, []);
});

test('DeepL kotası bitince Google ile devam eder ve nedenini bildirir', async () => {
  const r = await translateWithFallback(['a'], 'tr', { preferred: 'deepl', engines: { deepl: fail('quota'), google: ok('G') } });
  assert.equal(r.engine, 'google');
  assert.equal(r.skipped[0].engine, 'deepl');
  assert.equal(r.skipped[0].reason, 'quota');
});

test('Google istek sınırına takılınca çevrimdışı motora geçer', async () => {
  const r = await translateWithFallback(['a'], 'tr', { preferred: 'google', engines: { google: fail('rate-limit'), mlkit: ok('M') } });
  assert.equal(r.engine, 'mlkit');
});

test('kullanılamayan motor (anahtar yok, model inmemiş) atlanır', async () => {
  const r = await translateWithFallback(['a'], 'tr', { preferred: 'deepl', engines: { deepl: off, google: ok('G'), mlkit: off } });
  assert.equal(r.engine, 'google');
  assert.deepEqual(r.skipped, [{ engine: 'deepl', reason: 'unavailable' }]);
});

test('eksik dönen çeviri hata sayılır ve sıradakine geçilir', async () => {
  const short = { isAvailable: () => true, translate: async () => [] };
  const r = await translateWithFallback(['a', 'b'], 'tr', { preferred: 'deepl', engines: { deepl: short, google: ok('G') } });
  assert.equal(r.engine, 'google');
});

test('yedeğe geçilmemesi gereken hata zinciri durdurur; hiçbiri çalışmazsa son hata fırlar', async () => {
  await assert.rejects(
    () => translateWithFallback(['a'], 'tr', { preferred: 'deepl', engines: { deepl: fail('bad-key', false), google: ok('G') } }),
    /bad-key/,
  );
  await assert.rejects(
    () => translateWithFallback(['a'], 'tr', { preferred: 'google', engines: { google: fail('network'), mlkit: off } }),
    /network/,
  );
});
