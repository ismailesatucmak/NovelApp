import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeChapterRecord, viewFor, withTranslation, sourceFingerprint, hasTranslation, validLangs } from '../public/lib/chapters.js';

// Eski biçim: sadece Türkçe, çeviri blokların içinde
const legacy = {
  url: 'https://re-library.com/translations/x/c1/',
  title: 'Chapter 1',
  titleTr: 'Bölüm 1',
  savedAt: '2026-10-12T10:00:00Z',
  blocks: [
    { type: 'p', en: 'Hello.', tr: 'Merhaba.' },
    { type: 'hr' },
    { type: 'p', en: 'Bye.', tr: 'Hoşça kal.' },
    { type: 'img', src: 'https://example.com/a.jpg' },
  ],
};

test('eski kayıt yeni biçime çevrilir; Türkçe çeviri korunur, kaynak bloklardan çeviri silinir', () => {
  const rec = normalizeChapterRecord(legacy);
  assert.equal(rec.titleTr, undefined);
  assert.ok(rec.blocks.every((b) => b.tr === undefined));
  assert.deepEqual(rec.translations.tr.texts, ['Merhaba.', 'Hoşça kal.']);
  assert.equal(rec.translations.tr.title, 'Bölüm 1');
  assert.deepEqual(validLangs(rec), ['tr']);
});

test('görünüm eski biçimle aynıdır (titleTr ve blocks[].tr)', () => {
  const view = viewFor(normalizeChapterRecord(legacy), 'tr');
  assert.equal(view.titleTr, 'Bölüm 1');
  assert.deepEqual(view.blocks.map((b) => b.tr), ['Merhaba.', undefined, 'Hoşça kal.', undefined]);
  assert.equal(view.translations, undefined);
  assert.equal(viewFor(normalizeChapterRecord(legacy), 'de'), null);
});

test('eski kayda Almanca eklemek Türkçeyi silmez', () => {
  const rec = withTranslation(normalizeChapterRecord(legacy), 'de', 'Kapitel 1', ['Hallo.', 'Tschüss.']);
  assert.deepEqual(validLangs(rec).sort(), ['de', 'tr']);
  assert.deepEqual(viewFor(rec, 'de').blocks.filter((b) => b.type === 'p').map((b) => b.tr), ['Hallo.', 'Tschüss.']);
  assert.equal(viewFor(rec, 'tr').titleTr, 'Bölüm 1');
});

test('kaynak değişirse (yeniden çevir) eski çeviriler geçersiz sayılır', () => {
  const rec = normalizeChapterRecord(legacy);
  const changed = { ...rec, blocks: [...rec.blocks, { type: 'p', en: 'New paragraph.' }] };
  assert.notEqual(sourceFingerprint(changed.blocks), sourceFingerprint(rec.blocks));
  assert.equal(hasTranslation(changed, 'tr'), false);
  assert.equal(viewFor(changed, 'tr'), null);
});

test('zaten yeni biçimdeki kayıt olduğu gibi kalır', () => {
  const rec = normalizeChapterRecord(legacy);
  assert.equal(normalizeChapterRecord(rec), rec);
  assert.equal(normalizeChapterRecord(null), null);
});
