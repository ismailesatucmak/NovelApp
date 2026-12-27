import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeGlossary, mergeLibrary, mergePositions, validateBackup, backupFileName } from '../public/lib/backup.js';

const g = (id, from, to, updatedAt) => ({ id, from, to, matchSuffix: false, updatedAt });

test('mergeGlossary yeni girdileri ekler, çakışmada daha yeniyi seçer', () => {
  const current = [g('a', 'Son Patron', 'Last Boss', '2026-01-02'), g('b', 'kılıç', 'bıçak', '2026-01-05')];
  const incoming = [g('x', 'son patron', 'Final Boss', '2026-01-03'), g('y', 'kılıç', 'kılıç2', '2026-01-01'), g('z', 'ejder', 'ejderha', '2026-01-01')];
  const merged = mergeGlossary(current, incoming);
  const byFrom = Object.fromEntries(merged.map((e) => [e.from.toLocaleLowerCase('tr'), e])); // hepsi genel
  assert.equal(merged.length, 3);
  assert.equal(byFrom['son patron'].to, 'Final Boss');
  assert.equal(byFrom['son patron'].id, 'a'); // mevcut kimlik korunur
  assert.equal(byFrom['kılıç'].to, 'bıçak'); // mevcut daha yeni
  assert.equal(byFrom['ejder'].to, 'ejderha');
});

test('mergeGlossary bozuk girdileri atlar', () => {
  assert.deepEqual(mergeGlossary([], [null, { from: '', to: 'x' }, { from: 'a' }]), []);
});

test('mergeLibrary en son okunanı tutar ve sıralar', () => {
  const n = (url, readAt, last = `${url}c1/`) => ({ url, title: url, lastChapterUrl: last, readAt });
  const merged = mergeLibrary([n('A/', '2026-01-05'), n('B/', '2026-01-01')], [n('B/', '2026-01-09', 'B/c9/'), n('A/', '2026-01-02'), n('C/', '2026-01-03')]);
  assert.deepEqual(merged.map((x) => x.url), ['B/', 'A/', 'C/']);
  assert.equal(merged[0].lastChapterUrl, 'B/c9/');
  assert.equal(merged[1].readAt, '2026-01-05');
});

test('mergePositions daha yeni konumu tutar ve geçersizleri atlar', () => {
  const merged = new Map(
    mergePositions(
      [['pos:a', { bi: 3, ratio: 0, pct: 0.2, at: '2026-01-02' }]],
      [['pos:a', { bi: 9, ratio: 0, pct: 0.8, at: '2026-01-03' }], ['glossary', { bi: 1 }], ['pos:b', { pct: 1 }]],
    ),
  );
  assert.equal(merged.get('pos:a').bi, 9);
  assert.equal(merged.has('glossary'), false);
  assert.equal(merged.has('pos:b'), false);
});

test('validateBackup başka dosyaları ve yeni sürümleri reddeder', () => {
  assert.throws(() => validateBackup({ app: 'baska' }), /yedeği değil/);
  assert.throws(() => validateBackup({ app: 'novel-ceviri', version: 99 }), /daha yeni/);
  const ok = validateBackup({ app: 'novel-ceviri', version: 1, glossary: 'x', chapters: [{ url: 'u', blocks: [] }, { url: 1 }] });
  assert.deepEqual(ok.glossary, []);
  assert.equal(ok.chapters.length, 1);
});

test('backupFileName tarihli dosya adı üretir', () => {
  assert.equal(backupFileName(new Date(2026, 9, 12)), 'novel-ceviri-yedek-2026-10-12.json');
});

test('mergeGlossary novel kapsamlarını ayrı tutar', () => {
  const current = [{ ...g('a', 'patron', 'boss', '2026-01-01') }];
  const incoming = [{ ...g('b', 'patron', 'şef', '2026-01-05'), novelUrl: 'N/' }];
  const merged = mergeGlossary(current, incoming);
  assert.equal(merged.length, 2);
  assert.deepEqual(merged.map((e) => e.novelUrl || null).sort(), ['N/', null].sort());
});

test('validateBackup sürüm 1 yedeklerini hâlâ kabul eder', () => {
  assert.doesNotThrow(() => validateBackup({ app: 'novel-ceviri', version: 1 }));
});

test('mergeLibrary henüz okunmamış (lastChapterUrl: null) ve raflı novelları korur', () => {
  const plan = { url: 'P/', title: 'Plan', lastChapterUrl: null, shelf: 'plan', readAt: '2026-01-04' };
  const merged = mergeLibrary([], [plan, { url: 'Q/', lastChapterUrl: 5 }]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].shelf, 'plan');
  assert.equal(merged[0].lastChapterUrl, null);
});

test('mergeGlossary farklı dillerdeki aynı ifadeyi ayrı tutar (sürüm 4)', () => {
  const merged = mergeGlossary([{ id: 'a', from: 'Boss', to: 'Patron', updatedAt: '1' }], [{ id: 'b', from: 'Boss', to: 'Chef', lang: 'de', updatedAt: '2' }]);
  assert.equal(merged.length, 2);
  assert.doesNotThrow(() => validateBackup({ app: 'novel-ceviri', version: 4 }));
});

test('validateBackup yer imlerini alır, bozukları ve eski yedekteki eksikliği tolere eder', () => {
  const base = { app: 'novel-ceviri', version: 5 };
  const good = { id: 'a', chapterUrl: 'u', bi: 2 };
  assert.deepEqual(validateBackup({ ...base, bookmarks: [good, null, { id: 'b', bi: 1 }] }).bookmarks, [good]);
  assert.deepEqual(validateBackup({ ...base, version: 4 }).bookmarks, []);
});
