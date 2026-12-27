// Tercih edilen motor yerine başkası kullanıldıysa kısa bir açıklama (ör. DeepL kotası bitti → Google)
import { ENGINE_LABELS } from '../lib/engines.js';

const SKIP_REASONS = {
  quota: 'kota bitti',
  'rate-limit': 'istek sınırına takıldı',
  network: 'internet yok',
  unavailable: 'kullanılamıyor',
  unsupported: 'bu dili desteklemiyor',
  'bad-key': 'anahtarı kabul etmedi',
};

export function createFallbackNotice(deepl) {
  // Aynı neden oturumda bir kez bildirilir (kota bitince her bölümde tekrar uyarılmasın)
  const shown = new Set();
  return async function fallbackNotice(chapter) {
    const first = chapter.skipped?.[0];
    if (!first || first.engine === chapter.engine) return '';
    // Kota bitmişse DeepL sonraki bölümlerde "kullanılamıyor" görünür; nedeni kota olarak bildirilir (oturumda bir kez)
    const exhausted = first.engine === 'deepl' && first.reason === 'unavailable' && (await deepl.getState().catch(() => ({}))).exhausted;
    const reason = exhausted ? 'quota' : first.reason;
    const id = `${first.engine}:${reason}`;
    if (shown.has(id)) return '';
    shown.add(id);
    if (first.engine === 'deepl' && reason === 'quota') return 'DeepL kotan bitti; çeviriler Google ile devam ediyor';
    const why = SKIP_REASONS[reason] || 'hata verdi';
    return `${ENGINE_LABELS[first.engine] || first.engine} ${why}; ${ENGINE_LABELS[chapter.engine] || chapter.engine} ile çevrildi`;
  };
}
