import { sql } from './db.js';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function integer(value, name) {
  if (!/^\d{1,10}$/.test(value ?? '')) throw new HttpError(400, `${name} debe ser un número entero positivo.`);
  return Number(value);
}

export function pagination(query, max) {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const perPage = Math.min(max, Math.max(1, Number.parseInt(query.per_page, 10) || 50));
  if (!Number.isSafeInteger(page * perPage)) throw new HttpError(400, 'page está fuera de rango.');
  return { page, perPage };
}

export function paginate({ select, from, where = [], params = [], order, query, max, map = (row) => row }) {
  const { page, perPage } = pagination(query, max);
  const filter = where.length ? ` WHERE ${where.join(' AND ')}` : '';
  const total = sql(`SELECT count(*) AS total FROM ${from}${filter}`).get(...params).total;
  const rows = total
    ? sql(`${select}${filter} ORDER BY ${order} LIMIT ? OFFSET ?`).all(...params, perPage, (page - 1) * perPage)
    : [];
  return {
    meta: { page, per_page: perPage, total, total_pages: Math.ceil(total / perPage) },
    data: rows.map(map),
  };
}
