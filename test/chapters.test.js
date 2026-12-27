import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeChapterRecord, viewFor, withTranslation, sourceFingerprint, hasTranslation, validLangs, availableEngines, parseKey, langsInclude, pickView,
} from '../public/lib/chapters.js';

// En eski biçim: sadece Türkçe, çeviri blokların içinde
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

test('en eski kayıt Google çevirisi olarak yeni biçime geçer', () => {
  const rec = normalizeChapterRecord(legacy);
  assert.equal(rec.titleTr, undefined);
  assert.ok(rec.blocks.every((b) => b.tr === undefined));
  assert.deepEqual(rec.translations['google:tr'].texts, ['Merhaba.', 'Hoşça kal.']);
  assert.deepEqual(validLangs(rec), ['google:tr']);
});

test('dil bazlı biçim (dünkü sürüm) motor anahtarına çevrilir', () => {
  const rec = normalizeChapterRecord(legacy);
  const langOnly = { ...rec, translations: { tr: rec.translations['google:tr'] } };
  const out = normalizeChapterRecord(langOnly);
  assert.deepEqual(Object.keys(out.translations), ['google:tr']);
  assert.equal(viewFor(out, 'tr').engine, 'google');
});

test('görünüm eski biçimle aynıdır ve motoru belirtir', () => {
  const view = viewFor(normalizeChapterRecord(legacy), 'tr');
  assert.equal(view.titleTr, 'Bölüm 1');
  assert.equal(view.engine, 'google');
  assert.deepEqual(view.blocks.map((b) => b.tr), ['Merhaba.', undefined, 'Hoşça kal.', undefined]);
  assert.equal(view.translations, undefined);
  assert.equal(viewFor(normalizeChapterRecord(legacy), 'de'), null);
});

test('aynı dilde DeepL çevirisi varsa o gösterilir; istenirse Google çevirisi de açılabilir', () => {
  const rec = withTranslation(normalizeChapterRecord(legacy), 'tr', 'Bölüm Bir', ['Selam.', 'Güle güle.'], 'deepl');
  assert.deepEqual(availableEngines(rec, 'tr'), ['deepl', 'google']);
  const best = viewFor(rec, 'tr');
  assert.equal(best.engine, 'deepl');
  assert.deepEqual(best.otherEngines, ['google']);
  assert.equal(viewFor(rec, 'tr', { engine: 'google' }).titleTr, 'Bölüm 1');
  assert.equal(viewFor(rec, 'tr', { engine: 'mlkit' }), null);
});

test('eski kayda Almanca eklemek Türkçeyi silmez', () => {
  const rec = withTranslation(normalizeChapterRecord(legacy), 'de', 'Kapitel 1', ['Hallo.', 'Tschüss.']);
  assert.deepEqual(validLangs(rec).sort(), ['google:de', 'google:tr']);
  assert.equal(viewFor(rec, 'tr').titleTr, 'Bölüm 1');
});

test('kaynak değişirse (yeniden çevir) eski çeviriler geçersiz sayılır', () => {
  const rec = normalizeChapterRecord(legacy);
  const changed = { ...rec, blocks: [...rec.blocks, { type: 'p', en: 'New paragraph.' }] };
  assert.notEqual(sourceFingerprint(changed.blocks), sourceFingerprint(rec.blocks));
  assert.equal(hasTranslation(changed, 'tr', 'google'), false);
  assert.equal(viewFor(changed, 'tr'), null);
});

test('anahtar ayrıştırma ve dil kontrolü (eski "tr" kayıtları dahil)', () => {
  assert.deepEqual(parseKey('deepl:zh-CN'), { engine: 'deepl', lang: 'zh-CN' });
  assert.deepEqual(parseKey('tr'), { engine: 'google', lang: 'tr' });
  assert.equal(langsInclude(['google:de', 'deepl:tr'], 'tr'), true);
  assert.equal(langsInclude(['tr'], 'tr'), true);
  assert.equal(langsInclude(['google:de'], 'tr'), false);
});

test('zaten yeni biçimdeki kayıt olduğu gibi kalır', () => {
  const rec = normalizeChapterRecord(legacy);
  assert.equal(normalizeChapterRecord(rec), rec);
  assert.equal(normalizeChapterRecord(null), null);
});

test('pickView: Google tercihinde kayıtlı DeepL çevirisi gösterilir; zorlanırsa istenen motor', () => {
  const rec = withTranslation(normalizeChapterRecord(legacy), 'tr', 'Bölüm Bir', ['Selam.', 'Güle güle.'], 'deepl');
  assert.equal(pickView(rec, 'tr', 'google').engine, 'deepl');
  assert.equal(pickView(rec, 'tr', 'google', true).engine, 'google');
  assert.equal(pickView(rec, 'tr', 'deepl').engine, 'deepl');
});

test("pickView: DeepL novel'ında okunmamış (önden hazırlanmış) bölüm DeepL ile çevrilir; okunmuş bölüm kotasız açılır", () => {
  const rec = normalizeChapterRecord(legacy);
  assert.equal(pickView(rec, 'tr', 'deepl'), null);
  assert.equal(pickView(rec, 'tr', 'deepl', false, { wasRead: true }).engine, 'google');
  assert.equal(pickView(rec, 'tr', 'deepl', true, { wasRead: true }), null); // "DeepL ile yeniden çevir"
  assert.equal(pickView(rec, 'tr', 'google').engine, 'google');
  assert.equal(pickView(rec, 'de', 'google'), null);
});

test('eski sürümün çevrimdışı (mlkit) çevirisi yok sayılır; bölüm Google ile çevrilir', () => {
  const base = normalizeChapterRecord({ ...legacy, blocks: legacy.blocks.map(({ tr, ...b }) => b), titleTr: undefined });
  const offline = withTranslation(base, 'tr', 'Bölüm 1', ['Selam.', 'Hoşça kal.'], 'mlkit');
  assert.equal(pickView(offline, 'tr', 'google'), null);
  assert.deepEqual(availableEngines(offline, 'tr'), []);
  assert.deepEqual(validLangs(offline), []);
  assert.equal(langsInclude(['mlkit:tr'], 'tr'), false);
  assert.equal(langsInclude(['mlkit:tr', 'google:tr'], 'tr'), true);
  const both = withTranslation(offline, 'tr', 'Bölüm 1', ['Merhaba.', 'Hoşça kal.'], 'google');
  assert.equal(pickView(both, 'tr', 'google').engine, 'google');
});
