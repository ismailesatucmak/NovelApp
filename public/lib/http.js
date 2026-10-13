// Bölüm sayfalarını indirir.
// - Telefon uygulamasında (Capacitor): yerel HTTP ile doğrudan siteden çeker; tarayıcının CORS kısıtı yoktur.
// - Bilgisayarda tarayıcıda: Re:Library CORS izni vermediği için yerel sunucunun /proxy uç noktasını kullanır.

const USER_AGENT = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36';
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
