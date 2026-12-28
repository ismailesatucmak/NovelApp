// Okuma tercihleri: tema, yazı tipi, boyut, satır aralığı, kenar boşluğu ve küçük ayarlar.
// Bu cihaza özel kolaylıklar olduğu için localStorage'da tutulur (yedeğe de eklenir).

const PREFS_KEY = 'novel-ceviri-prefs';

export const DEFAULT_PREFS = Object.freeze({
  theme: 'system',
  font: 'literata',
  fontSize: 19,
  lineHeight: 1.75,
  margin: 16,
  justify: false,
  keepAwake: true,
  focusMode: true,
  showEn: false,
  backupChapters: false,
  documentsBackup: true, // otomatik yedeğin bir kopyası telefonun Belgeler klasörüne de yazılsın
  autoUpdate: true, // uygulamanın yeni sürümü kendiliğinden inip kurulsun mu
  autoDownload: false, // sonraki bölüm ve yeni bölüm listeleri kendiliğinden indirilsin mi
  wpm: 200,
  autoScrollSpeed: 18, // dakikada satır
  volumeKeys: false, // ses tuşlarıyla sayfa çevirme
  ttsRate: 1, // sesli okuma hızı (1 = olağan)
  readingMode: 'scroll', // 'scroll' | 'paged'
  targetLang: 'tr', // çeviri dili (Google dil kodu)
  recentLangs: ['tr'], // dil seçicide üstte gösterilir
  defaultEngine: 'google', // kendi ayarı olmayan novel'lar hangi yöntemle çevrilsin (kurulumda sorulur)
  prefetchEngine: 'google', // DeepL novel'larında sonraki bölümler/toplu indirme hangi motorla hazırlansın
  lastUrl: null,
});

const FONT_STACKS = {
  literata: "'Literata', Georgia, serif",
  serif: "Georgia, 'Noto Serif', 'Times New Roman', serif",
  manrope: "'Manrope', system-ui, sans-serif",
  sans: "system-ui, Roboto, 'Segoe UI', sans-serif",
};

const THEME_COLORS = { light: '#fbfaf7', sepia: '#f4ede1', dark: '#17140f', black: '#000000' };

const LIMITS = {
  fontSize: [14, 28],
  lineHeight: [1.4, 2.2],
  margin: [8, 48],
  wpm: [60, 800],
  autoScrollSpeed: [4, 60],
  ttsRate: [0.5, 2.5],
};

// Sesli okuma hızı
const RATES = [0.75, 1, 1.25, 1.5, 1.75, 2];
export const formatRate = (rate) => `${String(rate).replace('.', ',')}×`;
// Düğmeye basınca sıradaki hız; en hızlıdan sonra başa döner
export const nextRate = (rate) => RATES.find((r) => r > rate + 0.01) ?? RATES[0];

const clamp = (v, [min, max]) => Math.min(max, Math.max(min, v));

// Bozuk ya da eski kayıtlardan gelen değerleri güvenli aralığa çeker
export function sanitizePrefs(raw) {
  const p = { ...DEFAULT_PREFS, ...(raw && typeof raw === 'object' ? raw : {}) };
  // Eski sürümde tema "light" iken bugünkü "sepya" görünümdeydi
  if (raw && raw.theme === null) p.theme = 'system';
  return {
    ...p,
    theme: ['system', ...Object.keys(THEME_COLORS)].includes(p.theme) ? p.theme : DEFAULT_PREFS.theme,
    font: p.font in FONT_STACKS ? p.font : DEFAULT_PREFS.font,
    fontSize: clamp(Number(p.fontSize) || DEFAULT_PREFS.fontSize, LIMITS.fontSize),
    lineHeight: clamp(Number(p.lineHeight) || DEFAULT_PREFS.lineHeight, LIMITS.lineHeight),
    margin: clamp(Number(p.margin) || DEFAULT_PREFS.margin, LIMITS.margin),
    wpm: clamp(Number(p.wpm) || DEFAULT_PREFS.wpm, LIMITS.wpm),
    autoScrollSpeed: clamp(Number(p.autoScrollSpeed) || DEFAULT_PREFS.autoScrollSpeed, LIMITS.autoScrollSpeed),
    ttsRate: clamp(Number(p.ttsRate) || DEFAULT_PREFS.ttsRate, LIMITS.ttsRate),
    readingMode: p.readingMode === 'paged' ? 'paged' : 'scroll',
    prefetchEngine: p.prefetchEngine === 'deepl' ? 'deepl' : 'google',
    defaultEngine: p.defaultEngine === 'deepl' ? 'deepl' : 'google',
    targetLang: typeof p.targetLang === 'string' && /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(p.targetLang) ? p.targetLang : 'tr',
    recentLangs: Array.isArray(p.recentLangs) ? p.recentLangs.filter((l) => typeof l === 'string').slice(0, 6) : ['tr'],
    justify: p.justify === true,
    keepAwake: p.keepAwake !== false,
    focusMode: p.focusMode !== false,
    showEn: p.showEn === true,
    backupChapters: p.backupChapters === true,
    documentsBackup: p.documentsBackup !== false,
    autoUpdate: p.autoUpdate !== false,
    autoDownload: p.autoDownload === true,
    volumeKeys: p.volumeKeys === true,
  };
}

