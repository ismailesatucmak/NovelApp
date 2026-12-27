import { test } from 'node:test';
import assert from 'node:assert/strict';
import { listenOpenedFiles, readSharedFile } from '../public/lib/open-with.js';

const capWith = ({ stat = async () => ({ name: 'Kitap.txt' }) } = {}) => {
  const handlers = [];
  return {
    handlers,
    isNativePlatform: () => true,
    convertFileSrc: (u) => u.replace('content:/', 'https://localhost/_capacitor_content_'),
    Plugins: { App: { addListener: (name, fn) => handlers.push([name, fn]) }, Filesystem: { stat } },
  };
};
const respond = (body, ok = true) => async () => ({ ok, blob: async () => new Blob([body]) });

test('readSharedFile içeriği ve dosya adını okur; ad yoksa boş bırakır', async () => {
  const file = await readSharedFile('content://a/1', { cap: capWith(), fetchFn: respond('metin') });
  assert.equal(file.name, 'Kitap.txt');
  assert.equal(await file.text(), 'metin');
  const cap = capWith({ stat: async () => { throw new Error('yok'); } });
  assert.equal((await readSharedFile('content://a/1', { cap, fetchFn: respond('x') })).name, '');
});

test('readSharedFile okunamayan ya da boş dosyada anlaşılır hata verir', async () => {
  for (const fetchFn of [respond('x', false), respond(''), async () => { throw new TypeError('ağ'); }]) {
    await assert.rejects(readSharedFile('content://a/1', { cap: capWith(), fetchFn }), (e) => e.isUserError);
  }
});

test('listenOpenedFiles sadece content adreslerini, sırayla işler', async () => {
  const cap = capWith();
  const log = [];
  let release;
  const gate = new Promise((r) => { release = r; });
  let n = 0;
  listenOpenedFiles(async () => {
    const id = ++n;
    log.push(`başla${id}`);
    if (id === 1) await gate;
    log.push(`bitir${id}`);
    if (id === 1) throw new Error('ilk dosya bozuk');
  }, { cap });
  const [name, fire] = cap.handlers[0];
  assert.equal(name, 'appUrlOpen');
  for (const url of ['https://re-library.com/x', 'file:///data/x', undefined, 'content://a/1', 'content://a/2']) fire({ url });
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(log, ['başla1']);
  release();
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(log, ['başla1', 'bitir1', 'başla2', 'bitir2']);
});
