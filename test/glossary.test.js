import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyGlossaryToString, applyGlossary, countMatches, matchCase, entriesForNovel } from '../public/lib/glossary.js';

const e = (from, to, matchSuffix = false, id = from) => ({ id, from, to, matchSuffix });

test('tam kelimeyi değiştirir, kelime içini değiştirmez', () => {
  const out = applyGlossaryToString('Son geldi. Sonra gitti.', [e('son', 'final')]);
  assert.equal(out, 'Final geldi. Sonra gitti.');
});

test('kesme işaretli Türkçe ekleri korur', () => {
  const out = applyGlossaryToString("Parthenos'un kılıcı", [e('Parthenos', 'Partenos')]);
  assert.equal(out, "Partenos'un kılıcı");
});

test('matchSuffix açıkken kelime başında eşleşir ve eki korur', () => {
  const out = applyGlossaryToString('kılıçlar ve kılıç', [e('kılıç', 'bıçak', true)]);
  assert.equal(out, 'bıçaklar ve bıçak');
});

test('Türkçe büyük/küçük harf: I/ı ve İ/i doğru eşleşir', () => {
  assert.equal(applyGlossaryToString('Işık geldi, ışık gitti', [e('ışık', 'nur')]), 'Nur geldi, nur gitti');
  assert.equal(applyGlossaryToString('İblis ve iblis', [e('iblis', 'şeytan')]), 'Şeytan ve şeytan');
  // "ı" girdisi "i" ile eşleşmemeli
  assert.equal(applyGlossaryToString('kırık kirik', [e('kırık', 'X')]), 'X kirik');
});

test('uzun ifade önce eşleşir ve zincirleme değiştirme olmaz', () => {
  const entries = [e('patron', 'boss'), e('son patron', 'Last Boss'), e('boss', 'YANLIŞ')];
  assert.equal(applyGlossaryToString('Son Patron ve patron', entries), 'Last Boss ve boss');
});

test('çok kelimeli ifadede farklı boşlukları kabul eder', () => {
  assert.equal(applyGlossaryToString('son  patron', [e('son patron', 'Last Boss')]), 'Last Boss');
});

test('büyük harf düzenini taşır', () => {
  assert.equal(matchCase('IŞIK', 'nur'), 'NUR');
  assert.equal(matchCase('Işık', 'irade'), 'İrade');
  assert.equal(matchCase('ışık', 'Ruby'), 'Ruby');
});

test('parçalarda girdi kimliği ve orijinal metin tutulur', () => {
  const parts = applyGlossary('a Son b', [e('son', 'final', false, 'x1')]);
  assert.deepEqual(parts, [{ text: 'a ' }, { text: 'Final', entryId: 'x1', original: 'Son' }, { text: ' b' }]);
});

test('özel regex karakterleri güvenle kaçırılır', () => {
  assert.equal(applyGlossaryToString('Bay (X) geldi', [e('(X)', 'Y')]), 'Bay (X) geldi'.replace('(X)', 'Y'));
});

test('boş sözlük metni aynen döndürür', () => {
  assert.equal(applyGlossaryToString('merhaba', []), 'merhaba');
});

test('countMatches eşleşme sayısını verir', () => {
  assert.equal(countMatches(['son ve son', 'sonra Son'], { from: 'son', to: 'x' }), 3);
  assert.equal(countMatches(['sonra'], { from: 'son', to: 'x', matchSuffix: true }), 1);
});

test('entriesForNovel genel + o novel girdilerini verir, novel girdisi geneli ezer', () => {
  const entries = [
    { id: 'g1', from: 'patron', to: 'boss' },
    { id: 'g2', from: 'kılıç', to: 'bıçak' },
    { id: 'n1', from: 'Patron', to: 'Şef', novelUrl: 'A' },
    { id: 'n2', from: 'ejder', to: 'ejderha', novelUrl: 'B' },
  ];
  const ids = (url) => entriesForNovel(entries, url).map((e) => e.id).sort();
  assert.deepEqual(ids('A'), ['g2', 'n1']);
  assert.deepEqual(ids('B'), ['g1', 'g2', 'n2']);
  assert.deepEqual(ids(null), ['g1', 'g2']);
  assert.equal(applyGlossaryToString('patron geldi', entriesForNovel(entries, 'A')), 'Şef geldi'); // yeni ifadenin büyük harfi korunur
});

test('boşluksuz dillerde (Japonca) terim cümlenin ortasında da eşleşir', () => {
  const out = applyGlossaryToString('彼は魔王を倒した。', [{ id: 'j', from: '魔王', to: 'ラスボス' }], 'ja');
  assert.equal(out, '彼はラスボスを倒した。');
});

test('Almanca ß ve büyük harf geçişleri hata vermez; dile göre büyük harf taşınır', () => {
  assert.equal(applyGlossaryToString('Die Straße ist lang.', [{ id: 'd', from: 'straße', to: 'gasse' }], 'de'), 'Die Gasse ist lang.');
});

test('I/ı kuralı sadece Türkçede uygulanır', () => {
  // İngilizcede "I" küçüğü "i"dir: "iron" girdisi "IRON" ile eşleşir
  assert.equal(applyGlossaryToString('IRON gate', [{ id: 'e', from: 'iron', to: 'steel' }], 'en'), 'STEEL gate');
});

test('geçersiz dil kodu uygulamayı çökertmez', () => {
  assert.doesNotThrow(() => applyGlossaryToString('abc', [{ id: 'x', from: 'abc', to: 'xyz' }], 'not a lang!!'));
});

test('entriesForNovel sadece seçili dilin girdilerini verir (eski girdiler Türkçe sayılır)', () => {
  const entries = [
    { id: 'old', from: 'patron', to: 'boss' },
    { id: 'de1', from: 'Chef', to: 'Boss', lang: 'de' },
  ];
  assert.deepEqual(entriesForNovel(entries, null, 'tr').map((e) => e.id), ['old']);
  assert.deepEqual(entriesForNovel(entries, null, 'de').map((e) => e.id), ['de1']);
});