export function loadPrefs() {
  try {
    return sanitizePrefs(JSON.parse(localStorage.getItem(PREFS_KEY) || '{}'));
  } catch {
    return sanitizePrefs({});
  }
}

export function storePrefs(prefs) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch { /* gizli sekme vb. — bu oturumla sınırlı kalır */ }
}

export function resolveTheme(theme) {
  if (theme !== 'system') return theme;
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'sepia';
}

export function applyPrefs(prefs) {
  const root = document.documentElement;
  const theme = resolveTheme(prefs.theme);
  root.dataset.theme = theme;
  root.dataset.justify = String(prefs.justify);
  root.style.setProperty('--read-size', `${prefs.fontSize}px`);
  root.style.setProperty('--line', String(prefs.lineHeight));
  root.style.setProperty('--side', `${prefs.margin}px`);
  root.style.setProperty('--font-body', FONT_STACKS[prefs.font]);
  document.querySelector('meta[name="theme-color"]').content = THEME_COLORS[theme];
}

// ---------- Ayarlar paneli ----------
const $ = (sel) => document.querySelector(sel);
const TOGGLES = ['justify', 'keepAwake', 'focusMode', 'backupChapters', 'documentsBackup', 'autoDownload', 'volumeKeys', 'autoUpdate'];

function syncControls(prefs) {
  for (const group of document.querySelectorAll('.segmented[data-pref]')) {
    for (const btn of group.querySelectorAll('button')) {
      btn.setAttribute('aria-checked', String(btn.dataset.value === prefs[group.dataset.pref]));
    }
  }
  $('#fontSize').value = prefs.fontSize;
  $('#fontSizeOut').textContent = `${prefs.fontSize}px`;
  $('#lineHeight').value = prefs.lineHeight;
  $('#lineHeightOut').textContent = prefs.lineHeight.toFixed(2);
  $('#margin').value = prefs.margin;
  $('#marginOut').textContent = `${prefs.margin}px`;
  $('#autoSpeed').value = prefs.autoScrollSpeed;
  $('#autoSpeedOut').textContent = `${prefs.autoScrollSpeed} satır/dk`;
  $('#ttsRate').value = prefs.ttsRate;
  $('#ttsRateOut').textContent = formatRate(prefs.ttsRate);
  for (const id of TOGGLES) $(`#${id}`).checked = prefs[id];
}

// Ayarlar sayfası (tam ekran). Açma/kapama isteği uygulamaya iletilir; uygulama geçmiş kaydını yönetir
// (Android geri tuşu ayarları kapatsın diye) ve sonra setOpen ile sayfayı gösterir/gizler.
// getPrefs: güncel tercihleri döndürür; update(patch): kaydeder ve uygular
export function bindSettingsPanel({ getPrefs, update, requestOpen, requestClose, onToggle = () => {} }) {
  const panel = $('#settingsPanel');
  const setOpen = (open) => {
    panel.hidden = !open;
    // Ayarlar açıkken arkadaki sayfa kaymasın (en alta gelince kaydırma arkaya taşmasın)
    document.body.classList.toggle('settings-open', open);
    onToggle(open);
    if (open) {
      syncControls(getPrefs());
      panel.scrollTop = 0;
    }
  };
  const set = (patch) => {
    update(patch);
    syncControls(getPrefs());
  };

  $('#settingsBtn').addEventListener('click', requestOpen);
  $('#settingsClose').addEventListener('click', requestClose);

  for (const group of document.querySelectorAll('.segmented[data-pref]')) {
    group.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-value]');
      if (btn) set({ [group.dataset.pref]: btn.dataset.value });
    });
  }
  $('#fontSize').addEventListener('input', (e) => set({ fontSize: Number(e.target.value) }));
  $('#lineHeight').addEventListener('input', (e) => set({ lineHeight: Number(e.target.value) }));
  $('#margin').addEventListener('input', (e) => set({ margin: Number(e.target.value) }));
  $('#ttsRate').addEventListener('input', (e) => set({ ttsRate: Number(e.target.value) }));
  $('#autoSpeed').addEventListener('input', (e) => set({ autoScrollSpeed: Number(e.target.value) }));
  for (const id of TOGGLES) {
    $(`#${id}`).addEventListener('change', (e) => set({ [id]: e.target.checked }));
  }

  // "Otomatik" temada telefonun gece/gündüz değişimini takip et
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyPrefs(getPrefs()));

  return { setOpen, isOpen: () => !panel.hidden };
}
