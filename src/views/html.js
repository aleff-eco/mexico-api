import { normalize } from '../lib/normalize.js';

const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

class Safe {
  constructor(value) {
    this.value = value;
  }

  toString() {
    return this.value;
  }
}

export const raw = (value) => new Safe(String(value));

export const escape = (value) => String(value).replace(/[&<>"']/g, (char) => ENTITIES[char]);

function render(value) {
  if (value instanceof Safe) return value.value;
  if (Array.isArray(value)) return value.map(render).join('');
  if (value === null || value === undefined || value === false) return '';
  return escape(value);
}

export function html(strings, ...values) {
  return raw(strings.reduce((out, text, i) => out + text + (i < values.length ? render(values[i]) : ''), ''));
}

export const slug = (nombre) => normalize(nombre).replaceAll(' ', '-');

export const pad = (cp) => String(cp).padStart(5, '0');

export const numero = new Intl.NumberFormat('es-MX');

export const fechaLarga = (fecha) =>
  new Intl.DateTimeFormat('es-MX', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(fecha));

export function lista(nombres) {
  if (nombres.length < 2) return nombres.join('');
  return `${nombres.slice(0, -1).join(', ')} y ${nombres.at(-1)}`;
}
