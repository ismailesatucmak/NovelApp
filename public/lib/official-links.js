// Popüler mangalar için: eserin genel bilgisi ve resmî okuma yerleri (AniList veritabanı).
// Sadece kullanıcı arayınca sorulur; sonuç saklanmaz. Bölüm ya da sayfa alınmaz, bağlantılar tarayıcıda açılır.
import { postJson } from './http.js';

const API = 'https://graphql.anilist.co';
const MAX_LINKS = 6;
const QUERY = `query ($search: String) { Page(perPage: 6) { media(search: $search, type: MANGA, format_not: NOVEL, isAdult: false) {
  id title { romaji english } status chapters startDate { year } endDate { year } countryOfOrigin siteUrl
  externalLinks { url site type language } } } }`;
// AniList dil adlarını İngilizce yazar
const LANGS = { English: 'en', Turkish: 'tr', Japanese: 'ja', Korean: 'ko', Chinese: 'zh', French: 'fr', German: 'de', Spanish: 'es', Italian: 'it', Portuguese: 'pt', Russian: 'ru', Arabic: 'ar', Polish: 'pl', Thai: 'th', Vietnamese: 'vi', Indonesian: 'id' };
const KINDS = { JP: 'Manga', KR: 'Kore çizgi romanı', CN: 'Çin çizgi romanı', TW: 'Çin çizgi romanı' };
const STATES = { RELEASING: 'sürüyor', FINISHED: 'bitti', HIATUS: 'ara verdi', CANCELLED: 'yarıda kaldı', NOT_YET_RELEASED: 'henüz çıkmadı' };
const userError = (message) => Object.assign(new Error(message), { isUserError: true });

const isWebUrl = (url) => /^https?:\/\//i.test(String(url || ''));

// Önce seçili dil, sonra İngilizce; aynı dilde okuma yeri tanıtım sayfasından öncedir
function readLinks(links, lang) {
  const rank = (l) => (l.lang === lang ? 0 : l.lang === 'en' ? 2 : 4) + (l.isReader ? 0 : 1);
  return (links || [])
    .filter((l) => (l?.type === 'STREAMING' || l?.type === 'INFO') && isWebUrl(l.url))
    .map((l) => ({ url: l.url, site: l.site === 'Official Site' ? 'Resmî site' : String(l.site), lang: LANGS[l.language] || null, isReader: l.type === 'STREAMING' }))
    .sort((a, b) => rank(a) - rank(b))
    .slice(0, MAX_LINKS);
}

export function readResults(data, lang) {
  const media = data?.data?.Page?.media;
  if (!Array.isArray(media)) throw userError('AniList beklenmeyen bir yanıt verdi.');
  return media.map((m) => ({
    title: m.title?.english || m.title?.romaji || '?',
    otherTitle: m.title?.english && m.title.romaji !== m.title.english ? m.title.romaji : null,
    kind: KINDS[m.countryOfOrigin] || 'Çizgi roman',
    years: [m.startDate?.year, m.endDate?.year !== m.startDate?.year ? m.endDate?.year : null].filter(Boolean).join('–'),
    state: STATES[m.status] || null,
    chapters: Number.isInteger(m.chapters) ? m.chapters : null,
    page: isWebUrl(m.siteUrl) ? m.siteUrl : null,
    links: readLinks(m.externalLinks, lang),
  }));
}

export async function findOfficial(query, lang) {
  const { status, data } = await postJson(API, { query: QUERY, variables: { search: query } });
  if (status === 429) throw userError('AniList şu an daha fazla istek kabul etmiyor. Bir dakika sonra yeniden dene.');
  if (status !== 200) throw userError(`AniList yanıt vermedi (HTTP ${status}).`);
  return readResults(data, lang);
}
