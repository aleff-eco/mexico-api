import { Router } from 'express';
import { sql } from '../db.js';
import { normalize } from '../lib/normalize.js';
import { HttpError, integer, paginate } from '../http.js';

const router = Router();
const MAX_PER_PAGE = 500;

const ESTADOS = 'SELECT id, nombre, min_lng, min_lat, max_lng, max_lat FROM estados';
const MUNICIPIOS = `
  SELECT m.id, m.nombre, m.id / 1000 AS estado_id,
    (SELECT nombre FROM estados WHERE id = m.id / 1000) AS estado
  FROM municipios m`;
const CIUDADES = `
  SELECT c.id, c.nombre, c.estado_id,
    (SELECT nombre FROM estados WHERE id = c.estado_id) AS estado
  FROM ciudades c`;
const ASENTAMIENTO = `
  SELECT a.id, a.nombre, printf('%05d', a.cp) AS cp,
    (SELECT nombre FROM tipos WHERE id = a.tipo_id) AS tipo,
    (SELECT nombre FROM zonas WHERE id = a.zona_id) AS zona,
    a.ciudad_id, (SELECT nombre FROM ciudades WHERE id = a.ciudad_id) AS ciudad,
    a.id / 100000 AS municipio_id, (SELECT nombre FROM municipios WHERE id = a.id / 100000) AS municipio,
    a.id / 100000000 AS estado_id, (SELECT nombre FROM estados WHERE id = a.id / 100000000) AS estado`;

const ref = (id, nombre) => (id === null ? null : { id, nombre });
const toEstado = (r) => ({ id: r.id, nombre: r.nombre, bbox: [r.min_lng, r.min_lat, r.max_lng, r.max_lat] });
const toLugar = (r) => ({ id: r.id, nombre: r.nombre, estado: ref(r.estado_id, r.estado) });
const toAsentamiento = (r) => ({
  id: r.id,
  nombre: r.nombre,
  cp: r.cp,
  tipo: r.tipo,
  zona: r.zona,
  ciudad: ref(r.ciudad_id, r.ciudad),
  municipio: ref(r.municipio_id, r.municipio),
  estado: ref(r.estado_id, r.estado),
});

const like = (column) => (q) => [`${column} LIKE ?`, `%${q}%`];
const range = (column, size) => (id) => [`${column} BETWEEN ? AND ?`, id * size, id * size + size - 1];

function filters(query, rules) {
  const where = [];
  const params = [];
  for (const [name, rule] of Object.entries(rules)) {
    if (query[name] === undefined) continue;
    let value;
    if (name === 'q') {
      value = normalize(String(query.q));
      if (value.length < 3) throw new HttpError(400, 'La búsqueda (q) debe tener al menos 3 caracteres.');
    } else {
      value = integer(query[name], name);
    }
    const [clause, ...values] = rule(value);
    where.push(clause);
    params.push(...values);
  }
  return { where, params };
}

function found(row, message) {
  if (!row) throw new HttpError(404, message);
  return row;
}

const meta = Object.fromEntries(sql('SELECT clave, valor FROM meta').raw().all());
export const catalogo = {
  esquema: Number(meta.esquema),
  fecha: meta.fecha,
  hash: meta.hash,
  generado: meta.generado,
  registros: sql(`
    SELECT (SELECT count(*) FROM estados) AS estados,
      (SELECT count(*) FROM municipios) AS municipios,
      (SELECT count(*) FROM ciudades) AS ciudades,
      (SELECT count(*) FROM asentamientos) AS asentamientos,
      (SELECT count(DISTINCT cp) FROM asentamientos) AS codigos_postales`).get(),
};

router.get('/catalogo', (req, res) => {
  res.set('Cache-Control', 'no-cache').json(catalogo);
});

