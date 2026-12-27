// Kelime sözlüğü: sadece kullanıcı "Anlamı"na dokununca sorulur, sonuç telefona kaydedilmez.
// - Türkçe kelimenin Türkçe anlamı: Vikisözlük
// - Diğer her durum: Google Çeviri'nin sözlük bilgisi (karşılıklar ve kaynak dildeki tanımlar)
import { sameLanguage } from './i18n.js';
import { fetchDictionaryJson } from './http.js';
import { getNetwork } from './network.js';

const WIKTIONARY = 'https://tr.wiktionary.org';
const GOOGLE = 'https://translate.googleapis.com/translate_a/single?client=gtx&dj=1&dt=t&dt=bd&dt=md';
const TIMEOUT_MS = 20000;
export const MAX_LOOKUP = 60;
const MAX_ITEMS = 8; // bir türün altında gösterilen anlam
const MIN_ROOT = 3;
const MAX_TITLES = 50; // Vikisözlük tek istekte en çok bu kadar başlık kabul eder
const MAX_VERB_STEM = 8; // daha uzun gövdeye -mek/-mak denenmez

const POS_TR = {
  noun: 'isim', verb: 'fiil', adjective: 'sıfat', adverb: 'zarf', pronoun: 'zamir', preposition: 'edat', conjunction: 'bağlaç',
  interjection: 'ünlem', article: 'tanımlık', abbreviation: 'kısaltma', phrase: 'deyim', particle: 'ilgeç', prefix: 'ön ek', suffix: 'son ek',
};

const userError = (message) => Object.assign(new Error(message), { isUserError: true });
const clean = (text) => text.replace(/\s+/g, ' ').trim();

