// İstatistik sekmesi: bugünkü okuma (hedefe göre), seri, haftalık özet, 14 günlük grafik ve günlük hedef ayarı.
import { computeStreak, longestStreak, lastNDays, totals } from '../lib/stats.js';
import { dayKey } from '../lib/annotations.js';

const el = (tag, props = {}) => Object.assign(document.createElement(tag), props);
const CHART_DAYS = 14;
const GOAL_STEP = 5;

const minutes = (sec) => Math.round(sec / 60);
const formatDuration = (sec) => {
  const m = minutes(sec);
  return m < 60 ? `${m} dk` : `${Math.floor(m / 60)} sa ${m % 60} dk`;
};
const weekday = (key) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('tr-TR', { weekday: 'short' });
};
const longDate = (key) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', weekday: 'long' });
};

function tile(label, value, sub) {
  const t = el('div', { className: 'st-tile' });
  t.append(el('span', { className: 'st-label', textContent: label }), el('strong', { className: 'st-value', textContent: value }));
  if (sub) t.append(el('span', { className: 'st-sub', textContent: sub }));
  return t;
}

// Bugünkü ilerleme halkası (hedefe göre)
function goalRing(todaySec, goalMin) {
  const pct = Math.min(1, todaySec / 60 / goalMin);
  const wrap = el('div', { className: 'st-ring' });
  wrap.style.setProperty('--pct', `${pct * 360}deg`);
  wrap.setAttribute('role', 'img');
  wrap.setAttribute('aria-label', `Bugün ${minutes(todaySec)} dakika okundu, hedef ${goalMin} dakika`);
  const inner = el('div', { className: 'st-ring-inner' });
  inner.append(el('strong', { textContent: String(minutes(todaySec)) }), el('span', { textContent: `/ ${goalMin} dk` }));
  wrap.append(inner);
  return wrap;
}

// 14 günlük okuma süresi: tek seri → tek renk, gösterge kutusu yok; hedef sönük kesikli çizgi
function chart(days, goalMin) {
  const maxMin = Math.max(goalMin, ...days.map((d) => minutes(d.sec)), 1);
  const figure = el('figure', { className: 'st-chart' });
  figure.append(el('figcaption', { className: 'setting-label', textContent: `Son ${CHART_DAYS} gün · günlük okuma (dk)` }));
  const plot = el('div', { className: 'st-plot' });
  const goalLine = el('div', { className: 'st-goal' });
  goalLine.style.bottom = `${(goalMin / maxMin) * 100}%`;
  goalLine.append(el('span', { textContent: `hedef ${goalMin}` }));
  plot.append(goalLine);
  const readout = el('p', { className: 'st-readout', textContent: 'Bir güne dokun' });
  const today = dayKey();
  for (const d of days) {
    const m = minutes(d.sec);
    const col = el('button', { type: 'button', className: `st-col${d.key === today ? ' is-today' : ''}` });
    const bar = el('span', { className: 'st-bar' });
    bar.style.height = m > 0 ? `max(3px, ${(m / maxMin) * 100}%)` : '0';
    col.append(bar);
    const text = `${longDate(d.key)}: ${m} dk okuma, ${d.chapters} bölüm, ${d.words} kelime`;
    col.setAttribute('aria-label', text);
    col.title = text;
    const show = () => {
      readout.textContent = text;
      for (const c of plot.querySelectorAll('.st-col')) c.classList.toggle('is-active', c === col);
    };
    col.addEventListener('click', show);
    col.addEventListener('pointerenter', show);
    plot.append(col);
  }
  const axis = el('div', { className: 'st-axis' });
  for (const d of days) axis.append(el('span', { textContent: d.key === today ? 'bugün' : weekday(d.key) }));
  figure.append(plot, axis, readout);
  return figure;
}

// deps: { stats, toast }
export function createStatsView(root, deps) {
  async function render() {
    await deps.stats.flush();
    const data = await deps.stats.snapshot();
    const today = dayKey();
    const todayData = data.days[today] || { sec: 0, words: 0, chapters: 0 };
    const recent = lastNDays(data.days, CHART_DAYS, today);
    const week = recent.slice(-7).reduce((s, d) => ({ sec: s.sec + d.sec, chapters: s.chapters + d.chapters }), { sec: 0, chapters: 0 });
    const all = totals(data.days);
    const streak = computeStreak(data.days, today);

    const head = el('div', { className: 'library-head' });
    head.append(
      el('h1', { className: 'home-title', textContent: 'İstatistik' }),
      el('p', { className: 'home-sub', textContent: 'Sadece okuma ekranındayken ve okurken geçen süre sayılır. Seri için günde en az 1 dakika okuman yeter.' }),
    );

    const hero = el('div', { className: 'st-hero' });
    const heroText = el('div');
    const goalMet = minutes(todayData.sec) >= data.goalMin;
    heroText.append(
      el('span', { className: 'st-label', textContent: 'Bugün' }),
      el('p', { className: 'st-hero-line', textContent: goalMet ? 'Günlük hedefe ulaştın 🎉' : `Hedefe ${Math.max(0, data.goalMin - minutes(todayData.sec))} dk kaldı` }),
      el('span', { className: 'st-sub', textContent: `${todayData.chapters} bölüm · ${todayData.words.toLocaleString('tr-TR')} kelime` }),
    );
    hero.append(goalRing(todayData.sec, data.goalMin), heroText);

    const tiles = el('div', { className: 'st-tiles' });
    tiles.append(
      tile('Seri', `${streak} gün`, `en uzun ${longestStreak(data.days)} gün`),
      tile('Bu hafta', formatDuration(week.sec), `${week.chapters} bölüm`),
      tile('Toplam', formatDuration(all.sec), `${all.chapters} bölüm · ${all.words.toLocaleString('tr-TR')} kelime`),
    );

    const goal = el('div', { className: 'setting st-goal-row' });
    goal.append(el('span', { className: 'setting-label', textContent: 'Günlük hedef' }));
    const stepper = el('div', { className: 'st-stepper' });
    const minus = el('button', { type: 'button', className: 'tool', textContent: '−' });
    const plus = el('button', { type: 'button', className: 'tool', textContent: '+' });
    const value = el('output', { textContent: `${data.goalMin} dk` });
    minus.setAttribute('aria-label', 'Hedefi azalt');
    plus.setAttribute('aria-label', 'Hedefi artır');
    minus.addEventListener('click', async () => {
      await deps.stats.setGoal(data.goalMin - GOAL_STEP);
      render();
    });
    plus.addEventListener('click', async () => {
      await deps.stats.setGoal(data.goalMin + GOAL_STEP);
      render();
    });
    stepper.append(minus, value, plus);
    goal.append(stepper);

    root.replaceChildren(head, hero, tiles, chart(recent, data.goalMin), goal);
  }

  return { render };
}
