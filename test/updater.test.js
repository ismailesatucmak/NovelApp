import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHECK_GAP_MS, createUpdater, parseRelease } from '../public/lib/updater.js';
import { isBusy, whileBusy } from '../public/lib/busy.js';
import { sanitizePrefs } from '../public/lib/prefs.js';

const RELEASE = {
  versionCode: 11, versionName: '1.10', size: 5000, sha256: 'a'.repeat(64), notes: 'Yeni',
  url: 'https://github.com/ismailesatucmak/NovelApp/releases/download/v1.10/NovelCeviri.apk',
};

function setup({ installed = 10, info = {}, release = RELEASE, ...deps } = {}) {
  const calls = [];
  const data = new Map();
  let listener = null;
  let clock = 1e12;
  const env = { hidden: true, busy: false, on: true, info: { versionCode: installed, versionName: '1.9', canInstall: true, canBeSilent: true, askedVersion: 0, ...info } };
  const plugin = {
    getInfo: async () => env.info,
    download: async (o) => { calls.push(`indir ${o.versionCode}`); },
    install: async (o) => { calls.push(`kur ${o.versionCode} ${o.inBackground}`); return { started: true }; },
    addListener: (_, fn) => { listener = fn; },
  };
  const updater = createUpdater({
    plugin,
    fetchRelease: async () => { calls.push('sor'); return release; },
    store: { get: async (k, d) => data.get(k) ?? d, set: async (k, v) => { data.set(k, v); } },
    isOn: () => env.on,
    isBusy: () => env.busy,
    isHidden: () => env.hidden,
    backup: async () => { calls.push('yedek'); return { saved: true }; },
    now: () => clock,
    wait: async () => {},
    ...deps,
  });
  return { updater, calls, env, plugin, tick: (ms) => { clock += ms; }, status: (status) => listener({ status }) };
}

test('sürüm bilgisi doğrulanır: başka adres, eksik özet ve bozuk sürüm kabul edilmez', () => {
  assert.deepEqual(parseRelease(RELEASE), RELEASE);
  for (const bad of [null, 'x', { ...RELEASE, url: 'https://github.com/baska/NovelApp/releases/download/v1/a.apk' }, { ...RELEASE, sha256: 'abc' }, { ...RELEASE, versionCode: '11' }, { ...RELEASE, size: 0 }]) {
    assert.equal(parseRelease(bad), null);
  }
});

test('yeni sürüm iner, uygulamadan çıkınca yedekten sonra kurulur', async () => {
  const { updater, calls } = setup();
  assert.equal((await updater.check()).phase, 'ready');
  assert.equal(await updater.onLeave(), true);
  assert.deepEqual(calls, ['sor', 'indir 11', 'yedek', 'kur 11 true']);
});

test('sürüm numarası sayı olarak karşılaştırılır; aynı ya da eski sürüm inmez', async () => {
  for (const installed of [11, 12]) {
    const { updater, calls } = setup({ installed });
    assert.equal((await updater.check()).phase, 'idle');
    assert.deepEqual(calls, ['sor']);
  }
});

test('ayar kapalıyken hiçbir istek gitmez ve kurulmaz; elle denetlenebilir', async () => {
  const { updater, calls, env } = setup();
  env.on = false;
  await updater.check();
  assert.deepEqual(calls, []);
  assert.equal((await updater.check({ force: true })).phase, 'ready');
  assert.equal(await updater.onLeave(), false);
});

test('birkaç saat içinde yeniden sorulmaz; inmiş sürüm yine de hazır olur', async () => {
  const first = setup();
  await first.updater.check();
  first.tick(1000);
  await first.updater.check();
  assert.deepEqual(first.calls, ['sor', 'indir 11']);
  const { updater, calls, tick } = setup({ release: null });
  await updater.check();
  tick(1000);
  await updater.check();
  tick(CHECK_GAP_MS);
  await updater.check();
  assert.deepEqual(calls, ['sor', 'sor']);
});

test('iş sürerken, kullanıcı dönmüşken, izin yokken ve yedek alınamazken kurulmaz', async () => {
  const cases = [
    [{}, (env) => { env.busy = true; }],
    [{}, (env) => { env.hidden = false; }],
    [{ info: { canInstall: false } }, () => {}],
    [{ info: { canBeSilent: false } }, () => {}],
    [{ info: { askedVersion: 11 } }, () => {}],
    [{ backup: async () => ({ saved: false, reason: 'error' }) }, () => {}],
  ];
  for (const [options, change] of cases) {
    const { updater, calls, env } = setup(options);
    await updater.check();
    change(env);
    assert.equal(await updater.onLeave(), false);
    assert.equal(calls.some((c) => c.startsWith('kur')), false);
  }
});

test('elle kurarken izin yoksa istenir, iş varsa beklenir', async () => {
  const { updater, calls, env } = setup({ info: { canInstall: false } });
  await updater.check();
  assert.equal(await updater.installNow(), 'permission');
  env.info = { ...env.info, canInstall: true };
  env.busy = true;
  assert.equal(await updater.installNow(), 'busy');
  env.busy = false;
  assert.equal(await updater.installNow(), 'started');
  assert.equal(calls.at(-1), 'kur 11 false');
});

test('onay isteyen sürüm kendiliğinden yeniden denenmez, düğmeyle kurulabilir', async () => {
  const { updater, env, status } = setup();
  await updater.check();
  env.info = { ...env.info, askedVersion: 11 };
  await status('needsTap');
  assert.equal(await updater.onLeave(), false);
  assert.equal(await updater.installNow(), 'started');
});

test('internet yoksa uygulama etkilenmez; hata durum yazısında kalır', async () => {
  const { updater } = setup({ fetchRelease: async () => { throw new Error('offline'); } });
  const state = await updater.check();
  assert.equal(state.phase, 'idle');
  assert.match(state.error, /alınamadı/);
});

test('güncellemeden sonraki ilk açılış bir kez bildirilir', async () => {
  const { updater, env } = setup();
  assert.equal(await updater.justUpdated(), null); // ilk kurulum
  await updater.check();
  env.info = { ...env.info, versionCode: 11, versionName: '1.10' };
  assert.deepEqual(await updater.justUpdated(), { versionName: '1.10', notes: 'Yeni' });
  assert.equal(await updater.justUpdated(), null);
});

test('süren iş sayacı hata olsa da kapanır', async () => {
  const job = whileBusy(async () => { throw new Error('x'); });
  assert.equal(isBusy(), true);
  await assert.rejects(job);
  assert.equal(isBusy(), false);
});

test('otomatik güncelleme başta açıktır', () => {
  assert.equal(sanitizePrefs({}).autoUpdate, true);
  assert.equal(sanitizePrefs({ autoUpdate: false }).autoUpdate, false);
});
