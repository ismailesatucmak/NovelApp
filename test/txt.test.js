import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeText, guessLanguage, headingOf, parseTxt } from '../public/lib/txt.js';

const utf8 = (s) => new TextEncoder().encode(s);
const parse = (s, fileName = 'kitap.txt') => parseTxt(utf8(s), { fileName });
const texts = (chapter) => chapter.blocks.filter((b) => b.type === 'p').map((b) => b.en);

test('decodeText UTF-8, BOM, UTF-16 ve windows-1254 dosyaları okur', () => {
  assert.equal(decodeText(utf8('Şimdi ığdır')), 'Şimdi ığdır');
  assert.equal(decodeText(new Uint8Array([0xff, 0xfe, 0x5e, 0x01, 0x61, 0x00])), 'Şa');
  assert.equal(decodeText(new Uint8Array([0xfe, 0xff, 0x01, 0x5e, 0x00, 0x61])), 'Şa');
  // "Işık şöyle dedi" windows-1254
  const w1254 = Uint8Array.from([0x49, 0xfe, 0xfd, 0x6b, 0x20, 0xfe, 0xf6, 0x79, 0x6c, 0x65, 0x20, 0x64, 0x65, 0x64, 0x69]);
  assert.equal(decodeText(w1254), 'Işık şöyle dedi');
});

test('decodeText metin olmayan ve başka alfabedeki dosyaları anlaşılır biçimde reddeder', () => {
  for (const bytes of [utf8('%PDF-1.7 abc'), utf8('{\\rtf1 abc'), new Uint8Array([1, 0, 2, 0])]) {
    assert.throws(() => decodeText(bytes), (e) => e.isUserError && /EPUB/.test(e.message));
  }
  const cp1251 = Uint8Array.from('Привет мир', (c) => (c === ' ' ? 32 : c.charCodeAt(0) - 0x350));
  assert.throws(() => decodeText(cp1251), (e) => e.isUserError && /UTF-8/.test(e.message));
});

test('headingOf başlıkları tanır, cümleleri başlık saymaz', () => {
  for (const s of ['Chapter 1', 'CHAPTER XII. The Trial', 'Chapter 12: The End', 'BİRİNCİ BÖLÜM', '12. Bölüm - Kaçış', 'Bölüm 3', 'I. KISIM',
    'Part One', 'Prologue', 'ÖNSÖZ', 'EPILOGUE', '第十二章 归来', 'Chapter Twenty-One', 'Kitap 2 Dönüş']) {
    assert.ok(headingOf(s), s);
  }
  for (const s of ['Part of him wanted to leave', 'Chapter 2 was the best.', 'Book I read yesterday', 'Bölümün sonu', 'Giriş kapısı kapandı.',
    'Introduction to magic is hard', 'Son bölüm okundu', 'Participate now']) {
    assert.equal(headingOf(s), null, s);
  }
});

test('elle bölünmüş satırlar birleşir, şiir ve kısa satırlar ayrı kalır', () => {
  const line = 'The quick brown fox jumps over the lazy dog and keeps on running away';
  const book = parse(`${line}\n${line}\nshort end.\n\n${line}\n${line}\n\nRoses are red\nViolets are blue\n\n${line}\n${line}\n`);
  assert.deepEqual(texts(book.chapters[0]), [`${line} ${line} short end.`, `${line} ${line}`, 'Roses are red', 'Violets are blue', `${line} ${line}`]);
});

test('her satırı paragraf olan dosyada bölümler ve içindekiler listesi', () => {
  const long = 'Uzun bir paragraf '.repeat(12).trim();
  const book = parse(`İçindekiler\nBölüm 1\nBölüm 2\nBölüm 3\nBölüm 1\n${long}\nBölüm 2\n${long}\n***\n${long}\nBölüm 3\n${long}`);
  assert.deepEqual(book.chapters.map((c) => c.title), ['Başlangıç', 'Bölüm 1', 'Bölüm 2', 'Bölüm 3']);
  assert.deepEqual(book.chapters[2].blocks.map((b) => b.type), ['p', 'hr', 'p']);
});

test('içindekilerden sonra tanıtım yazısı gelse de sahte bölüm oluşmaz', () => {
  const long = 'Some long paragraph text '.repeat(8).trim();
  const book = parse(`Chapter 1\nChapter 2\nChapter 3\n${long}\nChapter 1\n${long}\nChapter 2\n${long}\nChapter 3\n${long}`);
  assert.deepEqual(book.chapters.map((c) => c.title), ['Başlangıç', 'Chapter 1', 'Chapter 2', 'Chapter 3']);
});

