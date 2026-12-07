const $ = (id) => document.getElementById(id);
const input = $('cp');
const box = $('digits');
const digits = [...box.querySelectorAll('.digit')];
const ficha = $('resultado');
const fields = Object.fromEntries([...ficha.querySelectorAll('[data-campo]')].map((node) => [node.dataset.campo, node]));
const picker = $('colonias');
const list = $('colonia');
const copyId = $('copiar-id');
const status = $('estado-consulta');
const helper = $('cp-ayuda');
const hint = helper.textContent;
const json = $('json');
const numbers = new Intl.NumberFormat('es-MX');
const longDate = new Intl.DateTimeFormat('es-MX', { dateStyle: 'long', timeZone: 'UTC' });
let controller;
let current;

function h(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

const pad = (value, size) => String(value).padStart(size, '0');

function paintDigits() {
  const { value } = input;
  digits.forEach((digit, i) => {
    digit.textContent = value[i] ?? '';
    digit.classList.toggle('active', i === Math.min(value.length, digits.length - 1));
  });
}

function clear(message) {
  for (const node of Object.values(fields)) node.textContent = '—';
  picker.hidden = true;
  copyId.hidden = true;
  json.hidden = true;
  json.open = false;
  ficha.classList.remove('llena');
  status.textContent = 'Escribe un código postal para llenar la ficha.';
  helper.textContent = message ?? hint;
  helper.classList.toggle('error', Boolean(message));
}

function reset() {
  box.classList.remove('invalid');
  clear();
}

function fail(message) {
  box.classList.add('invalid');
  clear(message);
}

function paintId(asentamiento) {
  const { id } = asentamiento;
  const estado = Math.floor(id / 100000000);
  const municipio = Math.floor(id / 100000);
  const parts = { estado: String(estado), municipio: pad(municipio % 1000, 3), asentamiento: pad(id % 100000, 5) };
  for (const [key, value] of Object.entries(parts)) {
    document.querySelector(`[data-id="${key}"]`).replaceChildren(...[...value].map((char) => h('span', { className: 'caja' }, char)));
  }
  document.querySelectorAll('[data-id="completo"]').forEach((node) => (node.textContent = id));
  document.querySelector('[data-id="municipio-completo"]').textContent = municipio;
  document.querySelector('[data-id="estado-completo"]').textContent = estado;
  document.querySelector('[data-nombre="estado"]').textContent = current.estado.nombre;
  document.querySelector('[data-nombre="municipio"]').textContent = current.municipio.nombre;
  document.querySelector('[data-nombre="asentamiento"]').textContent = asentamiento.nombre;
  $('id-figura').setAttribute(
    'aria-label',
    `ID ${id}: estado ${parts.estado}, municipio ${parts.municipio}, asentamiento ${parts.asentamiento}`,
  );
}

function select(asentamiento) {
  fields.colonia.textContent = asentamiento.nombre;
  fields.tipo.textContent = asentamiento.tipo;
  fields.zona.textContent = asentamiento.zona;
  fields.ciudad.textContent = asentamiento.ciudad?.nombre ?? 'Sin ciudad registrada';
  fields.id.textContent = asentamiento.id;
  copyId.dataset.copy = asentamiento.id;
  copyId.hidden = false;
  paintId(asentamiento);
}

function show(cp, ms) {
  current = cp;
  const [first] = cp.asentamientos;
  fields.cp.textContent = cp.cp;
  fields.municipio.textContent = cp.municipio.nombre;
  fields.estado.textContent = cp.estado.nombre;
  picker.hidden = cp.asentamientos.length < 2;
  if (!picker.hidden) {
    $('colonias-label').textContent = `${cp.asentamientos.length} colonias con este código postal`;
    list.replaceChildren(...cp.asentamientos.map((a) => new Option(a.nombre, a.id)));
  }
  select(first);
  json.querySelector('code').textContent = JSON.stringify(cp, null, 2);
  json.hidden = false;
  helper.textContent = hint;
  helper.classList.remove('error');
  status.replaceChildren(
    h('span', { className: 'visually-hidden' }, `${first.nombre}, ${cp.municipio.nombre}, ${cp.estado.nombre}. `),
    'Respondió en ',
    h('strong', {}, `${ms} ms`),
  );
  ficha.classList.remove('llena');
  void ficha.offsetWidth;
  ficha.classList.add('llena');
}

async function lookup(cp) {
  controller?.abort();
  controller = new AbortController();
  const started = performance.now();
  try {
    const res = await fetch(`/api/v2/cp/${cp}`, { signal: controller.signal });
    const body = await res.json();
    const ms = Math.round(performance.now() - started);
    if (res.status === 404) return fail(`No existe el código postal ${cp}. Revisa los cinco dígitos o prueba con otro.`);
    if (!res.ok) return fail(body.message ?? 'La API no respondió. Inténtalo de nuevo.');
    box.classList.remove('invalid');
    show(body, ms);
  } catch (error) {
    if (error.name !== 'AbortError') fail('No se pudo consultar la API. Revisa tu conexión e inténtalo de nuevo.');
  }
}

document.getElementById('anio').textContent = new Date().getFullYear();

function search() {
  input.value = input.value.replace(/\D/g, '').slice(0, 5);
  paintDigits();
  const url = new URL(location.href);
  if (input.value.length === 5) {
    url.searchParams.set('cp', input.value);
    lookup(input.value);
  } else {
    url.searchParams.delete('cp');
    controller?.abort();
    reset();
  }
  history.replaceState(null, '', url);
}

input.addEventListener('input', search);
input.addEventListener('focus', paintDigits);
list.addEventListener('change', () => select(current.asentamientos[list.selectedIndex]));

document.addEventListener('click', async (event) => {
  const chip = event.target.closest('[data-cp]');
  if (chip) {
    input.value = chip.dataset.cp;
    input.focus();
    search();
    return;
  }

  const button = event.target.closest('.copy');
  if (!button) return;
  const label = button.querySelector('span');
  const icon = button.querySelector('use');
  button.dataset.label ??= label.textContent;
  clearTimeout(Number(button.dataset.timer));
  try {
    await navigator.clipboard.writeText(button.dataset.copy);
    label.textContent = 'Copiado';
    icon.setAttribute('href', '#i-check');
    button.classList.add('copied');
  } catch {
    label.textContent = 'No se pudo copiar';
  }
  button.dataset.timer = setTimeout(() => {
    label.textContent = button.dataset.label;
    icon.setAttribute('href', '#i-copy');
    button.classList.remove('copied');
  }, 1600);
});

fetch('/api/v2/catalogo', { cache: 'no-cache' })
  .then((res) => res.json())
  .then((catalogo) => {
    const fecha = longDate.format(new Date(catalogo.fecha));
    $('fuente').textContent =
      `Catálogo de SEPOMEX del ${fecha}: ${numbers.format(catalogo.registros.asentamientos)} asentamientos ` +
      `en ${numbers.format(catalogo.registros.codigos_postales)} códigos postales.`;
    $('hash').textContent = catalogo.hash;
    $('copiar-hash').dataset.copy = catalogo.hash;
    $('copiar-hash').hidden = false;
    $('catalogo').textContent = `SHA-256 del catálogo del ${fecha}`;
  })
  .catch(() => {
    $('fuente').textContent = 'No se pudo consultar la versión del catálogo.';
    $('hash').textContent = 'No se pudo consultar /api/v2/catalogo.';
  });

const initial = new URLSearchParams(location.search).get('cp');
if (initial) {
  input.value = initial;
  search();
} else {
  paintDigits();
}
