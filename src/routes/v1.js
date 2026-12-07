import { Router } from 'express';
import { sql } from '../db.js';
import { normalize } from '../lib/normalize.js';
import { HttpError, paginate } from '../http.js';

const router = Router();
const MAX_PER_PAGE = 200;

router.use((req, res, next) => {
  res.set({ Deprecation: '@1796515200', Link: '</docs>; rel="deprecation"' });
  next();
});

const COLUMNS = `
  SELECT printf('%05d', a.cp) AS d_codigo,
    (SELECT nombre FROM estados WHERE id = a.id / 100000000) AS d_estado,
    ifnull((SELECT nombre FROM ciudades WHERE id = a.ciudad_id), '') AS d_ciudad,
    (SELECT nombre FROM municipios WHERE id = a.id / 100000) AS D_mnpio,
    a.nombre AS d_asenta,
    (SELECT nombre FROM tipos WHERE id = a.tipo_id) AS d_tipo_asenta`;

const searches = {
  estado: {
    from: 'estados x JOIN asentamientos a ON a.id BETWEEN x.id * 100000000 AND x.id * 100000000 + 99999999',
    where: 'x.nombre_norm LIKE ?',
    order: 'x.id, a.id',
  },
  municipio: {
    from: 'municipios x JOIN asentamientos a ON a.id BETWEEN x.id * 100000 AND x.id * 100000 + 99999',
    where: 'x.nombre_norm LIKE ?',
    order: 'x.id, a.id',
  },
  ciudad: {
    from: 'ciudades x JOIN asentamientos a ON a.ciudad_id = x.id',
    where: 'x.nombre_norm LIKE ?',
    order: 'x.id, a.id',
  },
  colonia: {
    from: 'asentamientos_fts f JOIN asentamientos a ON a.id = f.rowid',
    where: 'asentamientos_fts MATCH ?',
    order: 'f.rowid',
  },
};

const lists = {
  municipio: {
    from: 'municipios x JOIN asentamientos a ON a.id = (SELECT min(id) FROM asentamientos WHERE id BETWEEN x.id * 100000 AND x.id * 100000 + 99999)',
    order: 'x.nombre_norm, x.id',
  },
  ciudad: {
    from: 'ciudades x JOIN asentamientos a ON a.id = (SELECT min(id) FROM asentamientos WHERE ciudad_id = x.id)',
    order: 'x.nombre_norm, x.id',
  },
  colonia: { from: 'asentamientos a', order: 'a.id' },
};

function term(raw) {
  const value = normalize(raw);
  if (value.length < 4) throw new HttpError(400, 'La búsqueda debe tener al menos 4 caracteres.');
  return value;
}

router.get('/', (req, res) => {
  res.json({ message: 'Mexico API Activa' });
});

router.get('/codigo-postal/:cp', (req, res) => {
  const cp = req.params.cp.trim();
  if (!/^\d{5}$/.test(cp)) throw new HttpError(400, 'El código postal debe tener exactamente 5 dígitos numéricos.');
  const data = sql(`${COLUMNS} FROM asentamientos a WHERE a.cp = ? ORDER BY a.id`).all(Number(cp));
  res.json({ meta: { page: 1, per_page: data.length, total: data.length, total_pages: 1 }, data });
});

router.get('/estado', (req, res) => {
  res.json(paginate({
    select: `SELECT e.nombre AS d_estado,
      (SELECT printf('%05d', cp) FROM asentamientos WHERE id >= e.id * 100000000 ORDER BY id LIMIT 1) AS d_codigo
      FROM estados e`,
    from: 'estados e',
    order: 'e.nombre_norm',
    query: req.query,
    max: MAX_PER_PAGE,
  }));
});

for (const [name, list] of Object.entries(lists)) {
  router.get(`/${name}`, (req, res) => {
    res.json(paginate({
      select: `${COLUMNS} FROM ${list.from}`,
      from: list.from,
      order: list.order,
      query: req.query,
      max: MAX_PER_PAGE,
    }));
  });
}

for (const [name, search] of Object.entries(searches)) {
  router.get(`/${name}/:query`, (req, res) => {
    const value = term(req.params.query);
    const result = paginate({
      select: `${COLUMNS} FROM ${search.from}`,
      from: search.from,
      where: [search.where],
      params: [name === 'colonia' ? `"${value}"` : `%${value}%`],
      order: search.order,
      query: req.query,
      max: MAX_PER_PAGE,
    });
    if (!result.meta.total) throw new HttpError(404, 'No se encontraron resultados para la búsqueda.');
    res.json(result);
  });
}

router.get('/bbox/:estado', (req, res) => {
  const value = term(req.params.estado).replaceAll(' ', '');
  const row = sql(`
    SELECT nombre AS estado, min_lat, max_lat, min_lng, max_lng FROM estados
    WHERE replace(nombre_norm, ' ', '') LIKE ?
    ORDER BY replace(nombre_norm, ' ', '') = ? DESC, id
    LIMIT 1`).get(`%${value}%`, value);
  if (!row) throw new HttpError(404, 'Estado no encontrado.');
  res.json({ bbox: row });
});

export default router;
