// Bir elemanın metnindeki [from, to) karakter aralığı (vurgu, italik ve sözlük işaretleri metni düğümlere böler)
export function textRange(root, from, to) {
  const range = document.createRange();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let pos = 0;
  let started = false;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const end = pos + node.data.length;
    if (!started && from < end) {
      range.setStart(node, from - pos);
      started = true;
    }
    if (started && to <= end) {
      range.setEnd(node, to - pos);
      return range;
    }
    pos = end;
  }
  return null;
}

// Metnin yapısını değiştirmeden işaretler (::highlight(ad)); eski WebView'da işaret görünmez
export function paintRanges(name, ranges) {
  if (!globalThis.CSS?.highlights) return;
  if (ranges.length) CSS.highlights.set(name, new Highlight(...ranges));
  else CSS.highlights.delete(name);
}