export function codigoPostal(cp) {
  const rows = sql(`${ASENTAMIENTO} FROM asentamientos a WHERE a.cp = ? ORDER BY a.nombre_norm, a.id`).all(cp);
  if (!rows.length) return null;
  const [first] = rows;
  return {
    cp: first.cp,
    estado: ref(first.estado_id, first.estado),
    municipio: ref(first.municipio_id, first.municipio),
    asentamientos: rows.map((r) => ({
      id: r.id,
      nombre: r.nombre,
      tipo: r.tipo,
      zona: r.zona,
      ciudad: ref(r.ciudad_id, r.ciudad),
    })),
  };
}

router.get('/cp/:cp', (req, res) => {
  const { cp } = req.params;
  if (!/^\d{4,5}$/.test(cp)) throw new HttpError(400, 'El código postal debe tener 4 o 5 dígitos.');
  res.json(found(codigoPostal(Number(cp)), 'Código postal no encontrado.'));
});

router.get('/estados', (req, res) => {
  const { where, params } = filters(req.query, { q: like('nombre_norm') });
  res.json(paginate({
    select: ESTADOS, from: 'estados', where, params, order: 'nombre_norm',
    query: req.query, max: MAX_PER_PAGE, map: toEstado,
  }));
});

router.get('/estados/:id', (req, res) => {
  const row = sql(`${ESTADOS} WHERE id = ?`).get(integer(req.params.id, 'id'));
  res.json(toEstado(found(row, 'Estado no encontrado.')));
});

router.get('/municipios', (req, res) => {
  const { where, params } = filters(req.query, { q: like('m.nombre_norm'), estado: range('m.id', 1000) });
  res.json(paginate({
    select: MUNICIPIOS, from: 'municipios m', where, params, order: 'm.nombre_norm, m.id',
    query: req.query, max: MAX_PER_PAGE, map: toLugar,
  }));
});

router.get('/municipios/:id', (req, res) => {
  const row = sql(`${MUNICIPIOS} WHERE m.id = ?`).get(integer(req.params.id, 'id'));
  res.json(toLugar(found(row, 'Municipio no encontrado.')));
});

router.get('/ciudades', (req, res) => {
  const { where, params } = filters(req.query, { q: like('c.nombre_norm'), estado: (estado) => ['c.estado_id = ?', estado] });
  res.json(paginate({
    select: CIUDADES, from: 'ciudades c', where, params, order: 'c.nombre_norm, c.id',
    query: req.query, max: MAX_PER_PAGE, map: toLugar,
  }));
});

router.get('/ciudades/:id', (req, res) => {
  const row = sql(`${CIUDADES} WHERE c.id = ?`).get(integer(req.params.id, 'id'));
  res.json(toLugar(found(row, 'Ciudad no encontrada.')));
});

router.get('/asentamientos', (req, res) => {
  const search = req.query.q !== undefined;
  const id = search ? 'f.rowid' : 'a.id';
  const { where, params } = filters(req.query, {
    q: (q) => ['asentamientos_fts MATCH ?', `"${q}"`],
    estado: range(id, 100000000),
    municipio: range(id, 100000),
    ciudad: (ciudad) => ['a.ciudad_id = ?', ciudad],
  });
  const from = search ? 'asentamientos_fts f JOIN asentamientos a ON a.id = f.rowid' : 'asentamientos a';
  res.json(paginate({
    select: `${ASENTAMIENTO} FROM ${from}`,
    from: search && req.query.ciudad === undefined ? 'asentamientos_fts f' : from,
    where, params, order: id, query: req.query, max: MAX_PER_PAGE, map: toAsentamiento,
  }));
});

router.get('/asentamientos/:id', (req, res) => {
  const row = sql(`${ASENTAMIENTO} FROM asentamientos a WHERE a.id = ?`).get(integer(req.params.id, 'id'));
  res.json(toAsentamiento(found(row, 'Asentamiento no encontrado.')));
});

router.use((req, res, next) => {
  next(new HttpError(404, 'Ruta no encontrada.'));
});

export default router;
