// Resmin türünü ve boyunu baştaki baytlardan bulur (resmi açmadan). Boy bilinirse sayfa yüklenmeden yeri ayrılabilir.
const ascii = (b, from, to) => String.fromCharCode(...b.subarray(from, to));
const u16be = (b, i) => (b[i] << 8) | b[i + 1];
const u16le = (b, i) => b[i] | (b[i + 1] << 8);
const u24le = (b, i) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16);
const u32be = (b, i) => b[i] * 0x1000000 + ((b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]);

// EXIF'te "yan çevrilmiş" yazıyorsa tarayıcı resmi döndürerek gösterir: en ve boy yer değiştirir
function isSideways(b, start, length) {
  if (ascii(b, start, start + 4) !== 'Exif') return false;
  const tiff = start + 6;
  const isLittle = b[tiff] === 0x49;
  const u16 = (i) => (isLittle ? u16le(b, i) : u16be(b, i));
  const dir = tiff + (isLittle ? u16le(b, tiff + 4) : u16be(b, tiff + 6));
  for (let i = 0; i < u16(dir) && dir + 2 + i * 12 + 12 <= start + length; i++) {
    const at = dir + 2 + i * 12;
    if (u16(at) === 0x0112) return u16(at + 8) >= 5;
  }
  return false;
}

function jpegSize(b) {
  let sideways = false;
  for (let i = 2; i + 9 < b.length;) {
    if (b[i] !== 0xff) return null;
    const marker = b[i + 1];
    if (marker === 0xff) { i += 1; continue; }
    const length = u16be(b, i + 2);
    if (marker === 0xe1) sideways ||= isSideways(b, i + 4, length - 2);
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      const [h, w] = [u16be(b, i + 5), u16be(b, i + 7)];
      return sideways ? { w: h, h: w } : { w, h };
    }
    i += 2 + length;
  }
  return null;
}

function webpSize(b) {
  const kind = ascii(b, 12, 16);
  if (kind === 'VP8X') return { w: u24le(b, 24) + 1, h: u24le(b, 27) + 1 };
  if (kind === 'VP8 ') return { w: u16le(b, 26) & 0x3fff, h: u16le(b, 28) & 0x3fff };
  if (kind === 'VP8L') return { w: 1 + (u16le(b, 21) & 0x3fff), h: 1 + ((u24le(b, 22) >> 6) & 0x3fff) };
  return null;
}

// → { type, w, h } (boy okunamadıysa w ve h yok); resim değilse null
export function imageInfo(b) {
  if (b.length < 32) return null;
  if (b[0] === 0xff && b[1] === 0xd8) return { type: 'image/jpeg', ...jpegSize(b) };
  if (b[0] === 0x89 && ascii(b, 1, 4) === 'PNG') return { type: 'image/png', w: u32be(b, 16), h: u32be(b, 20) };
  if (ascii(b, 0, 4) === 'GIF8') return { type: 'image/gif', w: u16le(b, 6), h: u16le(b, 8) };
  if (ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WEBP') return { type: 'image/webp', ...webpSize(b) };
  if (ascii(b, 4, 8) === 'ftyp' && /avi[fs]/.test(ascii(b, 8, 32))) return { type: 'image/avif' };
  return null;
}
