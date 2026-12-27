import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAutoBackup, autoBackupName, autoBackupDate, backupsToDelete, hasUserData, MIN_GAP_MS } from '../public/lib/autobackup.js';

const FULL = { app: 'novel-ceviri', version: 4, library: [{ url: 'N/' }], glossary: [], highlights: [], vocab: [], positions: [] };
const EMPTY = { ...FULL, library: [] };

function setup({ data = FULL, documents = false, failDocuments = false } = {}) {
  const files = new Map();
  const kv = new Map();
  const env = { data, time: new Date(2026, 11, 27, 18, 0, 0) };
  const key = (o, p) => `${o}:${p}`;
  const fs = {
    async writeFile({ directory, path, data: d }) {
      if (failDocuments && directory === 'DOCUMENTS') throw new Error('izin yok');
      files.set(key(directory, path), d);
    },
    async rename({ directory, from, to }) {
      files.set(key(directory, to), files.get(key(directory, from)));
      files.delete(key(directory, from));
    },
    async readdir({ directory, path }) {
      const prefix = key(directory, `${path}/`);
      const names = [...files.keys()].filter((k) => k.startsWith(prefix)).map((k) => ({ name: k.slice(prefix.length) }));
      if (names.length === 0) throw new Error('klasör yok');
      return { files: names };
    },
    async readFile({ directory, path }) { return { data: files.get(key(directory, path)) }; },
    async deleteFile({ directory, path }) { files.delete(key(directory, path)); },
  };
  const auto = createAutoBackup({
    fs,
    store: { get: async (k, d) => kv.get(k) ?? d, set: async (k, v) => void kv.set(k, v) },
    exportData: async () => env.data,
    useDocuments: () => documents,
    now: () => env.time,
  });
  return { auto, files, env };
}

test('yedek adı tarihe geri çevrilir; yabancı dosya adı tanınmaz', () => {
  const d = new Date(2026, 0, 5, 9, 7, 3);
  assert.equal(autoBackupName(d), 'novel-ceviri-otomatik-2026-01-05-090703.json');
  assert.deepEqual(autoBackupDate(autoBackupName(d)), d);
  assert.equal(autoBackupDate('tatil.json'), null);
});

test('backupsToDelete her günün en yenisini 5 gün saklar, yabancı dosyalara dokunmaz', () => {
  const names = [1, 2, 3, 4, 5, 6].map((d) => autoBackupName(new Date(2026, 0, d, 10)));
  const older = autoBackupName(new Date(2026, 0, 6, 8));
  assert.deepEqual(backupsToDelete([...names, older, 'notlarim.json']).sort(), [names[0], older].sort());
});

test('boş veri yedeklenmez ve eski yedeklerin yerini almaz', async () => {
  const { auto, files, env } = setup();
  await auto.run();
  env.data = EMPTY;
  assert.deepEqual(await auto.run({ force: true }), { saved: false, reason: 'empty' });
  assert.equal(files.size, 1);
  assert.equal(hasUserData(EMPTY), false);
  assert.equal(hasUserData({ ...EMPTY, bookmarks: [{ id: 'a' }] }), true);
});

test('bir saat dolmadan yeniden yedek alınmaz; saat geri alınırsa yine de alınır', async () => {
  const { auto, env } = setup();
  assert.equal((await auto.run()).saved, true);
  env.time = new Date(env.time.getTime() + MIN_GAP_MS - 1);
  assert.equal((await auto.run()).reason, 'recent');
  env.time = new Date(2026, 11, 1);
  assert.equal((await auto.run()).saved, true);
});

test('Belgeler kopyası başarısız olsa da iç yedek alınır', async () => {
  const { auto, files } = setup({ documents: true, failDocuments: true });
  assert.deepEqual(await auto.run(), { saved: true, documents: 'failed' });
  assert.equal([...files.keys()].filter((k) => k.startsWith('DATA:yedek/')).length, 1);
});

test('veritabanı boşalınca en yeni sağlam yedek önerilir, bozuk olan atlanır', async () => {
  const { auto, files, env } = setup();
  await auto.run();
  const good = autoBackupName(env.time);
  files.set(`DATA:yedek/${autoBackupName(new Date(2026, 11, 28))}`, '{yarım');
  assert.equal(await auto.findRestorable(), null); // veri yerindeyken önerilmez
  env.data = EMPTY;
  assert.equal((await auto.findRestorable()).name, good);
  await auto.decline(good);
  assert.equal(await auto.findRestorable(), null); // reddedilen yedek yeniden sorulmaz
});

test('dosya sistemi yoksa (bilgisayar) sessizce atlanır', async () => {
  const auto = createAutoBackup({ fs: null, store: {}, exportData: async () => FULL });
  assert.equal((await auto.run()).reason, 'unsupported');
  assert.equal(await auto.findRestorable(), null);
});
