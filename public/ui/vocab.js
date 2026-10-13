// Kelimeler sekmesi: kaydedilen kelimeler (cümlesiyle) ve Leitner usulü tekrar kartları.
import * as ann from '../lib/annotations.js';
import { getTargetLang } from '../lib/i18n.js';

const el = (tag, props = {}) => Object.assign(document.createElement(tag), props);
const SESSION_LIMIT = 20;

// Cümlede kelimeyi kalın göster (innerHTML kullanmadan)
function sentenceWithTerm(sentence, term) {
  const p = el('p', { className: 'vc-sentence' });
  const i = term ? sentence.toLocaleLowerCase('tr').indexOf(term.toLocaleLowerCase('tr')) : -1;
  if (i < 0) {
    p.textContent = sentence;
    return p;
  }
  p.append(sentence.slice(0, i), el('strong', { textContent: sentence.slice(i, i + term.length) }), sentence.slice(i + term.length));
  return p;
}

const boxDots = (box) => '●'.repeat(box || 1) + '○'.repeat(ann.LEITNER_DAYS.length - (box || 1));

// deps: { openChapterAt, toast }
export function createVocab(root, deps) {
  let session = null; // { queue, index, revealed, known, again }

  function card(v) {
    const li = el('li', { className: 'vc-item' });
    const head = el('div', { className: 'vc-head' });
    head.append(el('span', { className: 'vc-term', textContent: v.term }), el('span', { className: 'vc-box', title: 'Öğrenme kutusu', textContent: boxDots(v.box) }));
    if (ann.itemLang(v) !== getTargetLang()) head.append(el('span', { className: 'item-lang', textContent: ann.itemLang(v) }));
    li.append(head);
    if (v.sentenceTr) li.append(sentenceWithTerm(v.sentenceTr, v.term));
    const note = el('textarea', { className: 'vc-note', rows: 1, placeholder: 'Anlamı ya da not…', value: v.note || '' });
    note.addEventListener('change', async () => {
      await ann.saveVocab({ id: v.id, note: note.value.trim() });
      deps.toast('Not kaydedildi');
    });
    li.append(note);
    const meta = el('div', { className: 'nb-meta' });
    meta.append(el('span', { textContent: [v.novelTitle, v.chapterTitleTr].filter(Boolean).join(' · ') }));
    if (v.chapterUrl && Number.isInteger(v.bi)) {
      const go = el('button', { type: 'button', className: 'tool', textContent: 'Git' });
      go.addEventListener('click', () => deps.openChapterAt(v.chapterUrl, v.bi));
      meta.append(go);
    }
    const del = el('button', { type: 'button', className: 'tool', textContent: 'Sil' });
    del.addEventListener('click', async () => {
      if (!del.classList.contains('confirm')) {
        del.classList.add('confirm');
        del.textContent = 'Emin misin?';
        return;
      }
      await ann.deleteVocab(v.id);
      render();
    });
    meta.append(del);
    li.append(meta);
    return li;
  }

  function reviewView() {
    const { queue, index, revealed } = session;
    const wrap = el('div', { className: 'vc-review' });
    if (index >= queue.length) {
      wrap.append(
        el('h2', { className: 'vc-done', textContent: 'Tekrar bitti' }),
        el('p', { className: 'home-sub', textContent: `${session.known} biliyordun, ${session.again} kelime yarın tekrar gelecek.` }),
      );
      const back = el('button', { type: 'button', className: 'btn btn-primary', textContent: 'Listeye dön' });
      back.addEventListener('click', () => {
        session = null;
        render();
      });
      wrap.append(back);
      return wrap;
    }
    const v = queue[index];
    wrap.append(el('p', { className: 'vc-progress', textContent: `${index + 1} / ${queue.length}` }));
    const face = el('div', { className: 'vc-card' });
    face.append(el('p', { className: 'vc-term vc-big', textContent: v.term }));
    if (v.sentenceTr) face.append(sentenceWithTerm(v.sentenceTr, v.term));
    if (revealed) {
      if (v.note) face.append(el('p', { className: 'vc-answer', textContent: v.note }));
      if (v.paragraphEn) face.append(el('p', { className: 'vc-en', lang: 'en', textContent: v.paragraphEn }));
    }
    wrap.append(face);
    const actions = el('div', { className: 'toc-actions' });
    if (!revealed) {
      const show = el('button', { type: 'button', className: 'btn btn-primary', textContent: 'Göster' });
      show.addEventListener('click', () => {
        session.revealed = true;
        render();
      });
      actions.append(show);
    } else {
      const again = el('button', { type: 'button', className: 'btn btn-ghost', textContent: 'Tekrar et' });
      const knew = el('button', { type: 'button', className: 'btn btn-primary', textContent: 'Biliyorum' });
      const answer = async (ok) => {
        await ann.replaceVocab(ann.reviewCard(v, ok));
        session = { ...session, index: index + 1, revealed: false, known: session.known + (ok ? 1 : 0), again: session.again + (ok ? 0 : 1) };
        render();
      };
      again.addEventListener('click', () => answer(false));
      knew.addEventListener('click', () => answer(true));
      actions.append(again, knew);
    }
    const quit = el('button', { type: 'button', className: 'btn btn-ghost', textContent: 'Bitir' });
    quit.addEventListener('click', () => {
      session = null;
      render();
    });
    actions.append(quit);
    wrap.append(actions);
    return wrap;
  }

  async function render() {
    const all = await ann.getVocab();
    const due = ann.dueCards(all, ann.dayKey(), SESSION_LIMIT);
    const head = el('div', { className: 'library-head' });
    head.append(el('h1', { className: 'home-title', textContent: 'Kelimeler' }));
    if (session) {
      root.replaceChildren(head, reviewView());
      return;
    }
    const mastered = all.filter((v) => (v.box || 1) >= ann.LEITNER_DAYS.length).length;
    head.append(el('p', {
      className: 'home-sub',
      textContent: all.length
        ? `${all.length} kelime · ${mastered} öğrenildi · bugün ${due.length} tekrar`
        : 'Okurken bir kelimeyi seçip “Kelime”ye dokun. Çeviride değiştirdiğin ifadeler de cümleleriyle buraya eklenir.',
    }));
    const nodes = [head];
    if (due.length) {
      const start = el('button', { type: 'button', className: 'btn btn-primary vc-start', textContent: `Tekrar et (${due.length})` });
      start.addEventListener('click', () => {
        session = { queue: due, index: 0, revealed: false, known: 0, again: 0 };
        render();
      });
      nodes.push(start);
    } else if (all.length) {
      nodes.push(el('p', { className: 'form-note', textContent: 'Bugün tekrar edilecek kelime yok. Bildiğin kelimeler giderek daha seyrek sorulur (1, 2, 4, 8, 16 gün).' }));
    }
    const ul = el('ul', { className: 'nb-list' });
    ul.append(...all.map(card));
    nodes.push(ul);
    root.replaceChildren(...nodes);
  }

  return { render };
}
