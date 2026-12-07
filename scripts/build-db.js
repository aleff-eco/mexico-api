import Database from 'better-sqlite3';
import { createHash } from 'node:crypto';
import { readFileSync, renameSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { normalize } from '../src/lib/normalize.js';

const root = join(import.meta.dirname, '..');
const isDate = (arg) => /^\d{4}-\d{2}-\d{2}$/.test(arg);
const args = process.argv.slice(2);
const fecha = args.find(isDate);
const source = args.find((arg) => !isDate(arg)) ?? join(root, 'data', 'CPdescarga.txt');
const target = process.env.DB_PATH || join(root, 'data', 'mexico.db');
const bboxes = JSON.parse(readFileSync(join(root, 'data', 'bbox.json'), 'utf8'));

const warn = (message) => console.warn(`Aviso: ${message}`);

function toInt(value, field, line, max = Infinity) {
  if (!/^\d+$/.test(value) || Number(value) > max) throw new Error(`Línea ${line}: ${field} inválido ("${value}")`);
  return Number(value);
}

function remember(map, id, nombre, entity) {
  const actual = map.get(id);
  if (actual === undefined) map.set(id, nombre);
  else if (actual !== nombre) warn(`${entity} ${id} tiene dos nombres: "${actual}" y "${nombre}"; se conserva el primero`);
}

function decode(buffer) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder('windows-1252').decode(buffer);
  }
}

function readCatalog(file) {
  const lines = decode(readFileSync(file)).split(/\r?\n/);
  const header = lines.findIndex((line) => line.startsWith('d_codigo|'));
  if (header < 0) throw new Error(`No se encontró el encabezado de SEPOMEX en ${file}`);
  const columns = lines[header].split('|').map((column) => column.trim());

  return lines.slice(header + 1).flatMap((line, index) => {
    if (!line.trim()) return [];
    const values = line.split('|');
    const record = Object.fromEntries(columns.map((column, i) => [column, (values[i] ?? '').trim()]));
    record.line = header + index + 2;
    return [record];
  });
}

const records = readCatalog(source);
const estados = new Map();
const municipios = new Map();
const tipos = new Map();
const zonas = new Set();
const ciudadesPorClave = new Map();
const cpMunicipio = new Map();
const asentamientos = new Map();

for (const r of records) {
  const estado = toInt(r.c_estado, 'c_estado', r.line, 99);
  const municipio = estado * 1000 + toInt(r.c_mnpio, 'c_mnpio', r.line, 999);
  const id = municipio * 100000 + toInt(r.id_asenta_cpcons, 'id_asenta_cpcons', r.line, 99999);
  const cp = toInt(r.d_codigo, 'd_codigo', r.line);
  const tipo = toInt(r.c_tipo_asenta, 'c_tipo_asenta', r.line);

  if (asentamientos.has(id)) throw new Error(`Línea ${r.line}: el asentamiento ${id} está duplicado`);
  remember(estados, estado, r.d_estado, 'Estado');
  remember(municipios, municipio, r.D_mnpio, 'Municipio');
  remember(tipos, tipo, r.d_tipo_asenta, 'Tipo de asentamiento');
  zonas.add(r.d_zona);

  if (cpMunicipio.has(cp) && cpMunicipio.get(cp) !== municipio) {
    throw new Error(`Línea ${r.line}: el CP ${cp} pertenece a más de un municipio`);
  }
  cpMunicipio.set(cp, municipio);

  let clave = null;
  if (r.c_cve_ciudad) {
    clave = estado * 100 + toInt(r.c_cve_ciudad, 'c_cve_ciudad', r.line, 99);
    const nombres = ciudadesPorClave.get(clave) ?? new Map();
    if (!nombres.has(r.d_ciudad) || nombres.get(r.d_ciudad) > id) nombres.set(r.d_ciudad, id);
    ciudadesPorClave.set(clave, nombres);
  }

  asentamientos.set(id, { id, cp, nombre: r.d_asenta, tipo, zona: r.d_zona, clave, ciudad: r.d_ciudad });
}

const missing = [...estados.keys()].filter((id) => !bboxes.some((b) => b.id === id));
if (missing.length) throw new Error(`Faltan bbox en data/bbox.json para los estados ${missing.join(', ')}`);

const ciudades = new Map();
const ciudadId = new Map();
for (const clave of [...ciudadesPorClave.keys()].sort((a, b) => a - b)) {
  const estado = Math.floor(clave / 100);
  const nombres = [...ciudadesPorClave.get(clave)].sort((a, b) => a[1] - b[1]);
  nombres.forEach(([nombre, primero], i) => {
    const id = i === 0 ? clave : primero;
    if (i > 0) warn(`la clave de ciudad ${clave} se repite en SEPOMEX; "${nombre}" recibe el id ${id}`);
    ciudades.set(id, { nombre, estado });
    ciudadId.set(`${clave}|${nombre}`, id);
  });
}

const zonaIds = new Map([...zonas].sort().map((nombre, i) => [nombre, i + 1]));
const filas = [...asentamientos.values()].sort((a, b) => a.id - b.id);
for (const a of filas) a.ciudadId = a.clave === null ? null : ciudadId.get(`${a.clave}|${a.ciudad}`);

