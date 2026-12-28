// Ön gösterim: indirmeden önce kitabın ilk birkaç bölümü. Telefona kaydedilmez, sadece pencerede durur.
export const PREVIEW_CHAPTERS = 3;
const MAX_CHARS = 30000; // bir bölümden gösterilen en uzun metin
const MIN_PROSE = 500;
const LONG_PARAGRAPH = 80; // içindekiler listesi ve künye satırları bundan kısadır
const PIECE = / \((\d+)\)$/; // uzun bölümün devamı: "Önsöz (2)"
const PLACEHOLDER = /^\[(?:Illustration|Resim)\b/i;

const charsOf = (blocks) => blocks.reduce((n, b) => n + (b.en?.length || 0), 0);
const proseOf = (blocks) => charsOf(blocks.filter((b) => b.en?.length > LONG_PARAGRAPH));

// Uzun olduğu için parçalanmış bölümler yeniden tek bölüm olur
function joinPieces(chapters) {
  const out = [];
  for (const c of chapters) {
    const base = c.title.replace(PIECE, '');
    if (PIECE.test(c.title) && out.at(-1)?.title === base) out[out.length - 1] = { ...out.at(-1), blocks: [...out.at(-1).blocks, ...c.blocks] };
    else out.push({ title: c.title, blocks: c.blocks });
  }
  return out;
}

function clip({ title, blocks, isCut = false }) {
  const kept = [];
  let chars = 0;
  for (const b of blocks) {
    if (chars >= MAX_CHARS) return { title, blocks: kept, isCut: true };
    kept.push(b);
    chars += b.en?.length || 0;
  }
  return { title, blocks: kept, isCut };
}

// Ayrıştırılmış bölümler → gösterilecek ilk bölümler. isPartial: metnin sonu alınmadı, son bölüm yarım
export function pickPreview(chapters, { isPartial = false } = {}) {
  const all = joinPieces(chapters)
    .map((c) => ({ ...c, blocks: c.blocks.filter((b) => b.type !== 'img' && !PLACEHOLDER.test(b.en || '')) }))
    .filter((c) => c.blocks.some((b) => b.type === 'p'));
  const marked = all.map((c, i) => ({ ...c, isCut: isPartial && i === all.length - 1 }));
  // Kapak yazısı ve içindekiler atlanır; geriye bir şey kalmıyorsa (çok kısa eser) olduğu gibi gösterilir
  const real = marked.filter((c) => proseOf(c.blocks) >= MIN_PROSE);
  return (real.length ? real : marked).slice(0, PREVIEW_CHAPTERS).map(clip);
}