test('her kısımda yeniden 1\'den başlayan bölümler: ilk kısmın ilk bölümü kaybolmaz', () => {
  const long = 'Some long paragraph text '.repeat(8).trim();
  const list = 'Book One\nChapter 1\nChapter 2\nBook Two\nChapter 1';
  const book = parse(`${list}\nBook One\nChapter 1\n${long}\nChapter 2\n${long}\nBook Two\nChapter 1\n${long}`);
  assert.deepEqual(book.chapters.map((c) => c.title), ['Başlangıç', 'Book One · Chapter 1', 'Chapter 2', 'Book Two · Chapter 1']);
});

test('kısım adı sonraki bölüme eklenir; yinelenen başlığın ilki atılır', () => {
  const long = 'Some long paragraph text '.repeat(8).trim();
  const book = parse(`Part One\nChapter 1\n${long}\nChapter 2\nChapter 2: The Road\n${long}`);
  assert.deepEqual(book.chapters.map((c) => c.title), ['Part One · Chapter 1', 'Chapter 2: The Road']);
  assert.equal(texts(book.chapters[0]).length, 1);
});

test('Gutenberg biçimi: ad, yazar ve iki satırlık bölüm başlığı', () => {
  const line = 'Alice was beginning to get very tired of sitting by her sister on the';
  const body = Array(6).fill(line).join('\n');
  const book = parse(`The Project Gutenberg eBook of Alice\n\nTitle: Alice in Wonderland\n\nAuthor: Lewis Carroll\n\n CHAPTER I.     Down the Rabbit-Hole\n CHAPTER II.    The Pool of Tears\n\nCHAPTER I.\nDown the Rabbit-Hole\n\n${body}\n\nCHAPTER II.\nThe Pool of Tears\n\n${body}\n`, 'pg11.txt');
  assert.equal(book.title, 'Alice in Wonderland');
  assert.equal(book.author, 'Lewis Carroll');
  assert.deepEqual(book.chapters.slice(1).map((c) => c.title), ['CHAPTER I. Down the Rabbit-Hole', 'CHAPTER II. The Pool of Tears']);
});

test('başlıksız ve satır sonu olmayan dev metin parçalara bölünür, hiçbir cümle kaybolmaz', () => {
  const source = 'Bu bir cümledir. '.repeat(6000).trim();
  const book = parse(source, 'Uzun_Hikaye.txt');
  assert.equal(book.title, 'Uzun Hikaye');
  assert.ok(book.chapters.length >= 3);
  assert.deepEqual(book.chapters.slice(0, 2).map((c) => c.title), ['Uzun Hikaye', 'Uzun Hikaye (2)']);
  assert.equal(book.chapters.flatMap(texts).join(' '), source);
  assert.equal(parse('a'.repeat(7000)).chapters.flatMap(texts).join('').length, 7000);
});

test('boş dosya reddedilir; ad yoksa ilk satır kullanılır', () => {
  assert.throws(() => parse('  \n\n '), (e) => e.isUserError);
  assert.equal(parse('İlk satır\nikinci', '').title, 'İlk satır');
});

test('guessLanguage emin değilse null döner', () => {
  const tr = 'Adam bir gün eve geldi ve kapıyı açtı ama içeride kimse yoktu. Bu çok garip bir şeydi, daha sonra onu aradı. ';
  const en = 'The man came home and opened the door but it was empty. He had not seen her for a long time and that was strange. ';
  assert.equal(guessLanguage(tr.repeat(5)), 'tr');
  assert.equal(guessLanguage(en.repeat(5)), 'en');
  assert.equal(guessLanguage((tr + en).repeat(5)), null);
  assert.equal(guessLanguage('kısa metin'), null);
  assert.equal(guessLanguage('Он пришёл домой и открыл дверь. '.repeat(20)), null);
});

test('elle bölünmüş metindeki şiir satırları ve _italik_ tanınır; düz yazı etkilenmez', () => {
  const prose = 'Bu uzun paragraf elle bölünmüş satırlardan oluşur ve her satırı\naşağı yukarı aynı uzunluktadır ki genişliği _doğru_ bulunabilsin\nve sonunda kısa biter.';
  const { chapters } = parse([prose, prose, '_Bir kısa satır\n  iki kısa satır_', prose, 'Tek satır.', prose].join('\n\n'));
  const blocks = chapters[0].blocks;
  assert.deepEqual(blocks.map((b) => b.verse), [undefined, undefined, 1, 2, undefined, undefined, undefined]);
  assert.deepEqual(blocks[2], { type: 'p', en: 'Bir kısa satır', verse: 1, marks: [[0, 14, 'i']] });
  assert.equal(blocks[0].en.slice(...blocks[0].marks[0]), 'doğru');
});
