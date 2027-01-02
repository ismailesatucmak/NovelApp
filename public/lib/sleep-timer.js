// Uyku zamanlayıcısı: sesli okumanın ne zaman duracağı. Sayaç çalıştırmaz; okuma her cümlenin sonunda sorar,
// böylece cümle yarıda kesilmez ve ekran kapalıyken yavaşlatılan sayfa sayaçlarına güvenilmez.
export const CHAPTER_END = 'chapter';
export const SLEEP_MINUTES = [10, 20, 30, 45, 60];
const MINUTE_MS = 60_000;

export function createSleepTimer(now = Date.now) {
  let deadline = null;
  let atChapterEnd = false;
  return {
    // choice: dakika, CHAPTER_END ya da null (kapalı)
    set(choice) {
      atChapterEnd = choice === CHAPTER_END;
      deadline = typeof choice === 'number' ? now() + choice * MINUTE_MS : null;
    },
    isSet: () => atChapterEnd || deadline !== null,
    isDue: () => deadline !== null && now() >= deadline,
    isChapterEnd: () => atChapterEnd,
    minutesLeft: () => (deadline === null ? null : Math.max(0, Math.ceil((deadline - now()) / MINUTE_MS))),
  };
}