const hash = createHash('sha256');
const sorted = (map) => [...map].sort((a, b) => a[0] - b[0]);
for (const [id, nombre] of sorted(estados)) {
  hash.update(`E|${id}|${nombre}|${bboxes.find((b) => b.id === id).bbox.join(',')}\n`);
}
for (const [id, nombre] of sorted(municipios)) hash.update(`M|${id}|${nombre}\n`);
for (const [id, { nombre, estado }] of sorted(ciudades)) hash.update(`C|${id}|${estado}|${nombre}\n`);
for (const a of filas) {
  hash.update(`A|${a.id}|${a.cp}|${a.nombre}|${tipos.get(a.tipo)}|${a.zona}|${a.ciudadId ?? ''}\n`);
}

const temp = `${target}.tmp`;
rmSync(temp, { force: true });
const db = new Database(temp);
db.pragma('journal_mode = OFF');
db.pragma('synchronous = OFF');

db.exec(`
  CREATE TABLE meta (clave TEXT PRIMARY KEY, valor TEXT NOT NULL) STRICT, WITHOUT ROWID;
  CREATE TABLE estados (
    id INTEGER PRIMARY KEY,
    nombre TEXT NOT NULL,
    nombre_norm TEXT NOT NULL,
    min_lng REAL NOT NULL,
    min_lat REAL NOT NULL,
    max_lng REAL NOT NULL,
    max_lat REAL NOT NULL
  ) STRICT;
  CREATE TABLE municipios (id INTEGER PRIMARY KEY, nombre TEXT NOT NULL, nombre_norm TEXT NOT NULL) STRICT;
  CREATE TABLE ciudades (
    id INTEGER PRIMARY KEY,
    nombre TEXT NOT NULL,
    nombre_norm TEXT NOT NULL,
    estado_id INTEGER NOT NULL REFERENCES estados
  ) STRICT;
  CREATE TABLE tipos (id INTEGER PRIMARY KEY, nombre TEXT NOT NULL) STRICT;
  CREATE TABLE zonas (id INTEGER PRIMARY KEY, nombre TEXT NOT NULL) STRICT;
  CREATE TABLE asentamientos (
    id INTEGER PRIMARY KEY,
    cp INTEGER NOT NULL,
    nombre TEXT NOT NULL,
    nombre_norm TEXT NOT NULL,
    tipo_id INTEGER NOT NULL REFERENCES tipos,
    zona_id INTEGER NOT NULL REFERENCES zonas,
    ciudad_id INTEGER REFERENCES ciudades
  ) STRICT;
`);

const insert = (sql, rows) => {
  const statement = db.prepare(sql);
  for (const row of rows) statement.run(row);
};

db.transaction(() => {
  insert(
    'INSERT INTO estados VALUES (?, ?, ?, ?, ?, ?, ?)',
    bboxes.filter((b) => estados.has(b.id)).map((b) => [b.id, estados.get(b.id), normalize(estados.get(b.id)), ...b.bbox]),
  );
  insert('INSERT INTO municipios VALUES (?, ?, ?)', sorted(municipios).map(([id, nombre]) => [id, nombre, normalize(nombre)]));
  insert(
    'INSERT INTO ciudades VALUES (?, ?, ?, ?)',
    sorted(ciudades).map(([id, { nombre, estado }]) => [id, nombre, normalize(nombre), estado]),
  );
  insert('INSERT INTO tipos VALUES (?, ?)', sorted(tipos));
  insert('INSERT INTO zonas VALUES (?, ?)', [...zonaIds].map(([nombre, id]) => [id, nombre]));
  insert(
    'INSERT INTO asentamientos VALUES (?, ?, ?, ?, ?, ?, ?)',
    filas.map((a) => [a.id, a.cp, a.nombre, normalize(a.nombre), a.tipo, zonaIds.get(a.zona), a.ciudadId]),
  );
  insert('INSERT INTO meta VALUES (?, ?)', [
    ['esquema', '2'],
    ['fecha', fecha ?? statSync(source).mtime.toLocaleDateString('sv')],
    ['hash', hash.digest('hex')],
    ['generado', new Date().toISOString()],
  ]);
})();

db.exec(`
  CREATE INDEX asentamientos_cp ON asentamientos (cp);
  CREATE INDEX asentamientos_ciudad ON asentamientos (ciudad_id) WHERE ciudad_id IS NOT NULL;
  CREATE VIRTUAL TABLE asentamientos_fts USING fts5 (
    nombre_norm, content = 'asentamientos', content_rowid = 'id', tokenize = 'trigram', detail = 'full'
  );
  INSERT INTO asentamientos_fts (asentamientos_fts) VALUES ('rebuild');
  INSERT INTO asentamientos_fts (asentamientos_fts) VALUES ('optimize');
  ANALYZE;
`);
db.pragma('journal_mode = DELETE');
db.exec('VACUUM');
const { hash: huella } = db.prepare("SELECT valor AS hash FROM meta WHERE clave = 'hash'").get();
db.close();
try {
  renameSync(temp, target);
} catch (error) {
  rmSync(temp, { force: true });
  throw new Error(`No se pudo reemplazar ${target} (${error.code}); detén el servidor y vuelve a intentarlo`);
}

console.log(
  `mexico.db: ${estados.size} estados, ${municipios.size} municipios, ${ciudades.size} ciudades, ` +
    `${filas.length} asentamientos, ${cpMunicipio.size} CP; hash ${huella}`,
);
