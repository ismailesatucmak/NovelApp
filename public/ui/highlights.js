// Metin seçimi, vurgular ve notlar (okuyucu içinde).
// Seçim, çubuk gösterildiği anda yakalanır: telefonda bir düğmeye dokunmak seçimi silebilir.
import * as ann from '../lib/annotations.js';

const $ = (sel) => document.querySelector(sel);
const MAX_SELECTION = 200;
const MAX_HIGHLIGHT = 1000;
const MAX_LOOKUP_WORDS = 4;
const EDGE_CHAR = /[\s"“”'‘’.,;:!?…()「」『』-]/; // seçimin başından/sonundan atılan karakterler

// Paragraf içindeki metin düğümleri (vurgu ve sözlük işaretlerinin içindekiler dahil)
function textNodes(root) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) nodes.push(n);
  return nodes;
}

// Bir DOM noktasının paragraf metnindeki karakter konumu
function offsetIn(root, node, offset) {
  let total = 0;
  for (const t of textNodes(root)) {
    if (t === node) return total + offset;
    total += t.data.length;
  }
  // Nokta bir eleman içindeyse (ör. paragrafın sonu) çocuk sayısına göre hesapla
  const range = document.createRange();
  range.setStart(root, 0);
  range.setEnd(node, offset);
  return range.toString().length;
}

// [start, end) aralığını make() ile üretilen elemanla sarar; aralık birden çok metin düğümüne yayılabilir
export function wrapRange(root, start, end, make) {
  let pos = 0;
  for (const node of textNodes(root)) {
    const len = node.data.length;
    const s = Math.max(start, pos);
    const e = Math.min(end, pos + len);
    if (s < e) {
      let target = node;
      if (s > pos) target = target.splitText(s - pos);
      if (e < pos + len) target.splitText(e - s);
      const mark = make();
      target.parentNode.insertBefore(mark, target);
      mark.append(target);
    }
    pos += len;
  }
}

