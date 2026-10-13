// Bilgisayarda tarayıcıdan kullanmak için küçük sunucu.
// Bütün iş tarayıcıda yapılır; sunucu sadece dosyaları sunar ve Re:Library CORS izni vermediği için
// bölüm sayfalarını aracı olarak indirir. Telefon uygulaması bu sunucuya ihtiyaç duymaz.
import express from 'express';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeChapterUrl } from '../public/lib/parser.js';

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const PUBLIC_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
const FETCH_TIMEOUT_MS = 20000;

const app = express();
app.use(express.static(PUBLIC_DIR));

// Sadece izin verilen sitelere istek atılır (sunucu LAN'a açık olduğu için SSRF koruması)
app.get('/proxy', async (req, res) => {
  let url;
  try {
    url = normalizeChapterUrl(req.query.url);
  } catch (err) {
    return res.status(400).type('text/plain').send(err.message);
  }
  try {
    const upstream = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, 'Accept-Language': 'en-US,en;q=0.9' },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!upstream.ok) return res.status(502).type('text/plain').send(`Sayfa alınamadı (HTTP ${upstream.status}).`);
    res.type('text/html').send(await upstream.text());
  } catch (err) {
    console.error('[proxy]', url, err);
    res.status(502).type('text/plain').send('Sayfaya ulaşılamadı. İnternet bağlantını kontrol et.');
  }
});

function lanAddresses() {
  return Object.values(os.networkInterfaces())
    .flat()
    .filter((i) => i && i.family === 'IPv4' && !i.internal)
    .map((i) => i.address);
}

app.listen(PORT, HOST, () => {
  console.log(`Novel çeviri çalışıyor:  http://localhost:${PORT}`);
  for (const ip of lanAddresses()) console.log(`Aynı Wi-Fi'den:          http://${ip}:${PORT}`);
});
