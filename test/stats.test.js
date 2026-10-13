import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeStreak, longestStreak, lastNDays, totals, mergeStats, accrueReading } from '../public/lib/stats.js';

const d = (sec, words = 0, chapters = 0) => ({ sec, words, chapters });

test('seri bugün okunduysa bugünden, okunmadıysa dünden geriye sayılır', () => {
  const days = { '2026-10-10': d(120), '2026-10-11': d(300), '2026-10-12': d(90) };
  assert.equal(computeStreak(days, '2026-10-12'), 3);
  // Bugün henüz okunmadı: seri dünkü haliyle sürer
  assert.equal(computeStreak({ '2026-10-10': d(120), '2026-10-11': d(300) }, '2026-10-12'), 2);
  // Dün de okunmadı: seri bozulur
  assert.equal(computeStreak({ '2026-10-10': d(120) }, '2026-10-12'), 0);
});

test('1 dakikadan az okunan gün seriye sayılmaz', () => {
  assert.equal(computeStreak({ '2026-10-11': d(300), '2026-10-12': d(30) }, '2026-10-12'), 1);
});

test('longestStreak en uzun kesintisiz seriyi bulur (ay geçişi dahil)', () => {
  const days = { '2026-09-29': d(100), '2026-09-30': d(100), '2026-10-01': d(100), '2026-10-05': d(100) };
  assert.equal(longestStreak(days), 3);
});

test('lastNDays boş günleri sıfırla doldurur, sıralı döner', () => {
  const out = lastNDays({ '2026-10-12': d(60, 100, 1) }, 3, '2026-10-12');
  assert.deepEqual(out.map((x) => x.key), ['2026-10-10', '2026-10-11', '2026-10-12']);
  assert.equal(out[0].sec, 0);
  assert.equal(out[2].words, 100);
});

test('totals günleri toplar', () => {
  assert.deepEqual(totals({ a: d(60, 10, 1), b: d(30, 5, 0) }), { sec: 90, words: 15, chapters: 1 });
});

test('mergeStats aynı günü toplamaz, büyük olanı alır (aynı cihaza geri yükleme)', () => {
  const current = { days: { '2026-10-12': d(600, 900, 2) }, finished: { u1: '2026-10-12' }, goalMin: 20, backfilled: true };
  const merged = mergeStats(current, { days: { '2026-10-12': d(600, 900, 2), '2026-10-11': d(60, 50, 0) }, finished: { u2: '2026-10-11' } });
  assert.deepEqual(merged.days['2026-10-12'], d(600, 900, 2));
  assert.equal(merged.days['2026-10-11'].sec, 60);
  assert.deepEqual(Object.keys(merged.finished).sort(), ['u1', 'u2']);
  assert.equal(merged.goalMin, 20);
});

// Kaydırma sırasında saniyede 10 bildirim: süre ve kelime kaybolmamalı
function simulate(ticks, stepMs, wordsPerTick, { jumpEvery = 0 } = {}) {
  let acc = null;
  let sec = 0;
  let words = 0;
  for (let i = 0; i < ticks; i++) {
    const r = accrueReading(acc, i * stepMs, 'u', { wordsDone: i * wordsPerTick }, jumpEvery > 0 && i % jumpEvery === 0);
    acc = r.acc;
    sec += r.addSec;
    words += r.addWords;
  }
  return { sec, words };
}

test('accrueReading sık bildirimlerde süreyi kaybetmez (600 × 100 ms ≈ 60 sn)', () => {
  const { sec, words } = simulate(601, 100, 0.4); // ~240 kelime/dk
  assert.ok(sec >= 59 && sec <= 60, `sec=${sec}`);
  assert.ok(words > 200, `words=${words}`);
});

test('accrueReading uzun arayı 3 dakikayla sınırlar ve göz atmayı kelime saymaz', () => {
  const idle = accrueReading({ lastActive: 0, pendingMs: 0, lastWords: null }, 60 * 60 * 1000, 'u', { wordsDone: 0 });
  assert.equal(idle.addSec, 180);
  const { words } = simulate(101, 100, 50); // 30000 kelime/dk: hızlı kaydırma
  assert.equal(words, 0);
});

test('accrueReading atlamada (jump) kelime saymaz, sadece başlangıç noktasını günceller', () => {
  let acc = null;
  acc = accrueReading(acc, 0, 'u', { wordsDone: 0 }).acc;
  const jumped = accrueReading(acc, 5000, 'u', { wordsDone: 900 }, true);
  assert.equal(jumped.addWords, 0);
  assert.equal(jumped.acc.lastWords.words, 900);
});
