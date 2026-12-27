// Bölüm kaydı biçimi: İngilizce kaynak bir kez saklanır, çeviriler "motor:dil" anahtarıyla ayrı tutulur.
//   { url, title, prev, next, index, novel, blocks: [{type:'p', en} | {type:'hr'} | {type:'img', src}],
//     translations: { 'google:tr': { title, texts: [...her paragraf için], fp, at }, 'deepl:tr': {...}, ... } }
// Ekrana verilen "görünüm" eski biçimle aynıdır (titleTr, blocks[].tr) + hangi motorla çevrildiği (engine).

// Kalite sırası: aynı dilde birden fazla çeviri varsa soldaki gösterilir
// Eski sürümün çevrimdışı çevirileri ('mlkit:tr') kayıtta kalabilir; listede olmadığı için yok sayılır.
export const ENGINES = ['deepl', 'google'];
export const DEFAULT_ENGINE = 'google';

export const translationKey = (engine, lang) => `${engine}:${lang}`;

// "google:tr" → { engine: 'google', lang: 'tr' }; eski biçimdeki "tr" → Google sayılır
export function parseKey(key) {
  const i = String(key).indexOf(':');
  return i === -1 ? { engine: DEFAULT_ENGINE, lang: key } : { engine: key.slice(0, i), lang: key.slice(i + 1) };
}

// Kaynak metnin parmak izi: "Yeniden çevir" sonrası paragraflar değiştiyse eski çeviriler geçersiz sayılır
export function sourceFingerprint(blocks) {
  const texts = blocks.filter((b) => b.type === 'p').map((b) => b.en);
  let h = 5381;
  for (const t of texts) for (let i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0;
  return `${texts.length}:${h.toString(36)}`;
}

const sourceBlocks = (blocks) => blocks.map(({ tr, ...rest }) => rest);

// Eski kayıtlar yeni biçime çevrilir:
//  - en eski biçim (titleTr + blocks[].tr, sadece Türkçe) → 'google:tr'
//  - dil bazlı biçim ({ tr: ..., de: ... }) → 'google:tr', 'google:de'
export function normalizeChapterRecord(record) {
  if (!record) return null;
  if (record.translations) {
    const keys = Object.keys(record.translations);
    if (keys.every((k) => k.includes(':'))) return record;
    const translations = {};
    for (const [k, v] of Object.entries(record.translations)) {
      const { engine, lang } = parseKey(k);
      translations[translationKey(engine, lang)] = v;
    }
    return { ...record, translations };
  }
  const blocks = sourceBlocks(record.blocks || []);
  const texts = (record.blocks || []).filter((b) => b.type === 'p').map((b) => b.tr);
  const { titleTr, ...rest } = record;
  const hasTurkish = texts.length > 0 && texts.every((t) => typeof t === 'string');
  const translations = hasTurkish
    ? { [translationKey(DEFAULT_ENGINE, 'tr')]: { title: titleTr || record.title, texts, fp: sourceFingerprint(blocks), at: record.savedAt || null } }
    : {};
  return { ...rest, blocks, translations };
}

export function hasTranslation(record, lang, engine) {
  const t = record?.translations?.[translationKey(engine, lang)];
  return Boolean(t && t.fp === sourceFingerprint(record.blocks));
}

// Bu dilde geçerli çevirisi olan motorlar, kalite sırasıyla
export const availableEngines = (record, lang) => ENGINES.filter((e) => hasTranslation(record, lang, e));

// Seçilen dilde okunabilir görünüm. engine verilirse sadece o motorun çevirisi; verilmezse en kalitelisi.
// Uygun çeviri yoksa null.
export function viewFor(record, lang, { engine } = {}) {
  const chosen = engine ? (hasTranslation(record, lang, engine) ? engine : null) : availableEngines(record, lang)[0];
  if (!chosen) return null;
  const t = record.translations[translationKey(chosen, lang)];
  let i = 0;
  const { translations, ...rest } = record;
  return {
    ...rest,
    lang,
    engine: chosen,
    otherEngines: availableEngines(record, lang).filter((e) => e !== chosen),
    titleTr: t.title,
    blocks: record.blocks.map((b) => (b.type === 'p' ? { ...b, tr: t.texts[i++] } : b)),
  };
}

// Kitap zaten seçili dildeyse çevrilmeden, olduğu gibi gösterilir
export function sourceView(record, lang) {
  const { translations, ...rest } = record;
  return { ...rest, lang, engine: null, sourceOnly: true, otherEngines: [], titleTr: record.title };
}

// Açılışta gösterilecek çeviri:
//  - forceEngine: sadece o motorunki ("DeepL ile yeniden çevir", "Google çevirisini göster")
//  - varsayılan motor (Google) tercihinde: kayıtlı en kaliteli çeviri (daha önce DeepL'le çevrildiyse o).
//  - başka motor tercihinde (DeepL novel'ı): o motorun çevirisi varsa o. Yoksa kota en az harcansın diye
//    daha önce okunmuş bölüm (wasRead) kayıtlı çevirisiyle açılır; hiç okunmamış bölüm (ör. Google ile önden
//    hazırlanmış) o motorla çevrilir.
export function pickView(record, lang, preferred = DEFAULT_ENGINE, forceEngine = false, { wasRead = false } = {}) {
  if (forceEngine) return viewFor(record, lang, { engine: preferred });
  const exact = preferred === DEFAULT_ENGINE ? null : viewFor(record, lang, { engine: preferred });
  if (exact) return exact;
  if (preferred !== DEFAULT_ENGINE && !wasRead) return null;
  return viewFor(record, lang);
}

// Kayıtlı geçerli çeviri: [başlık, ...paragraflar] (çevirmene gönderilen sırayla); yoksa null
export function storedTexts(record, lang, engine) {
  if (!hasTranslation(record, lang, engine)) return null;
  const t = record.translations[translationKey(engine, lang)];
  return [t.title, ...t.texts];
}

export const paragraphTexts = (record) => record.blocks.filter((b) => b.type === 'p').map((b) => b.en);

export function withTranslation(record, lang, title, texts, engine = DEFAULT_ENGINE) {
  return {
    ...record,
    translations: {
      ...(record.translations || {}),
      [translationKey(engine, lang)]: { title, texts, fp: sourceFingerprint(record.blocks), at: new Date().toISOString() },
    },
  };
}

// Geçerli çeviri anahtarları (ör. ['google:tr', 'deepl:tr']); artık olmayan motorlarınki sayılmaz
export const validLangs = (record) =>
  Object.keys(record?.translations || {}).filter((k) => {
    const { engine, lang } = parseKey(k);
    return ENGINES.includes(engine) && hasTranslation(record, lang, engine);
  });

// Kayıtlı anahtar listesinde bu dil var mı (eski biçimdeki "tr" de sayılır; eski 'mlkit:tr' sayılmaz)
export const langsInclude = (keys, lang) =>
  (keys || []).some((k) => {
    const key = parseKey(k);
    return key.lang === lang && ENGINES.includes(key.engine);
  });
