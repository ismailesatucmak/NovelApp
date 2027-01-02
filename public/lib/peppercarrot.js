// Pepper&Carrot (David Revoy, CC BY 4.0): kaynak sisteminin ilk sitesi (bkz. comic-sources.js).
// Bir eser için üç istek atılır: bölüm listesi, diller (çevirmen adları) ve bölüm adlarıyla tarihlerinin bulunduğu sayfa.
import { fetchBytes, fetchJson, fetchText } from './http.js';

const SITE = 'https://www.peppercarrot.com';
const FILES = `${SITE}/0_sources`;
const SERIES = 'pepper-carrot';
const FALLBACK = 'en'; // her bölümün İngilizcesi vardır
const KEEP_MS = 10 * 60 * 1000; // aramadan bölüm listesine geçerken site ikinci kez sorulmaz
const PAGE_URL = /^https:\/\/www\.peppercarrot\.com\/0_sources\/ep\d+_[\w.-]+\/low-res\/[\w-]+\.jpg$/;
const ISO_ALIASES = { no: 'nb', iw: 'he', tl: 'fil' }; // çeviri hizmetinin kodu → sitenin kullandığı ISO kodu
const userError = (message) => Object.assign(new Error(message), { isUserError: true });
const baseOf = (lang) => String(lang || '').toLowerCase().split('-')[0];

export const about = {
  id: 'peppercarrot',
  label: 'Pepper&Carrot',
  series: [{ id: SERIES, title: 'Pepper&Carrot', author: 'David Revoy', aliases: 'pepper and carrot webcomic', licence: 'CC BY 4.0' }],
};

// Seçili dilin sitedeki kodu; site o dile hiç çevrilmemişse İngilizce
export function siteLanguage(langs, lang) {
  const iso = ISO_ALIASES[baseOf(lang)] || baseOf(lang);
  if (langs?.[iso]?.iso_code === iso) return iso;
  return Object.keys(langs || {}).find((code) => langs[code]?.iso_code === iso && langs[code].iso_version === 1) || FALLBACK;
}

// Bölüm adları ve tarihleri. Sayfanın yapısı değişirse boş döner; bölümler yine açılır
export function readTitles(html, parse = (text) => new DOMParser().parseFromString(text, 'text/html')) {
  const titles = new Map();
  for (const caption of parse(html).querySelectorAll('figcaption')) {
    const link = caption.querySelector('a[href*="/webcomic/ep"]');
    const number = /\/ep(\d+)_/.exec(link?.getAttribute('href') || '')?.[1];
    if (!number) continue;
    titles.set(Number(number), { title: link.textContent.replace(/\s+/g, ' ').trim(), date: /\d{4}-\d{2}-\d{2}/.exec(caption.textContent)?.[0] || null });
  }
  return titles;
}

// "ep39_The-Tavern" → "39. The Tavern"
const nameTitle = (number, name) => `${number}. ${name.replace(/^ep\d+_/, '').replace(/-/g, ' ')}`;

export function readSeries({ episodes, langs, titles }, lang) {
  const wanted = siteLanguage(langs, lang);
  const chapters = (Array.isArray(episodes) ? episodes : []).flatMap((e) => {
    const number = /^ep(\d+)_[\w.-]+$/.exec(e?.name || '')?.[1];
    if (!number || !Number.isInteger(e.total_pages) || e.total_pages < 1 || !Array.isArray(e.translated_languages)) return [];
    const code = e.translated_languages.includes(wanted) ? wanted : FALLBACK;
    const known = titles.get(Number(number));
    return [{
      id: String(Number(number)),
      title: known?.title || nameTitle(Number(number), e.name),
      date: known?.date || null,
      lang: langs?.[code]?.iso_code || code,
      pages: e.total_pages + 1, // P00: bölümün adının yazdığı giriş sayfası
      file: `${FILES}/${e.name}/low-res/${code}_Pepper-and-Carrot_by-David-Revoy_E${number}P`,
    }];
  }).sort((a, b) => a.id - b.id);
  if (!chapters.length) throw userError('Pepper&Carrot beklenmeyen bir yanıt verdi. Biraz sonra yeniden dene.');
  const isTranslated = chapters.some((c) => c.lang === langs?.[wanted]?.iso_code);
  return {
    title: 'Pepper&Carrot',
    author: 'David Revoy',
    summary: 'Genç cadı Pepper ile yaramaz kedisi Carrot’ın, büyülü Hereva dünyasında geçen neşeli maceraları. Her yaşa uygundur.',
    lang: isTranslated ? langs[wanted].iso_code : FALLBACK,
    translators: isTranslated && wanted !== FALLBACK ? langs[wanted].translators || [] : [],
    licence: { name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/deed.tr' },
    site: { name: 'peppercarrot.com', url: `${SITE}/${wanted}/` },
    cover: chapters[0].file.replace(/\/\w+_(Pepper-and-Carrot_by-David-Revoy_E\d+)P$/, '/$1.jpg'),
    chapters,
  };
}

let recent = null; // { lang, at, data }

export async function getSeries(id, lang, { force = false } = {}) {
  if (id !== SERIES) throw userError('Bu eser kaynakta bulunamadı.');
  if (!force && recent?.lang === lang && Date.now() - recent.at < KEEP_MS) return recent.data;
  const [episodes, langs] = await Promise.all([fetchJson(`${FILES}/episodes.json`), fetchJson(`${FILES}/langs.json`)]);
  // Ad ve tarih yardımcı bilgidir: bu sayfa gelmezse bölümler dosya adlarıyla listelenir
  const titles = await fetchText(`${SITE}/${siteLanguage(langs, lang)}/webcomics/peppercarrot.html`).then(readTitles)
    .catch((err) => {
      console.warn(`[peppercarrot] bölüm adları alınamadı: ${err.message}`);
      return new Map();
    });
  const data = readSeries({ episodes, langs, titles }, lang);
  if (titles.size) recent = { lang, at: Date.now(), data };
  return data;
}

export const pageUrls = (chapter) => Array.from({ length: chapter.pages }, (_, i) => `${chapter.file}${String(i).padStart(2, '0')}.jpg`);

// Birkaç sayfa hareketli resimdir (4, 12 ve 28. bölümler): .jpg yoksa .gif denenir
export async function fetchPage(src) {
  if (!PAGE_URL.test(src)) throw new Error('Sayfa adresi geçersiz.');
  try {
    return await fetchBytes(src);
  } catch (err) {
    if (err.status !== 404) throw err;
    return fetchBytes(src.replace(/\.jpg$/, '.gif'));
  }
}
