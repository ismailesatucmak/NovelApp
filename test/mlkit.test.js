import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMlkit, toMlkitLang, mapPool } from '../public/lib/mlkit.js';
import { translateWithFallback, EngineError } from '../public/lib/engines.js';

const memoryStore = (initial = {}) => {
  let state = initial;
  return { get: async () => state, set: async (s) => { state = s; } };
};

// Sahte ML Kit eklentisi: indirme sözü dışarıdan bitirilebilir (Wi-Fi beklemesini taklit eder)
function fakePlugin(initial = ['en']) {
  const models = new Set(initial);
  const waiting = new Map();
  const calls = [];
  return {
    models,
    calls,
    finish: (code) => {
      models.add(code);
      waiting.get(code)?.();
    },
    getDownloadedModels: async () => ({ languages: [...models] }),
    downloadModel: ({ language }) => new Promise((resolve) => waiting.set(language, resolve)),
    deleteDownloadedModel: async ({ language }) => { models.delete(language); },
    translate: async ({ text, targetLanguage }) => {
      calls.push(text);
      return { text: `[${targetLanguage}] ${text}` };
    },
  };
}

test('Google dil kodları ML Kit koduna eşlenir', () => {
  assert.equal(toMlkitLang('tr'), 'tr');
  assert.equal(toMlkitLang('zh-CN'), 'zh');
  assert.equal(toMlkitLang('iw'), 'he');
  assert.equal(toMlkitLang('pt-PT'), 'pt');
  assert.equal(toMlkitLang('xh'), null);
  assert.equal(toMlkitLang('jw'), null);
});

test('mapPool sırayı korur ve aynı anda en fazla n iş çalıştırır', async () => {
  let running = 0;
  let peak = 0;
  const out = await mapPool([5, 1, 4, 2, 3, 0], 2, async (x) => {
    running++;
    peak = Math.max(peak, running);
    await new Promise((r) => setTimeout(r, x));
    running--;
    return x * 10;
  });
  assert.deepEqual(out, [50, 10, 40, 20, 30, 0]);
  assert.equal(peak, 2);
});

test('model inmeden kullanılmaz; inince paragraf paragraf çevirir', async () => {
  const plugin = fakePlugin(['en']);
  const ml = createMlkit({ plugin, store: memoryStore({ wanted: ['tr'] }) });
  await ml.ensureModels();
  assert.equal(await ml.engine.isAvailable('tr'), false);
  assert.equal(await ml.status('tr'), 'downloading');

  plugin.finish('tr');
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(await ml.status('tr'), 'ready');
  assert.equal(await ml.engine.isAvailable('tr'), true);
  assert.equal(await ml.engine.isAvailable('en'), false); // kaynak dil

  const out = await ml.engine.translate(['Bir.', '', 'Üç.'], 'tr');
  assert.deepEqual(out, ['[tr] Bir.', '', '[tr] Üç.']);
  assert.deepEqual(plugin.calls, ['Bir.', 'Üç.']); // boş paragraf gönderilmez
});

test('Wi-Fi yokken indirme başlamaz, "Wi-Fi bekleniyor" görünür; Wi-Fi gelince başlar', async () => {
  const plugin = fakePlugin(['en']);
  let wifi = false;
  let downloads = 0;
  const real = plugin.downloadModel;
  plugin.downloadModel = (arg) => { downloads++; return real(arg); };
  const ml = createMlkit({ plugin, store: memoryStore({ wanted: ['tr'] }), isWifi: async () => wifi });
  await ml.ensureModels();
  assert.equal(downloads, 0);
  assert.equal(await ml.status('tr'), 'waiting-wifi');
  wifi = true;
  await ml.ensureModels(); // ağ değişince çağrılır
  assert.equal(downloads, 1);
  assert.equal(await ml.status('tr'), 'downloading');
});

test('yedek dil kapalıysa (liste boş) hiçbir model indirilmez', async () => {
  const plugin = fakePlugin([]);
  let downloads = 0;
  plugin.downloadModel = () => { downloads++; return new Promise(() => {}); };
  const ml = createMlkit({ plugin, store: memoryStore({}) });
  await ml.ensureModels();
  assert.equal(downloads, 0);
});

test('dil eklenince İngilizce dahil eksik modeller iner; çıkarılınca silinir', async () => {
  const plugin = fakePlugin([]);
  const store = memoryStore({});
  const ml = createMlkit({ plugin, store });
  await ml.addLanguage('de');
  plugin.finish('en');
  plugin.finish('de');
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(await ml.engine.isAvailable('de'), true);
  await ml.removeLanguage('de');
  assert.deepEqual([...plugin.models], []); // son dil gidince İngilizce de silinir
  assert.deepEqual((await store.get()).wanted, []);
});

test('internet yokken Google başarısız olursa çevrimdışı modelle çevrilir', async () => {
  const plugin = fakePlugin(['en', 'tr']);
  const ml = createMlkit({ plugin, store: memoryStore({ wanted: ['tr'] }) });
  await ml.refresh();
  const google = {
    isAvailable: () => true,
    translate: async () => { throw new EngineError('İnternete bağlanılamadı.', { reason: 'network' }); },
  };
  const r = await translateWithFallback(['Merhaba'], 'tr', { preferred: 'google', engines: { google, mlkit: ml.engine } });
  assert.equal(r.engine, 'mlkit');
  assert.equal(r.skipped[0].reason, 'network');
});

test('eklenti yoksa (bilgisayar) çevrimdışı motor kullanılamaz', async () => {
  const ml = createMlkit({ plugin: null, store: memoryStore({ wanted: ['tr'] }) });
  await ml.ensureModels();
  assert.equal(await ml.engine.isAvailable('tr'), false);
});

test('açılışta model listesi henüz yüklenmemişken de inmiş model kullanılır', async () => {
  const plugin = fakePlugin(['en', 'tr']);
  const ml = createMlkit({ plugin, store: memoryStore({ wanted: ['tr'] }) });
  // refresh/ensureModels çağrılmadan doğrudan çeviri istenir (uygulama bir bölüm adresiyle açıldığında)
  assert.equal(await ml.engine.isAvailable('tr'), true);
  assert.deepEqual(await ml.engine.translate(['Bir.'], 'tr'), ['[tr] Bir.']);
});
