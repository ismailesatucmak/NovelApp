import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  renderedToRaw, rawToRendered, resolveAnchor, sentenceAround, dayKey, addDays, reviewCard, dueCards, mergeById,
} from '../public/lib/annotations.js';
import { applyGlossary } from '../public/lib/glossary.js';

// Ham: "Son Patron geldi." → ekranda: "Last Boss geldi." (Son Patron → Last Boss)
const raw = 'Dün Son Patron geldi.';
const parts = applyGlossary(raw, [{ id: '1', from: 'Son Patron', to: 'Last Boss' }]);
const rendered = parts.map((p) => p.text).join('');

test('ekrandaki konum ham konuma çevrilir (değiştirilmiş ifadenin ötesinde kayma olmaz)', () => {
  assert.equal(rendered, 'Dün Last Boss geldi.');
  const r = rendered.indexOf('geldi');
  assert.equal(raw.slice(renderedToRaw(parts, r), renderedToRaw(parts, r + 5, 'end')), 'geldi');
  // Değiştirilmiş ifadenin tamamı
  const s = rendered.indexOf('Last Boss');
  assert.equal(raw.slice(renderedToRaw(parts, s), renderedToRaw(parts, s + 9, 'end')), 'Son Patron');
});

test('değiştirilmiş ifadenin ortasına düşen seçim ifadenin sınırına yaslanır', () => {
  const mid = rendered.indexOf('Boss'); // "Last Boss" içinde
  assert.equal(renderedToRaw(parts, mid, 'start'), raw.indexOf('Son Patron'));
  assert.equal(renderedToRaw(parts, mid, 'end'), raw.indexOf('Son Patron') + 'Son Patron'.length);
});

test('ham konum ekrandaki konuma geri çevrilir', () => {
  const a = raw.indexOf('geldi');
  assert.equal(rendered.slice(rawToRendered(parts, a), rawToRendered(parts, a + 5, 'end')), 'geldi');
  const sp = raw.indexOf('Son Patron');
  assert.equal(rendered.slice(rawToRendered(parts, sp), rawToRendered(parts, sp + 10, 'end')), 'Last Boss');
});

test('resolveAnchor: metin aynıysa konumu kullanır, değiştiyse alıntıyı en yakın yerde arar', () => {
  assert.deepEqual(resolveAnchor('a b c', { start: 2, end: 3, quote: 'b' }), { start: 2, end: 3 });
  assert.deepEqual(resolveAnchor('xx a b c b', { start: 2, end: 3, quote: 'b' }), { start: 5, end: 6 });
  assert.equal(resolveAnchor('tamamen farklı', { start: 0, end: 1, quote: 'yok' }), null);
});

test('sentenceAround seçimi içeren cümleyi verir (Türkçe ve 「」 tırnaklar dahil)', () => {
  const t = 'Birinci cümle. İkinci cümlede ejder var! Üçüncü.';
  assert.equal(sentenceAround(t, t.indexOf('ejder'), t.indexOf('ejder') + 5), 'İkinci cümlede ejder var!');
  const j = '「Sonunda geldin.」 Bilge gülümsedi. 『Büyü』 başladı.';
  assert.equal(sentenceAround(j, j.indexOf('gülümsedi')), 'Bilge gülümsedi.');
  assert.equal(sentenceAround(j, j.indexOf('geldin')), '「Sonunda geldin.」');
  assert.equal(sentenceAround('Noktasız tek cümle', 3), 'Noktasız tek cümle');
});

test('dayKey yerel saati kullanır (gece 01:30 o güne yazılır)', () => {
  assert.equal(dayKey(new Date(2026, 9, 12, 1, 30)), '2026-10-12');
  assert.equal(addDays('2026-10-31', 1), '2026-11-01');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
});

test('reviewCard Leitner kutusunu ilerletir ya da başa döndürür', () => {
  const c = { id: 'a', box: 2, due: '2026-10-12' };
  const knew = reviewCard(c, true, '2026-10-12');
  assert.equal(knew.box, 3);
  assert.equal(knew.due, '2026-10-16');
  const forgot = reviewCard(knew, false, '2026-10-16');
  assert.equal(forgot.box, 1);
  assert.equal(forgot.due, '2026-10-17');
  assert.equal(reviewCard({ box: 5 }, true, '2026-10-12').box, 5);
});

test('dueCards zamanı gelenleri sırayla ve sınırlı verir', () => {
  const cards = [{ id: 1, due: '2026-10-20' }, { id: 2, due: '2026-10-10' }, { id: 3, due: '2026-10-12' }, { id: 4 }];
  assert.deepEqual(dueCards(cards, '2026-10-12').map((c) => c.id), [4, 2, 3]);
  assert.equal(dueCards(cards, '2026-10-12', 2).length, 2);
});

test('mergeById daha yeni kaydı tutar', () => {
  const merged = mergeById([{ id: 'a', v: 1, updatedAt: '2026-01-02' }], [{ id: 'a', v: 2, updatedAt: '2026-01-01' }, { id: 'b', v: 3 }]);
  assert.deepEqual(merged.map((x) => x.v).sort(), [1, 3]);
});

test('saveHighlight bölüm/paragraf bilgisi olmayan yeni vurguyu reddeder', async () => {
  const { saveHighlight } = await import('../public/lib/annotations.js');
  await assert.rejects(() => saveHighlight({ color: 'green', note: 'x' }), /paragrafa ait değil/);
});

test('bookmarkSnippet işaretli yerden başlar, resimde en yakın paragrafa bakar', async () => {
  const { bookmarkSnippet } = await import('../public/lib/annotations.js');
  const blocks = [{ type: 'p', en: 'one', tr: 'Baştaki paragraf' }, { type: 'img', src: 'x' }, { type: 'p', en: `${'kelime '.repeat(60)}son` }];
  assert.equal(bookmarkSnippet(blocks, { bi: 0, ratio: 0 }), 'Baştaki paragraf');
  assert.ok(bookmarkSnippet(blocks, { bi: 1, ratio: 0.9 }).startsWith('kelime kelime'));
  assert.ok(/^…kelime .*…$/.test(bookmarkSnippet(blocks, { bi: 2, ratio: 0.3 })));
  assert.equal(bookmarkSnippet([blocks[0], blocks[1]], { bi: 1 }), 'Baştaki paragraf');
  assert.equal(bookmarkSnippet([{ type: 'hr' }], { bi: 0 }), '');
});

test('saveBookmark yeri belli olmayan yer imini reddeder', async () => {
  const { saveBookmark } = await import('../public/lib/annotations.js');
  await assert.rejects(saveBookmark({ chapterUrl: 'u' }), /okunan yer/);
});
