// Yedekleme: sözlük, kitaplık, okuma konumları, tercihler ve (isteğe bağlı) çevrilmiş bölümler tek bir JSON dosyasında.
// Geri yükleme mevcut verileri silmez; birleştirir.

export const BACKUP_APP = 'novel-ceviri';
export const BACKUP_VERSION = 5; // 2: novel'a özel sözlük · 3: vurgular, kelime, istatistik · 4: çeviri dilleri · 5: yer imleri

// Sözlük: aynı dilde ve aynı kapsamda (genel ya da aynı novel) aynı ifade varsa daha yeni güncellenen kazanır
export function mergeGlossary(current, incoming) {
  const key = (e) => `${e.lang || 'tr'}|${e.novelUrl || ''}|${e.from.toLocaleLowerCase()}`;
  const byKey = new Map(current.map((e) => [key(e), e]));
  for (const e of incoming) {
    if (!e || typeof e.from !== 'string' || typeof e.to !== 'string' || !e.from.trim()) continue;
    const existing = byKey.get(key(e));
    if (!existing || String(e.updatedAt || '') > String(existing.updatedAt || '')) {
      byKey.set(key(e), { ...e, id: existing?.id || e.id });
    }
  }
  return Array.from(byKey.values());
}

// Kitaplık: aynı novel varsa en son okunan kayıt kazanır; liste son okunana göre sıralanır
export function mergeLibrary(current, incoming) {
  const byUrl = new Map(current.map((n) => [n.url, n]));
  for (const n of incoming) {
    // "Okuyacağım" rafındaki novel'ların henüz okunan bölümü yoktur (lastChapterUrl: null)
    if (!n || typeof n.url !== 'string' || (n.lastChapterUrl != null && typeof n.lastChapterUrl !== 'string')) continue;
    const existing = byUrl.get(n.url);
    if (!existing || String(n.readAt || '') > String(existing.readAt || '')) byUrl.set(n.url, n);
  }
  return Array.from(byUrl.values()).sort((a, b) => String(b.readAt || '').localeCompare(String(a.readAt || '')));
}

// Okuma konumları: daha yeni olan kazanır
export function mergePositions(current, incoming) {
  const map = new Map(current);
  for (const [k, v] of incoming) {
    if (typeof k !== 'string' || !k.startsWith('pos:') || !v || typeof v.bi !== 'number') continue;
    const existing = map.get(k);
    if (!existing || String(v.at || '') > String(existing.at || '')) map.set(k, v);
  }
  return Array.from(map.entries());
}

export function validateBackup(data) {
  if (!data || data.app !== BACKUP_APP) throw new Error('Bu dosya bir Novel Çeviri yedeği değil.');
  if (typeof data.version !== 'number' || data.version > BACKUP_VERSION) {
    throw new Error('Bu yedek uygulamanın daha yeni bir sürümüyle alınmış. Önce uygulamayı güncelle.');
  }
  return {
    glossary: Array.isArray(data.glossary) ? data.glossary : [],
    library: Array.isArray(data.library) ? data.library : [],
    positions: Array.isArray(data.positions) ? data.positions : [],
    chapters: Array.isArray(data.chapters) ? data.chapters.filter((c) => c && typeof c.url === 'string' && Array.isArray(c.blocks)) : [],
    prefs: data.prefs && typeof data.prefs === 'object' ? data.prefs : null,
    highlights: Array.isArray(data.highlights) ? data.highlights : [],
    vocab: Array.isArray(data.vocab) ? data.vocab : [],
    bookmarks: Array.isArray(data.bookmarks)
      ? data.bookmarks.filter((b) => b && typeof b.chapterUrl === 'string' && Number.isInteger(b.bi))
      : [],
    stats: data.stats && typeof data.stats === 'object' ? data.stats : null,
  };
}

export function backupFileName(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `novel-ceviri-yedek-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.json`;
}

// ---------- Dosya kaydetme / seçme ----------
const plugins = () => {
  const cap = globalThis.Capacitor;
  return cap?.isNativePlatform?.() ? cap.Plugins : null;
};

// Telefonda paylaşım menüsü açılır (Drive'a kaydet, WhatsApp'la gönder vb.); bilgisayarda dosya indirilir
export async function saveBackupFile(json, fileName) {
  const p = plugins();
  if (p?.Filesystem && p?.Share) {
    const { uri } = await p.Filesystem.writeFile({ path: fileName, data: json, directory: 'CACHE', encoding: 'utf8' });
    await p.Share.share({ title: 'Novel Çeviri yedeği', files: [uri], dialogTitle: 'Yedeği kaydet ya da gönder' });
    return;
  }
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: fileName });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export async function readBackupFile(file) {
  const text = await file.text();
  try {
    return JSON.parse(text);
  } catch {
    throw new Error('Dosya okunamadı; bozuk ya da yedek dosyası değil.');
  }
}
