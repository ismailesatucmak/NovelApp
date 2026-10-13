// Uygulamanın kendi onay kutusu (telefonun "CANCEL / OK" kutusu yerine Türkçe, tema uyumlu).
// askConfirm({ title, message, ok, cancel, danger }) → Promise<boolean>
const el = (tag, props = {}) => Object.assign(document.createElement(tag), props);

let dialog = null;

function create() {
  dialog = el('dialog', { className: 'dialog confirm-dialog' });
  dialog.innerHTML = `
    <div class="dialog-body">
      <h2 class="confirm-title"></h2>
      <p class="confirm-text"></p>
      <div class="dialog-actions">
        <span class="spacer"></span>
        <button type="button" class="btn btn-ghost" data-answer="no"></button>
        <button type="button" class="btn btn-primary" data-answer="yes"></button>
      </div>
    </div>`;
  document.body.append(dialog);
}

export function askConfirm({ title = '', message, ok = 'Evet', cancel = 'Vazgeç', danger = false }) {
  if (!dialog) create();
  if (dialog.open) dialog.close('no');
  const heading = dialog.querySelector('.confirm-title');
  heading.textContent = title;
  heading.hidden = !title;
  dialog.querySelector('.confirm-text').textContent = message;
  const yes = dialog.querySelector('[data-answer="yes"]');
  const no = dialog.querySelector('[data-answer="no"]');
  yes.textContent = ok;
  no.textContent = cancel;
  yes.className = `btn ${danger ? 'btn-danger' : 'btn-primary'}`;
  return new Promise((resolve) => {
    const answer = (value) => {
      yes.onclick = null;
      no.onclick = null;
      dialog.onclose = null;
      if (dialog.open) dialog.close();
      resolve(value);
    };
    yes.onclick = () => answer(true);
    no.onclick = () => answer(false);
    // Esc / geri tuşu / dışarıya kapatma = vazgeç
    dialog.onclose = () => answer(false);
    dialog.showModal();
    no.focus();
  });
}
