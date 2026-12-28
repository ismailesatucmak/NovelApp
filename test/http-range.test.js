import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fetchBytes } from '../public/lib/http.js';

test('dosyanın başı istenirken sıkıştırma kapatılır (yarım sıkıştırılmış yanıt telefonda açılamaz)', async () => {
  const sent = [];
  const request = async (options) => {
    sent.push(options.headers);
    return { status: 206, data: btoa('merhaba') };
  };
  globalThis.Capacitor = { isNativePlatform: () => true, Plugins: { CapacitorHttp: { request } }, CapacitorHttp: { request } };
  try {
    assert.equal(new TextDecoder().decode(await fetchBytes('https://ornek.org/a.txt', { limit: 100 })), 'merhaba');
    await fetchBytes('https://ornek.org/a.txt');
  } finally {
    delete globalThis.Capacitor;
  }
  assert.equal(sent[0].Range, 'bytes=0-99');
  assert.equal(sent[0]['Accept-Encoding'], 'identity');
  assert.equal(sent[1].Range, undefined);
  assert.equal(sent[1]['Accept-Encoding'], undefined);
});
