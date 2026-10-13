import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDeepL, toDeeplLang, chunkForDeepl, deeplBase } from '../public/lib/deepl.js';
import { translateWithFallback } from '../public/lib/engines.js';

const LANGS = ['TR', 'DE', 'EN-US', 'PT-BR', 'PT-PT', 'ZH', 'ZH-HANS', 'ZH-HANT', 'HE', 'NB'];

const memoryStore = (initial = {}) => {
  let state = initial;
  return { get: async () => state, set: async (s) => { state = s; } };
};

// Sahte DeepL sunucusu: yanıtı fonksiyon belirler, gelen istekler kaydedilir
function fakeServer(handler) {
  const calls = [];
  const request = async (method, url, opts) => {
    calls.push({ method, url, ...opts });
    return handler(method, url, opts);
  };
  return { request, calls };
}

const okTranslate = (method, url, { body } = {}) => {
  if (url.includes('/v2/languages')) return { status: 200, data: LANGS.map((language) => ({ language })) };
  if (url.includes('/v2/usage')) return { status: 200, data: { character_count: 1000, character_limit: 1000000 } };
  return { status: 200, data: { translations: body.text.map((t) => ({ text: `[${body.target_lang}] ${t}` })) } };
};

test('ücretsiz anahtar (:fx) ücretsiz uç noktaya gider', () => {
  assert.equal(deeplBase('abc:fx'), 'https://api-free.deepl.com');
  assert.equal(deeplBase('abc'), 'https://api.deepl.com');
});

test('Google dil kodları DeepL koduna eşlenir; desteklenmeyen dil null', () => {
  assert.equal(toDeeplLang('tr', LANGS), 'TR');
  assert.equal(toDeeplLang('zh-CN', LANGS), 'ZH-HANS');
  assert.equal(toDeeplLang('zh-TW', LANGS), 'ZH-HANT');
  assert.equal(toDeeplLang('pt', LANGS), 'PT-BR');
  assert.equal(toDeeplLang('en', LANGS), 'EN-US');
  assert.equal(toDeeplLang('iw', LANGS), 'HE');
  assert.equal(toDeeplLang('no', LANGS), 'NB');
  assert.equal(toDeeplLang('de', LANGS), 'DE');
  assert.equal(toDeeplLang('xh', LANGS), null);
  assert.equal(toDeeplLang('tr', []), null);
});

test('paragraflar 50 metin ve boyut sınırına göre sırası korunarak bölünür', () => {
  const texts = Array.from({ length: 120 }, (_, i) => `p${i}`);
  const chunks = chunkForDeepl(texts);
  assert.deepEqual(chunks.map((c) => c.length), [50, 50, 20]);
  assert.deepEqual(chunks.flat(), texts);
  const big = chunkForDeepl(['a'.repeat(60), 'b'.repeat(60)], { maxBytes: 100 });
  assert.equal(big.length, 2);
});

test('anahtar girilince diller ve kota alınır, çeviri listeyle gönderilir', async () => {
  const server = fakeServer(okTranslate);
  const store = memoryStore();
  const deepl = createDeepL({ request: server.request, store });
  const usage = await deepl.setKey('  k:fx ');
  assert.equal(usage.limit, 1000000);
  assert.equal((await store.get()).key, 'k:fx');
  assert.equal(await deepl.engine.isAvailable('tr'), true);
  assert.equal(await deepl.engine.isAvailable('xh'), false);
  assert.equal(await deepl.engine.isAvailable('en'), false); // kaynak dil: kota harcanmaz

  const texts = Array.from({ length: 60 }, (_, i) => `p${i}`);
  const out = await deepl.engine.translate(texts, 'tr');
  assert.equal(out.length, 60);
  assert.equal(out[59], '[TR] p59');
  const posts = server.calls.filter((c) => c.method === 'POST');
  assert.equal(posts.length, 2);
  assert.equal(posts[0].body.source_lang, 'EN');
  assert.match(posts[0].headers.Authorization, /^DeepL-Auth-Key k:fx$/);
  assert.equal(posts[0].headers['Content-Type'], 'application/json');
  // GET isteğinde Content-Type olursa DeepL 400 döndürür
  const gets = server.calls.filter((c) => c.method === 'GET');
  assert.ok(gets.every((c) => !('Content-Type' in c.headers)));
  // Kullanılan karakterler yerelde düşülür
  assert.equal((await store.get()).usage.count, 1000 + texts.join('').length);
});

test('geçersiz anahtar kaydedilmez', async () => {
  const server = fakeServer(() => ({ status: 403, data: '' }));
  const store = memoryStore();
  const deepl = createDeepL({ request: server.request, store });
  await assert.rejects(() => deepl.setKey('yanlis:fx'), (err) => err.reason === 'bad-key');
  assert.equal((await store.get()).key, undefined);
});

test('kota bitince (456) işaretlenir, Google ile devam edilir ve DeepL bir daha denenmez', async () => {
  const server = fakeServer((m, url) => (url.includes('/v2/translate') ? { status: 456, data: '' } : okTranslate(m, url)));
  const store = memoryStore({ key: 'k:fx', langs: LANGS });
  const deepl = createDeepL({ request: server.request, store });
  const google = { isAvailable: () => true, translate: async (t) => t.map((x) => `G:${x}`) };
  const engines = { deepl: deepl.engine, google };

  const first = await translateWithFallback(['a'], 'tr', { preferred: 'deepl', engines });
  assert.equal(first.engine, 'google');
  assert.equal(first.skipped[0].reason, 'quota');
  assert.equal((await store.get()).exhausted, true);

  const posts = () => server.calls.filter((c) => c.method === 'POST').length;
  const before = posts();
  const second = await translateWithFallback(['b'], 'tr', { preferred: 'deepl', engines });
  assert.equal(second.engine, 'google');
  assert.equal(posts(), before);
});

test('bağlantı hatası ve istek sınırı yedeğe geçirir', async () => {
  const store = memoryStore({ key: 'k:fx', langs: LANGS });
  const offline = createDeepL({ request: async () => { throw new TypeError('offline'); }, store });
  await assert.rejects(() => offline.engine.translate(['a'], 'tr'), (e) => e.reason === 'network' && e.fallback);
  const limited = createDeepL({ request: async () => ({ status: 429, data: '' }), store });
  await assert.rejects(() => limited.engine.translate(['a'], 'tr'), (e) => e.reason === 'rate-limit');
});

test('anahtar silinince DeepL kullanılamaz', async () => {
  const store = memoryStore({ key: 'k:fx', langs: LANGS });
  const deepl = createDeepL({ request: fakeServer(okTranslate).request, store });
  await deepl.setKey('');
  assert.equal(await deepl.engine.isAvailable('tr'), false);
});
