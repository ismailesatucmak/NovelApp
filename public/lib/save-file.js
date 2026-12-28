// Kullanıcının istediği dosyayı telefona kaydeder: Belgeler/NovelCeviri/Kitaplar. Yazılamazsa paylaşım menüsü açılır.
// Bilgisayarda tarayıcının indirmesi kullanılır.
import { whileBusy } from './busy.js';

const FOLDER = 'NovelCeviri/Kitaplar';
const CHUNK_BYTES = 3 * 256 * 1024; // base64 parçaları birleşebilsin diye 3'ün katı
const MAX_NAME = 80;

export function safeFileName(title, extension) {
  const name = String(title || '').normalize('NFC').replace(/[\\/:*?"<>|\0-\x1f]+/g, ' ').replace(/\s+/g, ' ').trim();
  const short = Array.from(name).slice(0, MAX_NAME).join('').replace(/^\.+|[. ]+$/g, '');
  return { base: short || 'Kitap', extension };
}

function toBase64(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

// Büyük dosya tek seferde köprüden geçirilmez. parts(): dosyanın parçalarını sırayla üretir
async function writeChunks(fs, directory, path, parts) {
  let isStarted = false;
  try {
    for await (const part of parts()) {
      for (let i = 0; i < part.length; i += CHUNK_BYTES) {
        const data = toBase64(part.subarray(i, i + CHUNK_BYTES));
        if (isStarted) await fs.appendFile({ directory, path, data });
        else await fs.writeFile({ directory, path, data, recursive: true });
        isStarted = true;
      }
    }
  } catch (err) {
    if (isStarted) await fs.deleteFile({ directory, path }).catch(() => {}); // yarım dosya kalmasın
    throw err;
  }
}

async function toBlob(parts, type) {
  const list = [];
  for await (const part of parts()) list.push(part);
  return new Blob(list, { type });
}

// Var olan dosyanın üzerine yazılmaz: "Ad.epub", "Ad (2).epub", …
async function freeName(fs, { base, extension }) {
  for (let n = 1; n < 100; n++) {
    const name = n === 1 ? `${base}.${extension}` : `${base} (${n}).${extension}`;
    const exists = await fs.stat({ directory: 'DOCUMENTS', path: `${FOLDER}/${name}` }).then(() => true, () => false);
    if (!exists) return name;
  }
  throw new Error('Bu adla çok fazla dosya var.');
}

// content: dosyanın baytları ya da parçalarını üreten işlev (belleğe sığmayacak dosyalar için)
// → { where: 'documents' | 'shared' | 'browser', name }
export const saveUserFile = (...args) => whileBusy(() => save(...args));

async function save(content, { title, extension, type }, { cap = globalThis.Capacitor } = {}) {
  const target = safeFileName(title, extension);
  const parts = typeof content === 'function' ? content : () => [content];
  const p = cap?.isNativePlatform?.() ? cap.Plugins : null;
  if (!p?.Filesystem) {
    const name = `${target.base}.${extension}`;
    const url = URL.createObjectURL(await toBlob(parts, type));
    Object.assign(document.createElement('a'), { href: url, download: name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    return { where: 'browser', name };
  }
  try {
    const name = await freeName(p.Filesystem, target);
    await writeChunks(p.Filesystem, 'DOCUMENTS', `${FOLDER}/${name}`, parts);
    return { where: 'documents', name };
  } catch (err) {
    console.warn(`[dosya] Belgeler'e yazılamadı: ${err.message}`);
    const name = `${target.base}.${extension}`;
    await writeChunks(p.Filesystem, 'CACHE', name, parts);
    const { uri } = await p.Filesystem.getUri({ directory: 'CACHE', path: name });
    await p.Share.share({ title: name, files: [uri], dialogTitle: 'Kitabı kaydet ya da gönder' });
    return { where: 'shared', name };
  }
}
