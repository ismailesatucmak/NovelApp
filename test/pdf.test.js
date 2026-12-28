import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dropFurniture, pageLines, readPageItems } from '../public/lib/pdf-lines.js';
import { buildPdfBook, hasUsableText } from '../public/lib/pdf-text.js';
import { chunkReader, isWebViewTooOld } from '../public/lib/pdf.js';
import { pageChapters, pdfTitle } from '../public/lib/pdf-import.js';
import { isBookUrl, isComicUrl, isLocalUrl, isPagedUrl, isPdfUrl, pdfUrl } from '../public/lib/parser.js';
import { comicRecords } from '../public/lib/comics.js';

const LEFT = 50;
const RIGHT = 350;
// Bir satırlık yazı: varsayılan olarak satırı doldurur
const item = (str, y, { x = LEFT, w = RIGHT - x, size = 10 } = {}) => ({ str, x, y, w, size });
const page = (items, extra = {}) => ({ w: 400, h: 600, items, ...extra });
const paragraphs = (pages, options) => buildPdfBook(pages, { title: 'T', ...options }).chapters.flatMap((c) => c.blocks.map((b) => b.en ?? `[${b.src}]`));
const full = (n, word = 'kelime') => `${word} ${'uzun satır yazısı '.repeat(3)}${n}`;

test('satırın parçaları aradaki boşlukla birleşir', () => {
  const lines = pageLines([item('Merhaba', 100, { w: 40 }), item('dünya', 100, { x: 95, w: 30 }), item('ikinci', 112, { w: 30 })]);
  assert.deepEqual(lines.map((l) => l.text), ['Merhaba dünya', 'ikinci']);
});

test('eski LaTeX dosyalarında ayrı duran aksanlar harfle birleşir', () => {
  assert.equal(pageLines([item('na¨', 100, { w: 20 }), item('ıve ¸sey s¸u da˘g', 100, { x: 70, w: 60 })])[0].text, 'naïve şey şu dağ');
});

test('süslü baş harf kelimesine eklenir, yanındaki satırlar girinti sayılmaz', () => {
  const out = paragraphs([page([
    item('I', 124, { w: 10, size: 28 }), item('n my younger and more vulnerable years my', 112, { x: 60 }), item('father gave me some advice that I have been', 124, { x: 60 }),
    item('turning over in my mind ever since that day so', 136), item('ever since.', 148, { w: 40 }),
  ])]);
  assert.equal(out.length, 1);
  assert.match(out[0], /^In my younger .* my father gave .* been turning over .* ever since\.$/);
});

test('bölünmüş satırlar birleşir; girinti ve bilerek bitirilmiş satır paragrafı ayırır', () => {
  const out = paragraphs([page([
    item(full(1, 'Birinci'), 100, { x: 62 }), item(full(2), 112), item('bitti.', 124, { w: 30 }),
    item(full(3, 'İkinci'), 136, { x: 62 }), item(full(4), 148), item(full(5), 160), item('son.', 172, { w: 20 }),
  ])]);
  assert.equal(out.length, 2);
  assert.match(out[0], /^Birinci .* bitti\.$/);
  assert.match(out[1], /^İkinci .* son\.$/);
});

test('satır sonu tiresi (yumuşak tire de) kalkar, gerçek birleşik kelime kalır', () => {
  const body = [item(`${full(1)} iste-`, 100), item(`di ${full(2)} çalı\u00ad`, 112), item(`yor ${full(3)} well-`, 124), item(`known ${full(4)} well-known`, 136), item(full(5), 148)];
  const [text] = paragraphs([page(body)]);
  assert.match(text, /istedi /);
  assert.match(text, /çalıyor /);
  assert.match(text, /well-known uzun|well-known kelime/);
  assert.doesNotMatch(text, /\u00ad/);
});

test('paragraf üst bilgi, sayfa numarası ve dipnotu aşarak sonraki sayfada sürer', () => {
  const pages = Array.from({ length: 6 }, (_, i) => page([
    item('Kitabın Adı', 30, { w: 60, size: 8 }), item(String(i + 11), 580, { x: 195, w: 10, size: 8 }), // altlık metinden önce gelebilir
    ...Array.from({ length: 6 }, (_, n) => item(full(`${i}.${n}`), 100 + n * 12)),
    ...(i === 2 ? [item('1 Bu bir dipnottur ve küçük yazılmıştır.', 520, { w: 200, size: 8 })] : []),
  ]));
  const out = paragraphs(pages);
  assert.equal(out.length, 2);
  assert.doesNotMatch(out.join(' '), /Kitabın Adı|\b1[1-6]\b/);
  assert.match(out[1], /dipnottur/);
});

