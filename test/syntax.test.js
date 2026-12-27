import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Arayüz dosyaları birim testlerinde yüklenmez; tek bir yazım hatası uygulamanın hiç açılmamasına yol açar
test('uygulamanın bütün kod dosyaları ayrıştırılabilir', () => {
  const root = fileURLToPath(new URL('../public/', import.meta.url));
  const files = readdirSync(root, { recursive: true }).map(String).filter((f) => f.endsWith('.js'));
  assert.ok(files.length > 30);
  const broken = files.filter((f) => spawnSync(process.execPath, ['--check', root + f]).status !== 0);
  assert.deepEqual(broken, []);
});
