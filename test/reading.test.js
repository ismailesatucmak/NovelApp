import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findBlockIndex, formatTimeLeft, nextWpm, countWords } from '../public/lib/progress.js';
import { sanitizePrefs, DEFAULT_PREFS } from '../public/lib/prefs.js';

test('findBlockIndex çizgiyi içeren bloğu bulur', () => {
  const tops = [0, 100, 250, 400];
  assert.equal(findBlockIndex(tops, -5), 0);
  assert.equal(findBlockIndex(tops, 0), 0);
  assert.equal(findBlockIndex(tops, 99), 0);
  assert.equal(findBlockIndex(tops, 100), 1);
  assert.equal(findBlockIndex(tops, 399), 2);
  assert.equal(findBlockIndex(tops, 9999), 3);
});

test('formatTimeLeft kalan süreyi yazar', () => {
  assert.equal(formatTimeLeft(0, 200), 'Bölüm bitti');
  assert.equal(formatTimeLeft(50, 200), '1 dk’dan az kaldı');
  assert.equal(formatTimeLeft(1200, 200), '~6 dk kaldı');
});

test('nextWpm makul okumayı ortalamaya katar, göz atmayı ve duraklamayı yok sayar', () => {
  assert.equal(nextWpm(200, 20, 4000), Math.round(200 * 0.85 + 300 * 0.15)); // 300 kelime/dk
  assert.equal(nextWpm(200, 400, 4000), 200); // 6000 kelime/dk: hızlı kaydırma
  assert.equal(nextWpm(200, 0, 4000), 200); // geri ya da hiç ilerlemedi
  assert.equal(nextWpm(200, 50, 200000), 200); // uzun duraklama
});

test('countWords Türkçe metinde kelimeleri sayar', () => {
  assert.equal(countWords('  Bir iki   üç. '), 3);
  assert.equal(countWords(''), 0);
});

test('sanitizePrefs bozuk değerleri güvenli aralığa çeker', () => {
  const p = sanitizePrefs({ fontSize: 999, lineHeight: 'x', theme: 'mor', font: 'comic', margin: -3, wpm: 5 });
  assert.equal(p.fontSize, 28);
  assert.equal(p.lineHeight, DEFAULT_PREFS.lineHeight);
  assert.equal(p.theme, 'system');
  assert.equal(p.font, 'literata');
  assert.equal(p.margin, 8);
  assert.equal(p.wpm, 60);
});

test('sanitizePrefs eski sürümün tercihlerini korur', () => {
  const p = sanitizePrefs({ fontSize: 21, theme: null, showEn: true, lastUrl: 'https://re-library.com/x/' });
  assert.equal(p.fontSize, 21);
  assert.equal(p.theme, 'system');
  assert.equal(p.showEn, true);
  assert.equal(p.keepAwake, true);
  assert.equal(p.lastUrl, 'https://re-library.com/x/');
});