test('sayfanın üstünde bir kez geçen satır atılmaz', () => {
  const pages = [page([]), page([])].map((p) => ({ ...p, lines: pageLines([item('Bir kez geçen satır', 30)]) }));
  assert.equal(dropFurniture(pages, 10)[0].lines.length, 1);
});

test('iki sütun sırayla okunur', () => {
  const column = (x, name) => Array.from({ length: 5 }, (_, i) => item(`${name}${i} sütundaki yazı satırı`, 100 + i * 12, { x, w: 140 }));
  const [text] = paragraphs([page([...column(50, 'sol'), ...column(210, 'sağ')])]);
  assert.ok(text.indexOf('sol4') < text.indexOf('sağ0'));
});

test('bölümler dosyanın içindekilerinden alınır, sayfadaki daha dolu başlık kullanılır', () => {
  const chapter = (n, name) => page([item(`${n}. BÖLÜM ${name}`, 90, { w: 150, size: 18 }), ...Array.from({ length: 5 }, (_, i) => item(full(i), 130 + i * 12))]);
  const book = buildPdfBook([chapter(1, 'Yağmur'), chapter(2, 'Vapur')], { title: 'T', outline: [{ title: 'Yağmur', page: 0, y: 70 }, { title: 'Vapur', page: 1, y: null }] });
  assert.deepEqual(book.chapters.map((c) => c.title), ['1. BÖLÜM Yağmur', '2. BÖLÜM Vapur']);
  assert.equal(book.chapters[0].blocks.length, 1); // başlık metinde yinelenmez
});

test('içindekiler yoksa bölümler başlık kelimesinden, o da yoksa yazı boyundan bulunur', () => {
  const make = (names) => names.map((name) => page([item(name, 90, { w: 100, size: 16 }), ...Array.from({ length: 5 }, (_, i) => item(full(i), 130 + i * 12))]));
  const titles = (names) => buildPdfBook(make(names), { title: 'T' }).chapters.map((c) => c.title);
  assert.deepEqual(titles(['Chapter 1', 'Chapter 2']), ['Chapter 1', 'Chapter 2']);
  assert.deepEqual(titles(['Sabah', 'Öğle', 'Akşam']), ['Sabah', 'Öğle', 'Akşam']);
});

test('resim sayfası böldüğü paragrafın ardına konur', () => {
  const text = (n) => page(Array.from({ length: 5 }, (_, i) => item(full(`${n}.${i}`), 100 + i * 12)));
  assert.deepEqual(paragraphs([text(1), page([], { image: 'sayfa-2.jpg' }), text(3)]).slice(1), ['[sayfa-2.jpg]']);
});

test('eski yazı tipindeki Türkçe harfler sadece metin Türkçeyse düzeltilir', () => {
  const turkish = 'bir gün için çok güzel bir baþka yýl ve bu daðýn ardýnda ne kadar yol var diye sordu ama o deðil ';
  assert.match(paragraphs([page([item(turkish.repeat(8), 100)])])[0], /başka yıl ve bu dağın/);
  const icelandic = 'það var ekki langt þangað og ýmsir menn fóru saman yfir ána ';
  assert.match(paragraphs([page([item(icelandic.repeat(8), 100)])])[0], /það var/);
});

test('taranmış dosya ve kayıp harf tablosu gerçek metinden ayırt edilir', () => {
  const text = page([item('düzgün yazı '.repeat(30), 100)]);
  assert.equal(hasUsableText([text, text, text]), true);
  assert.equal(hasUsableText([page([]), page([item('12', 580)]), page([])]), false);
  assert.equal(hasUsableText([page([item('\ue001\ue002a'.repeat(200), 100)])]), false);
});

