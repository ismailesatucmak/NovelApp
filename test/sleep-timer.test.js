import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHAPTER_END, createSleepTimer } from '../public/lib/sleep-timer.js';

test('uyku zamanlayıcısı süresi dolunca haber verir', () => {
  let now = 1000;
  const sleep = createSleepTimer(() => now);
  sleep.set(10);
  assert.equal(sleep.isSet(), true);
  assert.equal(sleep.minutesLeft(), 10);
  now += 9.5 * 60_000;
  assert.equal(sleep.isDue(), false);
  assert.equal(sleep.minutesLeft(), 1);
  now += 30_000;
  assert.equal(sleep.isDue(), true);
  assert.equal(sleep.minutesLeft(), 0);
});

test('bölüm sonu seçilince süre dolmaz, kapatınca ikisi de silinir', () => {
  let now = 0;
  const sleep = createSleepTimer(() => now);
  sleep.set(CHAPTER_END);
  now += 1e9;
  assert.equal(sleep.isDue(), false);
  assert.equal(sleep.isChapterEnd(), true);
  assert.equal(sleep.minutesLeft(), null);
  sleep.set(20);
  assert.equal(sleep.isChapterEnd(), false);
  sleep.set(null);
  assert.equal(sleep.isSet(), false);
});
