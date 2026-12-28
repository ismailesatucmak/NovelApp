// ZIP dosyasını belleğe tümden almadan okur: önce sondaki dosya listesi, sonra istenen dosya tek tek.
// Yüzlerce MB'lık çizgi roman arşivleri telefonun belleğini doldurmasın diye (EPUB'lar epub.js'te bütün olarak açılır).
import { inflateSync, strFromU8 } from '../vendor/fflate.js';

const END_RECORD = 0x06054b50;
const DIRECTORY_ENTRY = 0x02014b50;
const LOCAL_ENTRY = 0x04034b50;
const END_BYTES = 22;
const MAX_COMMENT = 65535;
const MAX_DIRECTORY_BYTES = 32 * 1024 * 1024;
const zipError = (message) => Object.assign(new Error(message), { isUserError: true });
const damaged = () => zipError('Dosya bozuk ya da eksik inmiş; açılamadı.');

// Android'in dosya seçicisinden gelen dosyada her okuma, boyundan bağımsız olarak ~150 ms sürer.
// Bu yüzden dosya büyük parçalarla okunur; sayfalar arka arkaya durduğu için çoğu istek eldeki parçadan karşılanır.
const SPAN_BYTES = 8 * 1024 * 1024;
export function bufferedFile(file, spanBytes = SPAN_BYTES) {
  let from = 0;
  let span = new ArrayBuffer(0);
  const readRange = async (start, end) => {
    const last = Math.min(end, file.size);
    if (last - start > spanBytes) return file.slice(start, last).arrayBuffer();
    if (start < from || last > from + span.byteLength) {
      span = await file.slice(start, start + spanBytes).arrayBuffer();
      from = start;
    }
    return span.slice(start - from, last - from);
  };
  return { name: file.name, size: file.size, slice: (start, end) => ({ arrayBuffer: () => readRange(start, end) }) };
}

const read = async (file, start, end) => new DataView(await file.slice(start, end).arrayBuffer());

function decodeName(bytes, isUtf8) {
  if (isUtf8) return strFromU8(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return strFromU8(bytes, true);
  }
}

function findEnd(view) {
  for (let i = view.byteLength - END_BYTES; i >= 0; i--) {
    if (view.getUint32(i, true) === END_RECORD) return i;
  }
  return -1;
}

// → { entries: [{ name, method, size, packedSize, offset, isEncrypted }], directory: Uint8Array }
export async function readZipIndex(file) {
  const tail = await read(file, Math.max(0, file.size - END_BYTES - MAX_COMMENT), file.size);
  const end = findEnd(tail);
  if (end < 0) throw damaged();
  const count = tail.getUint16(end + 10, true);
  const length = tail.getUint32(end + 12, true);
  const start = tail.getUint32(end + 16, true);
  if (count === 0xffff || length === 0xffffffff || start === 0xffffffff) throw zipError('Bu arşiv türü (ZIP64) desteklenmiyor.');
  if (length > MAX_DIRECTORY_BYTES || start + length > file.size) throw damaged();
  const view = await read(file, start, start + length);
  const bytes = new Uint8Array(view.buffer);
  const entries = [];
  for (let at = 0, i = 0; i < count; i++) {
    if (at + 46 > view.byteLength || view.getUint32(at, true) !== DIRECTORY_ENTRY) throw damaged();
    const flags = view.getUint16(at + 8, true);
    const nameLength = view.getUint16(at + 28, true);
    entries.push({
      name: decodeName(bytes.subarray(at + 46, at + 46 + nameLength), Boolean(flags & 0x800)).replace(/\\/g, '/'),
      isEncrypted: Boolean(flags & 1),
      method: view.getUint16(at + 10, true),
      packedSize: view.getUint32(at + 20, true),
      size: view.getUint32(at + 24, true),
      offset: view.getUint32(at + 42, true),
    });
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return { entries, directory: bytes };
}

// Tek dosyanın içeriği. Verinin yeri dosyanın kendi başlığından bulunur: ek alanın boyu listedekinden farklı olabilir.
export async function readZipEntry(file, entry, { maxBytes }) {
  if (entry.isEncrypted) throw zipError('Dosya parolalı; açılamadı.');
  if (entry.method !== 0 && entry.method !== 8) throw zipError('Arşivin sıkıştırma türü desteklenmiyor. Dosyayı normal ZIP olarak yeniden paketle.');
  if (entry.size > maxBytes || entry.packedSize > maxBytes) throw zipError('Arşivdeki bir dosya çok büyük; açılamadı.');
  if (entry.offset + 30 > file.size) throw damaged();
  const head = await read(file, entry.offset, entry.offset + 30);
  if (head.getUint32(0, true) !== LOCAL_ENTRY) throw damaged();
  const start = entry.offset + 30 + head.getUint16(26, true) + head.getUint16(28, true);
  const packed = new Uint8Array(await file.slice(start, start + entry.packedSize).arrayBuffer());
  if (packed.length !== entry.packedSize) throw damaged();
  if (entry.method === 0) return packed;
  try {
    return inflateSync(packed, { out: new Uint8Array(entry.size) });
  } catch {
    throw damaged();
  }
}
