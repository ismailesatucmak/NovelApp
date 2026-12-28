// Yeni sürümü GitHub'da yayımlar:
//   1. npm run release -- --hazirla      derler ve denetler; çıkan APK bir cihazda Play Protect'e taratılır
//   2. npm run release -- "Yenilikler"   aynı APK'yı yayımlar
// Telefonlardaki uygulama bu sürümü kendiliğinden indirir; bu yüzden önce her şey denetlenir.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const REPO = 'ismailesatucmak/NovelApp';
// Telefonlardaki kurulumların imzası. Başka anahtarla imzalanan sürüm güncelleme olarak kurulmaz.
const SIGNER = '342e8fa0d7e92a29ec3dde2cab1cad7433fa5ae0e5d5f5fb44cd6c2800ddf46f';
const APK = 'android/app/build/outputs/apk/release/app-release.apk';

const run = (cmd, args, options = {}) => execFileSync(cmd, args, { encoding: 'utf8', ...options });
const bat = (file, args, options) => run('cmd.exe', ['/d', '/c', file, ...args], options);
const check = (ok, message) => {
  if (ok) return;
  console.error(`Yayımlanmadı: ${message}`);
  process.exit(1);
};
const find = (file, re) => readFileSync(file, 'utf8').match(re)?.[1];

const notes = process.argv[2];
const isPreparing = notes === '--hazirla';
check(notes, 'yenilikleri yaz: npm run release -- "Yenilikler"');
const sha256 = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');
const PREPARED = 'android/app/build/hazirlanan-surum.txt';

const versionName = find('android/app/build.gradle', /versionName "([^"]+)"/);
const versionCode = Number(find('android/app/build.gradle', /versionCode (\d+)/));
const tag = `v${versionName}`;
check(find('package.json', /"version": "([^"]+)"/) === `${versionName}.0`, 'package.json sürümü farklı');
for (const [file, re] of [['public/lib/http.js', /NovelCeviri\/([\d.]+)/g], ['src/server.js', /NovelCeviri\/([\d.]+)/g], ['README.md', /badge\/s%C3%BCr%C3%BCm-([\d.]+)-/g]]) {
  const found = [...readFileSync(file, 'utf8').matchAll(re)].map((m) => m[1]);
  check(found.length && found.every((v) => v === versionName), `${file} içindeki sürüm farklı`);
}

run('git', ['fetch', '-q', 'origin']);
const head = run('git', ['rev-parse', 'HEAD']).trim();
check(!run('git', ['status', '--porcelain', '--untracked-files=no']).trim(), 'commit edilmemiş değişiklik var');
check(head === run('git', ['rev-parse', 'origin/main']).trim(), 'son commit GitHub’a gönderilmemiş');
check(!run('git', ['ls-remote', '--tags', 'origin', tag]).trim(), `${tag} zaten yayımlanmış`);

console.log('Testler ve derleme…');
run(process.execPath, ['--test'], { stdio: ['ignore', 'ignore', 'inherit'] });
bat('npx.cmd', ['cap', 'sync', 'android'], { stdio: 'ignore' });
bat(resolve('android/gradlew.bat'), ['assembleRelease', '-q'], { cwd: 'android', stdio: ['ignore', 'ignore', 'inherit'] });

const tools = join(process.env.LOCALAPPDATA, 'Android/Sdk/build-tools');
const buildTools = join(tools, readdirSync(tools).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).at(-1));
const badging = run(join(buildTools, 'aapt.exe'), ['dump', 'badging', APK]);
check(badging.includes(`versionCode='${versionCode}' versionName='${versionName}'`), 'APK sürümü farklı');
check(!badging.includes('application-debuggable'), 'APK hata ayıklama sürümü');
check(bat(join(buildTools, 'apksigner.bat'), ['verify', '--print-certs', APK]).includes(SIGNER), 'APK başka bir anahtarla imzalanmış');

if (isPreparing) {
  writeFileSync(PREPARED, sha256(APK));
  console.log(`Hazır: ${APK} (${versionName}). Bir cihaza kurup Play Protect'e tarat, sonra yayımla.`);
  process.exit(0);
}
check(existsSync(PREPARED) && readFileSync(PREPARED, 'utf8') === sha256(APK), 'APK, --hazirla ile taratılan APK ile aynı değil; önce --hazirla çalıştır');

const dir = mkdtempSync(join(tmpdir(), 'novelceviri-'));
const apk = join(dir, 'NovelCeviri.apk');
copyFileSync(APK, apk);
const info = {
  versionCode,
  versionName,
  size: statSync(apk).size,
  sha256: sha256(apk),
  url: `https://github.com/${REPO}/releases/download/${tag}/NovelCeviri.apk`,
  notes,
};
const infoFile = join(dir, 'update.json');
writeFileSync(infoFile, JSON.stringify(info, null, 2));

// gh dosyaları önce taslağa yükler, hepsi bitince yayımlar: telefonlar yarım sürüm görmez
console.log(run('gh', ['release', 'create', tag, apk, infoFile, '-R', REPO, '--target', head, '--title', `Novel Çeviri ${versionName}`, '--notes', notes, '--latest']).trim());
copyFileSync(APK, 'NovelCeviri.apk');
