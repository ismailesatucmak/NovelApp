// Sesli okuma: metni cümlelere böler ve telefonun konuşma motoruyla (android ReadAloudPlugin) konuşur.
import { safeLocale } from './i18n.js';

const MAX_CHUNK = 600; // uzun cümle virgülden/boşluktan bölünür (motor sınırı ~4000; kısa parça vurguyu da okunur tutar)
const HAS_SPEECH = /[\p{L}\p{N}]/u; // "***" gibi parçalar okunmaz
const ABBREVIATION = /(?:^|[\s("“‘'])(?:Mr|Mrs|Ms|Dr|St|Prof|Doç|Av|Sn|Hz|vb|vs|No)\.\s*$/i;
const FALLBACK_SENTENCE = /[^.!?…。！？]*[.!?…。！？]+["'”’»」』)\]]*\s*|[^.!?…。！？]+$/g;

function rawSentences(text, lang) {
  if (typeof Intl.Segmenter !== 'function') return text.match(FALLBACK_SENTENCE) || [text];
  return Array.from(new Intl.Segmenter(safeLocale(lang), { granularity: 'sentence' }).segment(text), (s) => s.segment);
}

// Uzun parçada bölünecek yer: son noktalama, yoksa son boşluk, o da yoksa sınırın kendisi
function breakAt(text) {
  const head = text.slice(0, MAX_CHUNK);
  const punctuation = Math.max(...[',', ';', ':', '—', '、', '，'].map((c) => head.lastIndexOf(c)));
  if (punctuation > MAX_CHUNK / 3) return punctuation + 1;
  const space = head.lastIndexOf(' ');
  return space > 0 ? space + 1 : MAX_CHUNK;
}

// Metnin konuşulacak parçaları: [{ start, end, text }] (konumlar verilen metne göredir)
export function splitSentences(text, lang) {
  const merged = [];
  for (const sentence of rawSentences(text, lang)) {
    const last = merged.length - 1;
    // Kısaltmadan sonra ve “Kim o?” dedi. gibi küçük harfle süren yerde cümle bitmemiştir
    if (last >= 0 && (ABBREVIATION.test(merged[last]) || /^\p{Ll}/u.test(sentence))) merged[last] += sentence;
    else merged.push(sentence);
  }
  const out = [];
  let pos = 0;
  for (const sentence of merged) {
    let rest = sentence;
    while (rest) {
      const piece = rest.length > MAX_CHUNK ? rest.slice(0, breakAt(rest)) : rest;
      const trimmed = piece.trim();
      if (HAS_SPEECH.test(trimmed)) {
        const start = pos + piece.indexOf(trimmed);
        out.push({ start, end: start + trimmed.length, text: trimmed });
      }
      pos += piece.length;
      rest = rest.slice(piece.length);
    }
  }
  return out;
}

// Bölümün bütün parçaları: [{ bi, start, end, text }]; paragraphs: [{ bi, text }]
export const buildQueue = (paragraphs, lang) =>
  paragraphs.flatMap(({ bi, text }) => splitSentences(text, lang).map((c) => ({ bi, ...c })));

// Verilen paragraf ve konumu içeren (yoksa ondan sonraki ilk) parça; hiç yoksa -1
export const findChunk = (queue, bi, offset = 0) => queue.findIndex((c) => c.bi > bi || (c.bi === bi && c.end > offset));

// ---------- Konuşma motoru ----------
const plugin = () => {
  const cap = globalThis.Capacitor;
  return cap?.isNativePlatform?.() ? cap.Plugins?.ReadAloud : null;
};

export const isSpeechSupported = () => plugin() != null;
export const speak = (options) => plugin().speak(options);
// Bildirim ve kilit ekranı: { state: 'playing' | 'paused' | 'off', title, text }
export const setSpeechSession = (session) => plugin()?.setSession(session);
export const stopSpeech = () => plugin()?.stop();
export const openVoiceSettings = () => plugin()?.openSettings();
// { type: 'start' | 'range' | 'done' | 'error', session, index, offset } ya da
// { type: 'interrupted' } durdu, { type: 'held' } kısa süre ara verildi, { type: 'regained' } ara bitti,
// { type: 'command', command: 'play' | 'pause' | 'prev' | 'next' | 'stop' } bildirim ya da kulaklık düğmesi,
// { type: 'background' | 'foreground' } uygulama ekrandan çıktı / döndü
export const onSpeech = (listener) => plugin()?.addListener('speech', listener);
