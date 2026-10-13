// Bölüm kaydı biçimi: İngilizce kaynak bir kez saklanır, çeviriler dile göre ayrı tutulur.
//   { url, title, prev, next, index, novel, blocks: [{type:'p', en} | {type:'hr'} | {type:'img', src}],
//     translations: { [dil]: { title, texts: [...her paragraf için], fp, at } } }
// Ekrana verilen "görünüm" eski biçimle aynıdır (titleTr, blocks[].tr), böylece okuyucu kodu değişmez.

// Kaynak metnin parmak izi: "Yeniden çevir" sonrası paragraflar değiştiyse eski çeviriler geçersiz sayılır
export function sourceFingerprint(blocks) {
  const texts = blocks.filter((b) => b.type === 'p').map((b) => b.en);
  let h = 5381;
  for (const t of texts) for (let i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0;
  return `${texts.length}:${h.toString(36)}`;
}

const sourceBlocks = (blocks) => blocks.map(({ tr, ...rest }) => rest);

// Eski kayıtlar (titleTr + blocks[].tr, yani sadece Türkçe) yeni biçime çevrilir
export function normalizeChapterRecord(record) {
  if (!record) return null;
  if (record.translations) return record;
  const blocks = sourceBlocks(record.blocks || []);
  const texts = (record.blocks || []).filter((b) => b.type === 'p').map((b) => b.tr);
  const { titleTr, ...rest } = record;
  const hasTurkish = texts.length > 0 && texts.every((t) => typeof t === 'string');
  return {
    ...rest,
    blocks,
    translations: hasTurkish ? { tr: { title: titleTr || record.title, texts, fp: sourceFingerprint(blocks), at: record.savedAt || null } } : {},
  };
}

export function hasTranslation(record, lang) {
  const t = record?.translations?.[lang];
  return Boolean(t && t.fp === sourceFingerprint(record.blocks));
}

// Seçilen dilde okunabilir görünüm; o dilde (geçerli) çeviri yoksa null
export function viewFor(record, lang) {
  if (!hasTranslation(record, lang)) return null;
  const t = record.translations[lang];
  let i = 0;
  const { translations, ...rest } = record;
  return { ...rest, lang, titleTr: t.title, blocks: record.blocks.map((b) => (b.type === 'p' ? { ...b, tr: t.texts[i++] } : b)) };
}

export const paragraphTexts = (record) => record.blocks.filter((b) => b.type === 'p').map((b) => b.en);

export function withTranslation(record, lang, title, texts) {
  return {
    ...record,
    translations: { ...(record.translations || {}), [lang]: { title, texts, fp: sourceFingerprint(record.blocks), at: new Date().toISOString() } },
  };
}

export const validLangs = (record) => Object.keys(record?.translations || {}).filter((l) => hasTranslation(record, l));
