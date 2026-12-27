import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { cleanWord, lookUp, readGoogle, readWiktionary, rootCandidates, shortMeaning } from '../public/lib/dictionary.js';
import { isLookupText } from '../public/lib/annotations.js';

const parse = (html) => parseHTML(`<!doctype html><html><body>${html}</body></html>`).document;
const h = (level, text) => `<div class="mw-heading"><h${level}>${text}</h${level}></div>`;
const formOf = (lemma) => `<ol><li><span class="form-of-definition"><a href="/wiki/${lemma}#Türkçe" title="${lemma}">${lemma}</a> sözcüğünün çekimi</span></li></ol>`;

const PAGES = {
  gel: h(2, 'Türkçe') + h(3, 'Eylem') + formOf('gelmek') + h(2, 'İngilizce') + h(3, 'Ad') + '<ol><li>jel</li></ol>',
  gelmek: h(2, 'Türkçe') + h(3, 'Eylem') + '<ol><li>Ulaşmak , varmak<ul><li>örnek cümle</li></ul></li><li>Bir yerden getirmek<sup>[1]</sup></li></ol>' + h(3, 'Kaynakça') + '<ol><li>TDK</li></ol>',
  yol: h(2, 'Türkçe') + h(3, 'Ad') + '<ol><li>Geçilen yer</li></ol>',
};
PAGES['İzmir'] = h(2, 'Türkçe') + h(3, 'Özel ad') + '<ol><li>Bir şehir</li></ol>';
const asked = [];
const request = async (url) => {
  const q = new URL(url).searchParams;
  asked.push(q.get('action'));
  if (q.get('action') === 'query') return { query: { pages: q.get('titles').split('|').map((title) => ({ title, ...(PAGES[title] ? {} : { missing: true }) })) } };
  const html = PAGES[q.get('page')];
  return html ? { parse: { text: html } } : { error: { code: 'missingtitle' } };
};
const tr = (word) => lookUp(word, { from: 'tr', to: 'tr', request, parse });

test('seçilen kelime temizlenir', () => {
  assert.equal(cleanWord('  “İstanbul’un,” ', 'tr'), 'İstanbul');
  assert.equal(cleanWord('yavaş   yavaş.'), 'yavaş yavaş');
  assert.equal(cleanWord('don’t', 'en'), 'don’t');
  assert.equal(cleanWord('***'), '');
});

test('Vikisözlük: sadece Türkçe bölümü, örnekler ve kaynaklar olmadan', () => {
  assert.deepEqual(readWiktionary(parse(PAGES.gelmek)), { groups: [{ label: 'eylem', items: ['Ulaşmak, varmak', 'Bir yerden getirmek'] }], lemma: null });
  assert.equal(readWiktionary(parse(h(2, 'İngilizce') + '<ol><li>x</li></ol>')), null);
});

test('çekimli kelimede asıl sözcüğün anlamı gösterilir', async () => {
  const entry = await tr('Gel');
  assert.equal(entry.root, 'gelmek');
  assert.equal(entry.isGuess, false);
  assert.deepEqual(entry.groups[0].items, ['Ulaşmak, varmak', 'Bir yerden getirmek']);
});

test('sözlükte olmayan çekimde en yakın kök tahmin olarak işaretlenir', async () => {
  const entry = await tr('yollarımızda');
  assert.equal(entry.root, 'yol');
  assert.equal(entry.isGuess, true);
  assert.equal(await tr('zzzzz'), null);
});

test('özel ad büyük harfli sayfasından okunur ve tahmin sayılmaz', async () => {
  asked.length = 0;
  const entry = await tr('İzmir’de');
  assert.deepEqual(entry.groups[0].items, ['Bir şehir']);
  assert.equal(entry.isGuess, false);
  assert.deepEqual(asked, ['parse', 'query', 'parse']); // site sık isteği reddediyor: istek sayısı az kalmalı
});

test('kök adaylarında yumuşayan harf sertleşir', () => {
  assert.ok(rootCandidates('kitabı').includes('kitap'));
  const long = rootCandidates('yollarımızdakilerden');
  assert.ok(long.length <= 50 && long.includes('yol'));
  assert.ok(rootCandidates('yapıyordu').includes('yapmak'));
  assert.deepEqual(rootCandidates('ev'), []);
});

test('Google yanıtı: karşılıklar, tanımlar, kök; boş yanıt bulunamadı sayılır', () => {
  const entry = readGoogle({
    sentences: [{ trans: 'sırıttı' }], dict: [{ pos: 'verb', terms: ['sırıtmak'], base_form: 'grin' }],
    definitions: [{ pos: 'verb', entry: [{ gloss: 'smile broadly' }] }],
  }, 'grinned');
  assert.equal(entry.root, 'grin');
  assert.deepEqual(entry.groups, [{ label: 'fiil', items: ['sırıtmak'] }]);
  assert.equal(shortMeaning(entry), 'sırıttı; sırıtmak');
  assert.equal(readGoogle({ sentences: [{ trans: 'istihza' }] }, 'istihza'), null);
});

test('sadece kısa seçimlerin anlamına bakılır', () => {
  assert.equal(isLookupText('yavaş yavaş', 4), true);
  assert.equal(isLookupText('bu cümle sözlük için fazla uzun', 4), false);
  assert.equal(isLookupText('123', 4), false);
});
