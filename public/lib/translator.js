// Google Çeviri'nin ücretsiz (anahtarsız) uç noktası ile İngilizceden seçilen dile çeviri.
// Google CORS izni verdiği için tarayıcıdan ve uygulamanın içinden doğrudan çağrılabilir.
// Paragraflar "\n" ile birleştirilip parçalar halinde gönderilir; Google satır sonlarını korur
// (Japonca, Çince, Arapça, Tayca, İbranice dahil denenen tüm dillerde doğrulandı).

export const SOURCE_LANG = 'en';
const ENDPOINT = 'https://translate.googleapis.com/translate_a/single?client=gtx&dt=t';
const MAX_CHUNK_CHARS = 4000;
const DELAY_BETWEEN_CHUNKS_MS = 400;
const RETRY_DELAYS_MS = [2000, 5000, 12000];
const REQUEST_TIMEOUT_MS = 30000;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function translateRaw(text, target, source) {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${ENDPOINT}&sl=${encodeURIComponent(source)}&tl=${encodeURIComponent(target)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
      body: new URLSearchParams({ q: text }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (res.ok) {
      const data = await res.json();
      if (!Array.isArray(data?.[0])) throw new Error('Google Çeviri beklenmeyen bir yanıt döndürdü.');
      return data[0].map((seg) => (typeof seg?.[0] === 'string' ? seg[0] : '')).join('');
    }
    const retriable = res.status === 429 || res.status >= 500;
    if (!retriable || attempt >= RETRY_DELAYS_MS.length) {
      throw new Error(
        res.status === 429
          ? 'Google Çeviri istek sınırına ulaşıldı. Birkaç dakika sonra tekrar deneyin.'
          : `Google Çeviri hatası (HTTP ${res.status}).`,
      );
    }
    await sleep(RETRY_DELAYS_MS[attempt]);
  }
}

export function chunkTexts(texts, maxChars = MAX_CHUNK_CHARS) {
  const chunks = [];
  let current = [];
  let size = 0;
  for (const t of texts) {
    if (current.length && size + t.length + 1 > maxChars) {
      chunks.push(current);
      current = [];
      size = 0;
    }
    current.push(t);
    size += t.length + 1;
  }
  if (current.length) chunks.push(current);
  return chunks;
}

// Metin listesini hedef dile çevirir; çıktı aynı uzunlukta ve aynı sıradadır.
// target: Google'ın dil kodu (ör. 'tr', 'de', 'ja', 'zh-CN'). Hedef kaynakla aynı dilse metin olduğu gibi döner.
// source: metnin dili; 'auto' ise Google kendisi anlar (dili yazmayan kitaplar).
export async function translateTexts(texts, { target = 'tr', source = SOURCE_LANG, onProgress } = {}) {
  const flat = texts.map((t) => t.replace(/\n+/g, ' '));
  if (target === source) return flat.map((t) => t.trim());
  const chunks = chunkTexts(flat);
  const result = [];
  for (let i = 0; i < chunks.length; i++) {
    if (i > 0) await sleep(DELAY_BETWEEN_CHUNKS_MS);
    const chunk = chunks[i];
    const out = (await translateRaw(chunk.join('\n'), target, source)).split('\n');
    if (out.length === chunk.length) {
      result.push(...out.map((s) => s.trim()));
    } else {
      // Satır sayısı tutmadıysa paragrafları tek tek çevir (yavaş ama güvenli)
      for (const t of chunk) {
        await sleep(DELAY_BETWEEN_CHUNKS_MS);
        result.push((await translateRaw(t, target, source)).replace(/\n+/g, ' ').trim());
      }
    }
    onProgress?.(i + 1, chunks.length);
  }
  return result;
}