// ctx: { state, toast, rerenderChapter, openGlossary, lookUp, readFrom, stopAutoScroll, onVocabChanged }
export function createHighlights(ctx) {
  const { state } = ctx;
  const partsByPara = new WeakMap(); // paragraf → applyGlossary parçaları (ham↔ekran konum dönüşümü için)
  let located = {};
  let pending = null;
  let pressed = null; // düğmeye basıldığı andaki seçim (uzun basışta seçim silinse de kullanılır)
  let editing = null; // { hl } ya da { draft }
  let color = 'yellow';

  // ---------- Çizim ----------
  // Açık bölümün vurguları, paragraftaki yerleriyle (bölüm ya da vurgular değişene kadar bir kez hesaplanır)
  function locatedHighlights() {
    const { chapter, highlights } = state;
    if (located.chapter !== chapter || located.highlights !== highlights) {
      const lang = state.prefs.targetLang;
      const items = (highlights || []).filter((h) => h.chapterUrl === chapter?.url && ann.itemLang(h) === lang)
        .map((hl) => ({ hl, at: ann.locateHighlight(chapter.blocks, hl) }));
      located = { chapter, highlights, items: items.filter((x) => x.at) }; // bulunamayan sadece Defter'de kalır
    }
    return located.items;
  }

  function decorate(para, bi, parts) {
    partsByPara.set(para, parts);
    for (const { hl, at } of locatedHighlights()) {
      if (at.bi !== bi) continue;
      const start = ann.rawToRendered(parts, at.start, 'start');
      const end = ann.rawToRendered(parts, at.end, 'end');
      wrapRange(para, start, end, () => {
        const mark = document.createElement('mark');
        mark.className = `hl hl-${hl.color}${hl.note ? ' has-note' : ''}`;
        mark.dataset.hl = hl.id;
        if (hl.note) mark.title = hl.note;
        return mark;
      });
    }
  }

  // ---------- Seçim ----------
  function capture(sel) {
    const range = sel.getRangeAt(0);
    const startEl = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
    const para = startEl?.closest('#reader .para[data-bi]');
    const text = sel.toString().replace(/\s+/g, ' ').trim();
    if (!para) {
      const original = startEl?.closest('#reader .para-en[data-of]'); // paragrafın aslı: anlamına bakılabilir
      if (!original) return { text, bi: null }; // başlık vb.
      const at = offsetIn(original, range.startContainer, range.startOffset);
      return { text, bi: null, originalOf: Number(original.dataset.of), sentence: ann.sentenceAround(original.textContent, at, at + text.length) };
    }
    const bi = Number(para.dataset.bi);
    const block = state.chapter.blocks[bi];
    const parts = partsByPara.get(para) || [{ text: para.textContent }];
    const rendered = parts.map((p) => p.text).join('');
    let rStart = offsetIn(para, range.startContainer, range.startOffset);
    // Seçim başka paragrafa taşıyorsa bu paragrafın sonunda kes
    const clamped = !para.contains(range.endContainer);
    let rEnd = clamped ? rendered.length : offsetIn(para, range.endContainer, range.endOffset);
    // Baştaki/sondaki boşluk ve noktalamayı at
    while (rStart < rEnd && EDGE_CHAR.test(rendered[rStart])) rStart++;
    while (rEnd > rStart && EDGE_CHAR.test(rendered[rEnd - 1])) rEnd--;
    if (rEnd <= rStart) return null;
    const raw = block.tr || block.en;
    const start = ann.renderedToRaw(parts, rStart, 'start');
    const end = ann.renderedToRaw(parts, rEnd, 'end');
    return {
      text: rendered.slice(rStart, rEnd),
      bi,
      rStart,
      start,
      end,
      quote: raw.slice(start, end),
      sentence: ann.sentenceAround(rendered, rStart, rEnd),
      paragraphEn: block.en,
      clamped,
    };
  }

  function hideBar() {
    pending = null;
    $('#selectionBar').hidden = true;
  }

  function onSelectionChange() {
    if ($('#termDialog').open || $('#hlDialog').open || $('#dicDialog').open) return;
    const sel = document.getSelection();
    const raw = sel ? sel.toString().trim() : '';
    const inReader = sel && sel.rangeCount > 0 && $('#reader').contains(sel.getRangeAt(0).commonAncestorContainer);
    if (!raw || !inReader || !state.chapter) return hideBar();
    const captured = capture(sel);
    if (!captured || !captured.text) return hideBar();
    pending = captured;
    const tooLong = captured.text.length > MAX_SELECTION;
    $('#selectionText').textContent = `“${captured.text.length > 80 ? `${captured.text.slice(0, 80)}…` : captured.text}”`;
    const bar = $('#selectionBar');
    const inPara = captured.bi !== null;
    bar.querySelector('[data-act="highlight"]').disabled = !inPara || captured.text.length > MAX_HIGHLIGHT;
    bar.querySelector('[data-act="note"]').disabled = !inPara || captured.text.length > MAX_HIGHLIGHT;
    bar.querySelector('[data-act="vocab"]').disabled = !inPara || tooLong;
    bar.querySelector('[data-act="glossary"]').disabled = tooLong;
    bar.querySelector('[data-act="meaning"]').disabled = !ann.isLookupText(captured.text, MAX_LOOKUP_WORDS);
    const listen = bar.querySelector('[data-act="listen"]');
    listen.hidden = !ctx.canRead;
    listen.disabled = !inPara;
    bar.hidden = false;
  }

  const chapterFields = () => ({
    chapterUrl: state.chapter.url,
    chapterTitle: state.chapter.title,
    chapterTitleTr: state.chapter.titleTr,
    novelUrl: state.chapter.novel?.url || null,
    novelTitle: state.chapter.novel?.title || null,
  });

  async function reload() {
    state.highlights = await ann.getHighlights();
    ctx.rerenderChapter();
  }

  async function act(action) {
    const p = pending || pressed;
    pressed = null;
    hideBar();
    document.getSelection()?.removeAllRanges();
    if (!p) return;
    if (p.clamped && ['highlight', 'note', 'vocab'].includes(action)) ctx.toast('Seçim paragrafın sonunda kesildi (vurgu tek paragrafta olur)');
    try {
      if (action === 'highlight') {
        await ann.saveHighlight({ ...chapterFields(), bi: p.bi, start: p.start, end: p.end, quote: p.quote, color });
        await reload();
        ctx.toast('Vurgulandı · rengini ya da notunu değiştirmek için üstüne dokun');
      } else if (action === 'note') {
        openDialog({ draft: { ...chapterFields(), bi: p.bi, start: p.start, end: p.end, quote: p.quote, display: p.text } });
      } else if (action === 'vocab') {
        await ann.saveVocab({ ...chapterFields(), term: p.text, sentenceTr: p.sentence, paragraphEn: p.paragraphEn, bi: p.bi });
        ctx.onVocabChanged();
        ctx.toast(`“${p.text}” kelime defterine eklendi`);
      } else if (action === 'meaning') {
        const context = { ...chapterFields(), sentenceTr: p.sentence || '', paragraphEn: p.paragraphEn || '', bi: p.bi ?? p.originalOf ?? null };
        ctx.lookUp({ text: p.text, isOriginal: p.originalOf !== undefined, context });
      } else if (action === 'listen') {
        ctx.readFrom(p.bi, p.rStart);
      } else if (action === 'glossary') {
        const context = p.bi === null ? null : { ...chapterFields(), sentenceTr: p.sentence, paragraphEn: p.paragraphEn, bi: p.bi };
        ctx.openGlossary({ from: p.text, context });
      }
    } catch (err) {
      ctx.toast(err.message);
    }
  }

  // ---------- Vurgu penceresi ----------
  function setColor(c) {
    color = c;
    for (const b of document.querySelectorAll('#hlColors button')) b.setAttribute('aria-checked', String(b.dataset.color === c));
    $('#hlQuote').style.borderLeftColor = `var(--hl-${c})`;
  }

  // hl: kayıtlı vurgu (düzenleme) ya da draft: yeni not
  function openDialog({ hl = null, draft = null }) {
    ctx.stopAutoScroll();
    editing = { hl, draft };
    const src = hl || draft;
    $('#hlTitle').textContent = hl ? 'Vurgu' : 'Not ekle';
    $('#hlQuote').textContent = draft?.display || ctx.glossed(src.quote, src.novelUrl, ann.itemLang(src));
    setColor(hl?.color || color);
    $('#hlNote').value = hl?.note || '';
    $('#hlDelete').hidden = !hl;
    const date = hl ? new Date(hl.createdAt).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
    $('#hlMeta').textContent = hl ? `${ctx.glossed(hl.chapterTitleTr || hl.chapterTitle, hl.novelUrl, ann.itemLang(hl))} · ${date}` : '';
    $('#hlDialog').showModal();
    if (!hl) $('#hlNote').focus();
    // Pencere kapanınca eski düzenleme bir sonraki kayda karışmasın
    $('#hlDialog').addEventListener('close', () => { editing = null; }, { once: true });
  }

  async function saveDialog(e) {
    e.preventDefault();
    const { hl, draft } = editing || {};
    if (!hl && !draft) return $('#hlDialog').close(); // açık bir düzenleme yok
    try {
      await ann.saveHighlight(hl ? { id: hl.id, color, note: $('#hlNote').value.trim() } : { ...draft, color, note: $('#hlNote').value.trim() });
      $('#hlDialog').close();
      await reload();
      ctx.onHighlightsChanged?.();
    } catch (err) {
      ctx.toast(err.message);
    }
  }

  async function deleteFromDialog() {
    const id = editing?.hl?.id;
    $('#hlDialog').close();
    if (!id) return;
    await ann.deleteHighlight(id);
    await reload();
    ctx.onHighlightsChanged?.();
    ctx.toast('Vurgu silindi');
  }

  // ---------- Olaylar ----------
  let selTimer;
  document.addEventListener('selectionchange', () => {
    clearTimeout(selTimer);
    selTimer = setTimeout(onSelectionChange, 250);
  });
  for (const btn of document.querySelectorAll('#selectionBar [data-act]')) {
    // Masaüstünde düğmeye basmak seçimi silmesin
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      pressed = pending;
    });
    btn.addEventListener('click', () => act(btn.dataset.act));
  }
  $('#hlColors').addEventListener('click', (e) => {
    const b = e.target.closest('[data-color]');
    if (b) setColor(b.dataset.color);
  });
  $('#hlForm').addEventListener('submit', saveDialog);
  $('#hlCancel').addEventListener('click', () => $('#hlDialog').close());
  $('#hlDelete').addEventListener('click', deleteFromDialog);
  setColor('yellow');

  return {
    decorate,
    hideBar,
    reload,
    openDialog,
    // Okuyucuda bir vurguya dokunulduysa pencereyi açar ve true döner
    handleTap(target) {
      const mark = target.closest('mark.hl[data-hl]');
      if (!mark) return false;
      const hl = state.highlights.find((h) => h.id === mark.dataset.hl);
      if (hl) openDialog({ hl });
      return Boolean(hl);
    },
  };
}
