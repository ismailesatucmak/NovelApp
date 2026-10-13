import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planIndexTranslation, applyIndexTranslation, normalizeNovelInfo, novelView } from '../public/lib/novels.js';

const ch = (n, title) => ({ url: `https://re-library.com/translations/x/c${n}/`, title });
const index = (chapters, summary = 'S1\nS2') => ({ summary, groups: [{ title: 'Volume 1', chapters }] });

// Sahte çevirmen: her metnin başına "TR:" ekler
const fakeTranslate = (texts) => texts.map((t) => `TR:${t}`);
const translate = (idx, langData) => {
  const plan = planIndexTranslation(idx, langData);
  return { plan, data: applyIndexTranslation(idx, langData, plan, fakeTranslate(plan.texts)) };
};

test('tekrar eden başlıklar çevirileri kaydırmaz (adrese göre eşlenir)', () => {
  const idx = index([ch(1, 'Chapter 1'), ch(2, 'Interlude'), ch(3, 'Chapter 2'), ch(4, 'Interlude'), ch(5, 'Chapter 3')]);
  const { data } = translate(idx, null);
  const view = novelView({ ...idx, url: 'x', i18n: { tr: data } }, 'tr');
  assert.deepEqual(
    view.groups[0].chapters.map((c) => c.titleTr),
    ['TR:Chapter 1', 'TR:Interlude', 'TR:Chapter 2', 'TR:Interlude', 'TR:Chapter 3'],
  );
  assert.equal(view.summaryTr, 'TR:S1\nTR:S2');
  assert.equal(view.groups[0].titleTr, 'TR:Volume 1');
});

test('önceden çevrilmiş başlık ve özet yeniden gönderilmez', () => {
  const first = translate(index([ch(1, 'Chapter 1'), ch(2, 'Interlude')]), null).data;
  const second = index([ch(1, 'Chapter 1'), ch(2, 'Interlude'), ch(3, 'Interlude'), ch(4, 'Chapter 4')]);
  const { plan, data } = translate(second, first);
  assert.deepEqual(plan.texts, ['Interlude', 'Chapter 4']); // sadece yeni iki bölüm
  const view = novelView({ ...second, url: 'x', i18n: { tr: data } }, 'tr');
  assert.deepEqual(view.groups[0].chapters.map((c) => c.titleTr), ['TR:Chapter 1', 'TR:Interlude', 'TR:Interlude', 'TR:Chapter 4']);
});

test('eski (sadece Türkçe) kayıt dile göre biçime çevrilir; başka dilde İngilizce başlık görünür', () => {
  const legacy = {
    url: 'x', title: 'N', summary: 'S', summaryTr: 'Özet',
    groups: [{ title: 'Volume 1', titleTr: 'Cilt 1', chapters: [{ url: 'u1', title: 'Chapter 1', titleTr: 'Bölüm 1' }] }],
  };
  const info = normalizeNovelInfo(legacy);
  assert.equal(info.summaryTr, undefined);
  assert.equal(info.groups[0].chapters[0].titleTr, undefined);
  assert.equal(novelView(info, 'tr').groups[0].chapters[0].titleTr, 'Bölüm 1');
  assert.equal(novelView(info, 'tr').summaryTr, 'Özet');
  const de = novelView(info, 'de');
  assert.equal(de.groups[0].chapters[0].titleTr, 'Chapter 1');
  assert.equal(de.summaryTr, null);
  // Almanca için sadece eksikler çevrilir
  const plan = planIndexTranslation(info, info.i18n.de || null);
  assert.deepEqual(plan.texts, ['S', 'Volume 1', 'Chapter 1']);
});
