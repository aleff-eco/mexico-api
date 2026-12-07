const plain = (text) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

function flash(button, text, done) {
  const label = button.querySelector('span');
  const icon = button.querySelector('use');
  button.dataset.label ??= label.textContent;
  clearTimeout(Number(button.dataset.timer));
  label.textContent = text;
  if (done) {
    icon?.setAttribute('href', '#i-check');
    button.classList.add('copied');
  }
  button.dataset.timer = setTimeout(() => {
    label.textContent = button.dataset.label;
    icon?.setAttribute('href', '#i-copy');
    button.classList.remove('copied');
  }, 1600);
}

document.addEventListener('click', async (event) => {
  const button = event.target.closest('.copy');
  if (!button?.dataset.copy) return;
  try {
    await navigator.clipboard.writeText(button.dataset.copy);
    flash(button, 'Copiado', true);
  } catch {
    flash(button, 'No se pudo copiar', false);
  }
});

const share = document.querySelector('[data-compartir]');
if (share && navigator.share) {
  share.hidden = false;
  share.addEventListener('click', () => {
    navigator.share({ title: document.title, url: location.href }).catch(() => {});
  });
}

for (const input of document.querySelectorAll('[data-filtro]')) {
  const list = document.getElementById(input.dataset.filtro);
  const empty = document.getElementById(`${input.dataset.filtro}-vacio`);
  const rows = [...list.children];
  input.closest('label').hidden = false;
  input.addEventListener('input', () => {
    const query = plain(input.value);
    let visible = 0;
    for (const row of rows) {
      row.hidden = Boolean(query) && !row.dataset.texto.includes(query);
      if (!row.hidden) visible += 1;
    }
    empty.hidden = visible > 0;
  });
}
