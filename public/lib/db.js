// Cihazda kalıcı depolama (IndexedDB).
//   chapters: çevrilmiş bölümler (anahtar: url)
//   kv:       sözlük ve kitaplık gibi küçük listeler

import { whileBusy } from './busy.js';

const DB_NAME = 'novel-ceviri';
const DB_VERSION = 1;

let dbPromise = null;

function openDb() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('chapters')) {
          db.createObjectStore('chapters', { keyPath: 'url' }).createIndex('novelUrl', 'novelUrl');
        }
        if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(new Error(`Yerel veritabanı açılamadı: ${req.error?.message}`));
    });
    // Tarayıcıdan verilerin silinmemesini iste (desteklenmiyorsa sorun değil)
    navigator.storage?.persist?.().catch(() => {});
  }
  return dbPromise;
}

const run = (storeName, mode, fn) =>
  (mode === 'readwrite' ? whileBusy(() => transact(storeName, mode, fn)) : transact(storeName, mode, fn));

async function transact(storeName, mode, fn) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const req = fn(tx.objectStore(storeName));
    tx.oncomplete = () => resolve(req?.result);
    tx.onerror = () => reject(new Error(`Veritabanı hatası: ${tx.error?.message}`));
    tx.onabort = () => reject(new Error(`Veritabanı işlemi iptal edildi: ${tx.error?.message}`));
  });
}

export const getChapter = async (url) => (await run('chapters', 'readonly', (s) => s.get(url))) ?? null;
export const saveChapter = (chapter) =>
  run('chapters', 'readwrite', (s) => s.put({ ...chapter, novelUrl: chapter.novel?.url || null }));
export const countChaptersByNovel = (novelUrl) =>
  run('chapters', 'readonly', (s) => s.index('novelUrl').count(novelUrl));

export const getValue = async (key, fallback) => (await run('kv', 'readonly', (s) => s.get(key))) ?? fallback;
export const setValue = (key, value) => run('kv', 'readwrite', (s) => s.put(value, key));

// Önek ile başlayan tüm anahtar/değer çiftleri (ör. "pos:" ile başlayan okuma konumları)
export async function getEntriesByPrefix(prefix) {
  const range = IDBKeyRange.bound(prefix, `${prefix}\uffff`);
  const [keys, values] = await Promise.all([
    run('kv', 'readonly', (s) => s.getAllKeys(range)),
    run('kv', 'readonly', (s) => s.getAll(range)),
  ]);
  return keys.map((k, i) => [k, values[i]]);
}

export const getAllChapters = () => run('chapters', 'readonly', (s) => s.getAll());

// Tek işlemde toplu yazma (yedekten geri yüklerken)
export async function putMany(storeName, items) {
  if (items.length === 0) return;
  await run(storeName, 'readwrite', (s) => {
    for (const item of items) {
      if (storeName === 'kv') s.put(item[1], item[0]);
      else s.put(item);
    }
  });
}

export const deleteByPrefix = (prefix) =>
  run('kv', 'readwrite', (s) => s.delete(IDBKeyRange.bound(prefix, `${prefix}\uffff`)));

export async function deleteChaptersByNovel(novelUrl) {
  const urls = await getChapterUrlsByNovel(novelUrl);
  await run('chapters', 'readwrite', (s) => {
    for (const url of urls) s.delete(url);
  });
}

export const getChapterUrlsByNovel = (novelUrl) =>
  run('chapters', 'readonly', (s) => s.index('novelUrl').getAllKeys(novelUrl));
