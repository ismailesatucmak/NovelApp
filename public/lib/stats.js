// Okuma istatistikleri: günlük okuma süresi, okunan kelime ve bitirilen bölüm; seri ve günlük hedef.
// Süre sadece okuma ekranında ve kullanıcı etkinken sayılır. Her şey cihazda tutulur.
import * as db from './db.js';
import { dayKey, addDays } from './annotations.js';

const STATS_KEY = 'stats';
const MAX_GAP_MS = 3 * 60 * 1000; // iki etkinlik arasında en fazla bu kadar süre sayılır
const FLUSH_MS = 30 * 1000;
const MAX_WPM = 1000; // bundan hızlı ilerleme "okuma" değil, atlama sayılır
export const STREAK_MIN_SEC = 60; // seri için günde en az 1 dakika
export const FINISHED_PCT = 0.95;
const DEFAULT_GOAL_MIN = 15;

const WORDS_WINDOW_MS = 4000; // kelime hızı bu aralıkla ölçülür (her karede değil)

const emptyDay = () => ({ sec: 0, words: 0, chapters: 0 });

// Tek bir okuma bildirimini işler. Kaydırma sırasında saniyede onlarca kez çağrılır; bu yüzden
// süre milisaniye olarak biriktirilir ve kelime hızı kısa bir pencerede ölçülür.
// acc: { lastActive, pendingMs, lastWords: { url, words, t } }
export function accrueReading(acc, now, url, pos, jump = false) {
  let { lastActive, pendingMs = 0, lastWords } = acc || {};
  if (lastActive != null) pendingMs += Math.min(Math.max(0, now - lastActive), MAX_GAP_MS);
  const addSec = Math.floor(pendingMs / 1000);
  pendingMs -= addSec * 1000;

  let addWords = 0;
  if (jump || !lastWords || lastWords.url !== url) {
    lastWords = { url, words: pos.wordsDone, t: now };
  } else if (now - lastWords.t >= WORDS_WINDOW_MS) {
    const delta = pos.wordsDone - lastWords.words;
    const minutes = (now - lastWords.t) / 60000;
    if (delta > 0 && delta / minutes <= MAX_WPM) addWords = delta;
    lastWords = { url, words: pos.wordsDone, t: now };
  }
  return { acc: { lastActive: now, pendingMs, lastWords }, addSec, addWords };
}
const emptyStats = () => ({ days: {}, finished: {}, goalMin: DEFAULT_GOAL_MIN, backfilled: false });

// Bugünden geriye kesintisiz okunan gün sayısı. Bugün henüz okunmadıysa seri dünden sayılır (gün bitene kadar bozulmaz).
export function computeStreak(days, today = dayKey(), minSec = STREAK_MIN_SEC) {
  const ok = (key) => (days[key]?.sec || 0) >= minSec;
  let key = ok(today) ? today : addDays(today, -1);
  let streak = 0;
  while (ok(key)) {
    streak++;
    key = addDays(key, -1);
  }
  return streak;
}

export function lastNDays(days, n, today = dayKey()) {
  return Array.from({ length: n }, (_, i) => {
    const key = addDays(today, i - (n - 1));
    return { key, ...emptyDay(), ...(days[key] || {}) };
  });
}

export function totals(days) {
  return Object.values(days).reduce(
    (t, d) => ({ sec: t.sec + (d.sec || 0), words: t.words + (d.words || 0), chapters: t.chapters + (d.chapters || 0) }),
    { sec: 0, words: 0, chapters: 0 },
  );
}

export function longestStreak(days, minSec = STREAK_MIN_SEC) {
  const keys = Object.keys(days).filter((k) => (days[k].sec || 0) >= minSec).sort();
  let best = 0;
  let run = 0;
  let prev = null;
  for (const k of keys) {
    run = prev && addDays(prev, 1) === k ? run + 1 : 1;
    best = Math.max(best, run);
    prev = k;
  }
  return best;
}

// Yedekten geri yüklerken günler toplanmaz, büyük olan alınır (aynı cihaza geri yükleme sayıları ikiye katlamasın)
export function mergeStats(current, incoming) {
  const a = { ...emptyStats(), ...(current || {}) };
  const b = incoming && typeof incoming === 'object' ? incoming : {};
  const days = { ...a.days };
  for (const [key, d] of Object.entries(b.days || {})) {
    const c = days[key] || emptyDay();
    days[key] = {
      sec: Math.max(c.sec || 0, Number(d.sec) || 0),
      words: Math.max(c.words || 0, Number(d.words) || 0),
      chapters: Math.max(c.chapters || 0, Number(d.chapters) || 0),
    };
  }
  return { ...a, days, finished: { ...(b.finished || {}), ...a.finished }, goalMin: a.goalMin || b.goalMin || DEFAULT_GOAL_MIN };
}

export function createStatsTracker() {
  let data = null;
  let dirty = false;
  let acc = null; // accrueReading durumu
  let loading = null;

  const day = (key = dayKey()) => {
    data.days[key] = { ...emptyDay(), ...(data.days[key] || {}) };
    return data.days[key];
  };

  // Önceden bitirilmiş bölümleri (okuma konumlarından) bitirildikleri güne yaz; hepsini bugüne yazma
  async function backfill() {
    const positions = await db.getEntriesByPrefix('pos:');
    for (const [key, pos] of positions) {
      const url = key.slice(4);
      if ((pos?.pct || 0) < FINISHED_PCT || data.finished[url]) continue;
      const when = pos.at ? dayKey(new Date(pos.at)) : dayKey();
      data.finished[url] = when;
      day(when).chapters++;
    }
    data.backfilled = true;
    dirty = true;
  }

  function load() {
    if (!loading) {
      loading = (async () => {
        data = { ...emptyStats(), ...(await db.getValue(STATS_KEY, null)) };
        if (!data.backfilled) await backfill();
      })();
    }
    return loading;
  }

  async function flush() {
    if (!data || !dirty) return;
    dirty = false;
    try {
      await db.setValue(STATS_KEY, data);
    } catch (err) {
      dirty = true;
      console.warn('[istatistik]', err.message);
    }
  }

  setInterval(flush, FLUSH_MS);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      acc = null;
      flush();
    }
  });

  return {
    load,
    flush,
    // Okuma ekranındaki her ilerleme (kaydırma, sayfa çevirme, otomatik kaydırma) çağırır.
    // jump: konum kullanıcı okuması dışında değişti (bölüm açıldı, kaldığı yere dönüldü); kelime sayılmaz.
    onRead(url, pos, { jump = false } = {}) {
      if (!data) return;
      const result = accrueReading(acc, Date.now(), url, pos, jump);
      acc = result.acc;
      if (result.addSec || result.addWords) {
        day().sec += result.addSec;
        day().words += result.addWords;
        dirty = true;
      }
      // Atlamayla (bölüm sonundaki bir nota gitmek vb.) bölüm "okundu" sayılmaz
      if (!jump && pos.pct >= FINISHED_PCT && !data.finished[url]) {
        data.finished[url] = dayKey();
        day().chapters++;
        dirty = true;
      }
    },
    // Okuma ekranından çıkınca: süre sayımı durur
    pause() {
      acc = null;
      flush();
    },
    async setGoal(minutes) {
      await load();
      data.goalMin = Math.min(240, Math.max(5, Math.round(minutes)));
      dirty = true;
      await flush();
    },
    async snapshot() {
      await load();
      return structuredClone(data);
    },
    async importStats(incoming) {
      await load();
      data = mergeStats(data, incoming);
      dirty = true;
      await flush();
    },
  };
}