// Baştaki ve sondaki noktalama atılır; Türkçede özel adın eki de: "İstanbul’un" → "İstanbul"
export function cleanWord(text, lang) {
  const word = clean(text).replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
  return sameLanguage(lang, 'tr') ? word.replace(/^(\p{L}{2,})['’]\p{Ll}+$/u, '$1') : word;
}

// ---------- Google ----------
export function readGoogle(data, word) {
  const groups = (data?.dict || []).map((d) => ({ label: POS_TR[d.pos] || d.pos || '', items: (d.terms || []).slice(0, MAX_ITEMS) }));
  const definitions = (data?.definitions || []).map((d) => ({
    label: POS_TR[d.pos] || d.pos || '', items: (d.entry || []).map((e) => e.gloss).filter(Boolean).slice(0, 4),
  }));
  const translated = clean((data?.sentences || []).map((s) => s.trans || '').join(''));
  const translation = translated && translated.toLowerCase() !== word.toLowerCase() ? translated : null;
  if (!translation && groups.length === 0 && definitions.length === 0) return null;
  const root = data.dict?.[0]?.base_form || data.definitions?.[0]?.base_form;
  return {
    word, root: root && root.toLowerCase() !== word.toLowerCase() ? root : null, translation, groups, definitions,
    source: { label: 'Google Çeviri', url: null },
  };
}

async function askGoogle(word, from, to) {
  let res;
  try {
    res = await fetch(`${GOOGLE}&sl=${encodeURIComponent(from)}&tl=${encodeURIComponent(to)}&q=${encodeURIComponent(word)}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (err) {
    console.warn('[sözlük]', err.message);
    // Google sınır aşımını tarayıcının okuyamadığı bir sayfayla bildirir; internet varken de buraya düşülür
    const { connected } = await getNetwork();
    throw userError(connected ? 'Google şu an yanıt vermiyor; kısa sürede çok istek gelmiş olabilir. Biraz sonra yeniden dene.' : 'Sözlüğe ulaşılamadı. İnternet bağlantını kontrol et.');
  }
  if (!res.ok) throw userError(res.status === 429 ? 'Google şu an daha fazla istek kabul etmiyor. Biraz sonra yeniden dene.' : `Sözlük yanıt vermedi (HTTP ${res.status}).`);
  return readGoogle(await res.json(), word);
}

// ---------- Vikisözlük ----------
const parseHtml = (html) => new DOMParser().parseFromString(html, 'text/html');

// Sayfanın "Türkçe" bölümündeki anlamlar: { groups, lemma } (lemma: "… sözcüğünün çekimi" ise asıl sözcük)
export function readWiktionary(doc) {
  const groups = [];
  let lemma = null;
  let inTurkish = false;
  let label = '';
  for (const node of doc.querySelectorAll('h2, h3, h4, h5, ol')) {
    if (node.tagName === 'H2') {
      inTurkish = clean(node.textContent) === 'Türkçe';
      label = '';
    } else if (!inTurkish) {
      continue;
    } else if (node.tagName !== 'OL') {
      label = clean(node.textContent);
    } else if (!node.parentElement?.closest('ol, ul') && !/^(Kaynak|Köken|Çeviri|Atasöz|Deyim)/.test(label)) {
      const items = [];
      for (const li of Array.from(node.children)) {
        const link = li.querySelector('.form-of-definition a[title]');
        if (link) lemma ||= clean(link.textContent);
        const copy = li.cloneNode(true);
        for (const extra of copy.querySelectorAll('ul, ol, dl, sup, style, .reference')) extra.remove();
        const text = clean(copy.textContent).replace(/\s+([.,;:])/g, '$1').replace(/:\.?$/, '');
        if (text) items.push(text);
      }
      if (items.length) groups.push({ label: label.toLocaleLowerCase('tr'), items: items.slice(0, MAX_ITEMS) });
    }
  }
  return groups.length ? { groups, lemma } : null;
}

const HARDEN = { b: 'p', c: 'ç', d: 't', ğ: 'k', g: 'k' };

// Sözlükte olmayan çekimli kelimenin olası kökleri, uzundan kısaya: "yollarımızda" → … "yollar", "yol"
export function rootCandidates(word) {
  const out = [];
  for (let n = word.length - 1; n >= MIN_ROOT; n--) {
    const stem = word.slice(0, n);
    const hard = HARDEN[stem.at(-1)];
    out.push(stem, ...(hard ? [stem.slice(0, -1) + hard] : []), ...(n <= MAX_VERB_STEM ? [`${stem}mek`, `${stem}mak`] : []));
  }
  return out.slice(0, MAX_TITLES);
}

const api = (params) => `${WIKTIONARY}/w/api.php?${new URLSearchParams({ format: 'json', formatversion: '2', ...params })}`;

async function wiktionaryPage(word, { request, parse }) {
  const data = await request(api({ action: 'parse', page: word, prop: 'text', redirects: '1', disableeditsection: '1', disabletoc: '1' }));
  if (data?.error && data.error.code !== 'missingtitle') console.warn('[sözlük]', data.error.code);
  return data?.parse?.text ? readWiktionary(parse(data.parse.text)) : null;
}

// Sayfası olan başlıklar, verilen sırayla (tek istek)
async function existingTitles(titles, { request }) {
  if (titles.length === 0) return [];
  const data = await request(api({ action: 'query', titles: titles.join('|') }));
  const found = new Set((data?.query?.pages || []).filter((p) => !p.missing && !p.invalid).map((p) => p.title));
  return titles.filter((t) => found.has(t));
}

async function askWiktionary(word, deps) {
  const lower = word.toLocaleLowerCase('tr');
  const result = (page, title, extra = {}) => ({
    word, root: null, isGuess: false, translation: null, definitions: [], groups: page.groups, ...extra,
    source: { label: 'Vikisözlük (CC BY-SA)', url: `${WIKTIONARY}/wiki/${encodeURIComponent(title)}` },
  });
  // "geliyordu" sayfası sadece "gelmek sözcüğünün çekimi" der; anlam asıl sözcüktedir
  const resolve = async (page, title) => {
    const root = page.lemma && page.lemma !== title ? page.lemma : null;
    const base = root ? await wiktionaryPage(root, deps) : null;
    return base ? result(base, root, { root }) : result(page, title);
  };
  const exact = await wiktionaryPage(lower, deps);
  if (exact) return resolve(exact, lower);
  // Özel adlar büyük harfle kayıtlıdır; o da yoksa kelimenin olası kökleri
  const others = [...(word === lower ? [] : [word]), ...(/\s/.test(word) ? [] : rootCandidates(lower))].slice(0, MAX_TITLES);
  for (const title of (await existingTitles(others, deps)).slice(0, 2)) {
    const page = await wiktionaryPage(title, deps);
    if (page && title === word) return resolve(page, title);
    if (page && !page.lemma) return result(page, title, { root: title, isGuess: true });
  }
  return null;
}

// from: kelimenin dili ('auto' olabilir), to: okuma dili. Bulunamazsa null.
export async function lookUp(text, { from, to, request = fetchDictionaryJson, parse = parseHtml }) {
  const word = cleanWord(text, from).slice(0, MAX_LOOKUP);
  if (!word) return null;
  if (sameLanguage(from, to) && sameLanguage(to, 'tr')) return askWiktionary(word, { request, parse });
  return askGoogle(word, from, to);
}

// Kelime defterine yazılacak kısa anlam
export function shortMeaning(entry) {
  const parts = [entry.translation, ...entry.groups.flatMap((g) => g.items.slice(0, 3)), ...(entry.groups.length ? [] : entry.definitions.flatMap((g) => g.items.slice(0, 1)))];
  return Array.from(new Set(parts.filter(Boolean))).slice(0, 5).join('; ').slice(0, 300);
}
