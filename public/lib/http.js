// Bölüm sayfalarını indirir.
// - Telefon uygulamasında (Capacitor): yerel HTTP ile doğrudan siteden çeker; tarayıcının CORS kısıtı yoktur.
// - Bilgisayarda tarayıcıda: Re:Library CORS izni vermediği için yerel sunucunun /proxy uç noktasını kullanır.

// Siteler uygulamayı tanıyabilsin: tarayıcı gibi davranılmaz
const USER_AGENT = 'NovelCeviri/1.13 (personal Android reader)';
// Açık kitaplıklar iletişim adresi de ister; Gutenberg adressiz uygulamayı engeller.
// Kullanıcı sadece şu siteler için onayladı: Gutenberg ve Vikikaynak (2026-12-27), peppercarrot.com (2027-01-02)
const LIBRARY_AGENT = 'NovelCeviri/1.13 (+https://github.com/ismailesatucmak/NovelApp)';
const TIMEOUT_MS = 20000;

const nativeHttp = () => {
  const cap = globalThis.Capacitor;
  return cap?.isNativePlatform?.() ? cap.Plugins?.CapacitorHttp : null;
};

export const isNativeApp = () => nativeHttp() != null;

export async function fetchPage(url) {
  const http = nativeHttp();
  if (http) {
    const res = await http.request({
      url,
      method: 'GET',
      headers: { 'User-Agent': USER_AGENT, 'Accept-Language': 'en-US,en;q=0.9' },
      responseType: 'text',
      connectTimeout: TIMEOUT_MS,
      readTimeout: TIMEOUT_MS,
    });
    if (res.status < 200 || res.status >= 300) throw new Error(`Sayfa alınamadı (HTTP ${res.status}).`);
    return String(res.data ?? '');
  }
  const res = await fetch(`/proxy?url=${encodeURIComponent(url)}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) {
    const msg = await res.text().catch(() => '');
    throw new Error(msg || `Sayfa alınamadı (HTTP ${res.status}).`);
  }
  return res.text();
}

const userError = (message) => Object.assign(new Error(message), { isUserError: true });

// Açık kitaplıklara (Gutenberg, Vikikaynak, Pepper&Carrot) istek; sadece kullanıcı arama ya da indirme düğmesine basınca çağrılır
async function libraryRequest(url, responseType, agent = LIBRARY_AGENT, headers = {}) {
  const http = nativeHttp();
  if (!http) throw userError('Bu özellik sadece telefon uygulamasında çalışır.');
  let res;
  try {
    res = await http.request({
      url, method: 'GET', headers: { ...headers, 'User-Agent': agent }, responseType, connectTimeout: TIMEOUT_MS, readTimeout: TIMEOUT_MS * 3,
    });
  } catch (err) {
    console.warn(`[kitaplık] ${url}: ${err.message}`);
    throw userError('Siteye ulaşılamadı. İnternet bağlantını kontrol et.');
  }
  if (res.status === 429 || res.status === 403) throw userError('Site şu an daha fazla istek kabul etmiyor. Biraz sonra yeniden dene.');
  if (res.status < 200 || res.status >= 300) throw Object.assign(userError(`Site yanıt vermedi (HTTP ${res.status}). Biraz sonra yeniden dene.`), { status: res.status });
  return res.data;
}

async function requestJson(url, agent) {
  const data = await libraryRequest(url, 'text', agent);
  if (typeof data !== 'string') return data;
  try {
    return JSON.parse(data);
  } catch {
    throw userError('Site beklenmeyen bir yanıt verdi. Biraz sonra yeniden dene.');
  }
}

export const fetchJson = (url) => requestJson(url, LIBRARY_AGENT);
export const fetchText = async (url) => String((await libraryRequest(url, 'text')) ?? '');
// Sözlük: iletişim adresi gönderilmez (adres sadece kitap kaynakları için onaylandı)
export const fetchDictionaryJson = (url) => requestJson(url, USER_AGENT);

// Son sürümün bilgisi; henüz sürüm yayımlanmadıysa null
export async function fetchRelease(url) {
  const http = nativeHttp();
  if (!http) return null;
  const res = await http.request({ url, method: 'GET', headers: { 'User-Agent': USER_AGENT }, responseType: 'text', connectTimeout: TIMEOUT_MS, readTimeout: TIMEOUT_MS });
  if (res.status === 404) return null;
  if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
  return typeof res.data === 'string' ? JSON.parse(res.data) : res.data;
}

// Dosya köprüden base64 olarak gelir. limit: dosyanın sadece ilk bu kadar baytı istenir
export async function fetchBytes(url, { limit = 0 } = {}) {
  // Sıkıştırılmış yanıtın başı tek başına açılamaz; parça istenirken sıkıştırma kapatılır
  const headers = limit ? { Range: `bytes=0-${limit - 1}`, 'Accept-Encoding': 'identity' } : {};
  const binary = atob(String(await libraryRequest(url, 'arraybuffer', LIBRARY_AGENT, headers)).replace(/\s+/g, ''));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

// API istekleri (DeepL) için genel yerel HTTP: yanıt durum koduyla döner, hata kodunda fırlatmaz.
// Bilgisayar sürümünde yerel HTTP yok; DeepL orada kullanılamaz (çağıran isNativeApp ile kontrol eder).
export async function nativeRequest(method, url, { headers = {}, body } = {}) {
  const http = nativeHttp();
  if (!http) throw new Error('Bu istek sadece telefon uygulamasında yapılabilir.');
  const res = await http.request({
    url,
    method,
    headers,
    data: body,
    responseType: 'json',
    connectTimeout: TIMEOUT_MS,
    readTimeout: TIMEOUT_MS * 3,
  });
  return { status: res.status, data: res.data };
}

// Kimliği sade (iletişim adressiz) JSON isteği → { status, data }
export const postJson = (url, body) =>
  nativeRequest('POST', url, { headers: { 'User-Agent': USER_AGENT, 'Content-Type': 'application/json', Accept: 'application/json' }, body });