test('yan sayfa düzeltilir, düz sayfadaki dik damga atılır', () => {
  const viewport = { width: 400, height: 600, transform: [1, 0, 0, -1, 0, 600] };
  const upright = { str: 'düz yazı', width: 50, transform: [10, 0, 0, 10, 50, 500] };
  const stamp = { str: 'damga', width: 50, transform: [0, 10, -10, 0, 20, 300] };
  assert.deepEqual(readPageItems([upright, stamp], viewport).items, [{ str: 'düz yazı', w: 50, size: 10, x: 50, y: 100 }]);
  const next = { ...stamp, str: 'alttaki', transform: [0, 10, -10, 0, 32, 300] };
  const side = readPageItems([stamp, next], viewport);
  assert.equal(side.w, 600);
  assert.equal(side.items[0].x, side.items[1].x);
  assert.ok(side.items[1].y > side.items[0].y);
});

test('aralıklar az sayıda parçayla okunur, okunamayan parça yeniden denenir', async () => {
  const data = Uint8Array.from({ length: 95 }, (_, i) => i);
  const asked = [];
  let isBroken = true;
  const read = chunkReader(async (i) => {
    asked.push(i);
    if (i === 9 && isBroken) throw new Error('okunamadı');
    return data.slice(i * 10, i * 10 + 10);
  }, 95, { chunkBytes: 10, keep: 2 });
  assert.deepEqual([...await read(5, 25)], [...data.slice(5, 25)]);
  assert.deepEqual(asked, [0, 1, 2]);
  await read(12, 28);
  assert.equal(asked.length, 3);
  const before = asked.length;
  await Promise.all([read(30, 35), read(35, 40), read(41, 44)]); // aynı anda istenen aynı parça bir kez okunur
  assert.equal(asked.length, before + 2);
  await assert.rejects(read(92, 95));
  isBroken = false;
  assert.deepEqual([...await read(92, 200)], [92, 93, 94]);
});

test('sayfa olarak eklenen PDF içindekilere göre bölünür, yoksa tek bölümdür', () => {
  const outline = [{ title: 'A', page: 2, depth: 0 }, { title: 'A.1', page: 3, depth: 1 }, { title: 'B', page: 5, depth: 0 }, { title: 'bozuk', page: 99, depth: 0 }];
  assert.deepEqual(pageChapters(outline, 9, 'K'), [{ title: 'Başlangıç', from: 0, to: 2 }, { title: 'A', from: 2, to: 5 }, { title: 'B', from: 5, to: 9 }]);
  assert.deepEqual(pageChapters([], 9, 'K'), [{ title: 'K', from: 0, to: 9 }]);
});

test('programın uydurduğu ad yerine dosya adı kullanılır', () => {
  assert.equal(pdfTitle({ Title: 'Microsoft Word - tez.docx' }, 'Bir_Kitap.pdf'), 'Bir Kitap');
  assert.equal(pdfTitle({ Title: ' Kürk  Mantolu ' }, 'x.pdf'), 'Kürk Mantolu');
  assert.equal(pdfTitle({}, '.pdf'), 'Adsız PDF');
});

test('sayfa olarak eklenen PDF çizgi romandan ve metin kitaptan ayrı durur', () => {
  const url = pdfUrl('0123456789abcdef');
  assert.deepEqual([isPdfUrl(url), isPagedUrl(url), isLocalUrl(url), isComicUrl(url), isBookUrl(url)], [true, true, true, false, false]);
  const { chapters, info } = comicRecords('0123456789abcdef', { title: 'P', chapters: [{ title: 'P', blocks: [] }] }, { makeUrl: pdfUrl });
  assert.equal(info.url, url);
  assert.equal(chapters[0].url, `${url}1/`);
});

test('pdf.js kopyasında yumuşak tire değişikliği duruyor', () => {
  const worker = readFileSync(new URL('../public/vendor/pdfjs/pdf.worker.min.mjs', import.meta.url), 'utf8');
  assert.ok(worker.includes(String.raw`([^\P{Cf}\u00ad]+)`));
});

test('eski WebView anlaşılır bir mesajla ayrılır', () => {
  assert.equal(isWebViewTooOld('Mozilla/5.0 (Linux; Android 7.0; wv) Chrome/119.0.6045.194 Mobile'), true);
  assert.equal(isWebViewTooOld('Mozilla/5.0 (Linux; Android 14; wv) Chrome/125.0.1.2 Mobile'), false);
  assert.equal(isWebViewTooOld('Node.js/22'), false);
});
