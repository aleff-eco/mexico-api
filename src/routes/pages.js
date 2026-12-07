import { Router } from 'express';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { sql } from '../db.js';
import { normalize } from '../lib/normalize.js';
import { catalogo, codigoPostal } from './v2.js';
import { fechaLarga, html, lista, numero, pad, raw, slug } from '../views/html.js';
import { SITE_URL, breadcrumbs, layout, migas } from '../views/layout.js';

const router = Router();
const actualizado = fechaLarga(catalogo.fecha);
const total = catalogo.registros;

const estadoUrl = (e) => `/estado/${e.id}-${slug(e.nombre)}`;
const municipioUrl = (m) => `/municipio/${m.id}-${slug(m.nombre)}`;
const cpUrl = (cp) => `/cp/${pad(cp)}`;

const once = (build) => {
  let value;
  return () => (value ??= build());
};

const estados = once(() => sql(`
  SELECT e.id, e.nombre,
    (SELECT count(*) FROM municipios WHERE id BETWEEN e.id * 1000 AND e.id * 1000 + 999) AS municipios,
    (SELECT count(DISTINCT cp) FROM asentamientos WHERE id BETWEEN e.id * 100000000 AND e.id * 100000000 + 99999999) AS cps
  FROM estados e ORDER BY e.nombre_norm`).all());
const estadoPorId = once(() => new Map(estados().map((e) => [e.id, e])));

function send(res, page, status = 200) {
  res
    .status(status)
    .set('Cache-Control', status === 200 ? 'public, max-age=600, stale-while-revalidate=86400' : 'no-store')
    .type('html')
    .send(String(layout(page)));
}

function referencia(value) {
  const match = /^(\d{1,5})(?:-(.*))?$/.exec(value);
  return match && { id: Number(match[1]), canonica: (nombre) => value === `${Number(match[1])}-${slug(nombre)}` };
}

const copiar = (texto, etiqueta = 'Copiar') => html`<button class="copy" type="button" data-copy="${texto}"><svg class="icon" aria-hidden="true"><use href="#i-copy" /></svg><span>${etiqueta}</span></button>`;

const buscador = (q = '', grande = false) => html`<form class="buscador${grande ? ' grande' : ''}" action="/buscar" role="search">
          <label class="visually-hidden" for="q">Código postal, colonia, municipio o estado</label>
          ${grande ? html`<svg class="icon lupa" aria-hidden="true"><use href="#i-search" /></svg>` : ''}
          <input id="q" name="q" type="search" value="${q}" placeholder="${grande ? 'Colonia, municipio, estado o C.P.' : 'Código postal, colonia, municipio o estado'}"
            autocomplete="off" spellcheck="false" required>
          <button class="button filled" type="submit">
            <svg class="icon" aria-hidden="true"><use href="#i-search" /></svg>
            <span class="label">Buscar</span>
          </button>
        </form>`;

function encabezado({ ruta, titulo, lead, datos = [], acciones = '' }) {
  return html`<section class="pagina-head" aria-labelledby="titulo">
      <div class="wrap">
        ${ruta ? migas(ruta) : ''}
        <h1 id="titulo">${titulo}</h1>
        ${lead ? html`<p class="lead">${lead}</p>` : ''}
        ${datos.length ? html`<ul class="datos">${datos.map((dato) => html`<li>${dato}</li>`)}</ul>` : ''}
        ${acciones}
        ${buscador()}
      </div>
    </section>`;
}

function desarrolladores({ endpoint, descripcion, json }) {
  const comando = `curl ${SITE_URL}${endpoint}`;
  return html`<section class="section tinted compacta" aria-labelledby="api-titulo">
      <div class="wrap">
        <h2 id="api-titulo">Este dato en la API</h2>
        <p class="intro">${descripcion} Gratis, sin registro y en JSON.</p>
        <div class="command"><code>${comando}</code>${copiar(comando)}</div>
        ${json ? html`<details class="respuesta">
          <summary>Ver respuesta JSON</summary>
          <pre class="json"><code>${JSON.stringify(json, null, 2)}</code></pre>
        </details>` : ''}
        <div class="section-actions">
          <a class="button outlined" href="${endpoint}" target="_blank" rel="noopener">Abrir en el navegador</a>
          <a class="button outlined" href="/docs">
            <svg class="icon" aria-hidden="true"><use href="#i-book" /></svg>
            Documentación
          </a>
        </div>
      </div>
    </section>`;
}

function rejilla(items) {
  return html`<ul class="enlaces">
          ${items.map(([href, nombre, detalle]) => html`<li><a href="${href}"><span class="nombre">${nombre}</span><span class="detalle">${detalle}</span></a></li>`)}
        </ul>`;
}

const rejillaEstados = () => rejilla(estados().map((e) => [estadoUrl(e), e.nombre, `${numero.format(e.cps)} C.P.`]));

const home = once(() => readFileSync(join(import.meta.dirname, '..', 'views', 'home.html'), 'utf8').replace('{{estados}}', String(html`<section class="explora" id="explora" aria-labelledby="explora-titulo">
  <div class="wrap">
    <div class="explora-head">
      <p class="eyebrow">Buscador de códigos postales de México</p>
      <h2 id="explora-titulo">Explora</h2>
      <p class="explora-lead">¿Solo sabes la colonia, el municipio o el estado? Escribe lo que sepas y encuéntralo al
        instante en el catálogo oficial de SEPOMEX.</p>
      ${buscador('', true)}
      ${sugerencias()}
      <ul class="cifras">
        <li><strong>${numero.format(total.codigos_postales)}</strong><span>códigos postales</span></li>
        <li><strong>${numero.format(total.asentamientos)}</strong><span>colonias y asentamientos</span></li>
        <li><strong>${numero.format(total.municipios)}</strong><span>municipios</span></li>
        <li><strong>${numero.format(total.estados)}</strong><span>estados</span></li>
      </ul>
    </div>
    <h3 class="explora-sub">O recorre por estado</h3>
    ${rejillaEstados()}
  </div>
</section>`)));

router.get('/', (req, res) => {
  send(res, {
    title: 'API de códigos postales de México (SEPOMEX) gratis | México API',
    description: 'API REST gratuita y abierta desde 2025 con el catálogo oficial de códigos postales de SEPOMEX: estados, municipios, ciudades y colonias de México con IDs estables de INEGI.',
    path: '/',
    main: raw(home()),
    skip: '#consulta',
    scripts: ['/sitio.js', '/main.js'],
    menu: [
      ['#consulta', 'Consulta'],
      ['#explora', 'Explora'],
      ['#ids', 'IDs'],
      ['#endpoints', 'Endpoints'],
      ['#instancia', 'Instancia propia'],
      ['#autor', 'Autor'],
    ],
    jsonLd: [{
      '@context': 'https://schema.org',
      '@type': 'WebAPI',
      name: 'México API',
      url: `${SITE_URL}/`,
      documentation: `${SITE_URL}/docs`,
      description: 'API REST abierta del catálogo oficial de códigos postales de SEPOMEX con IDs estables de INEGI.',
      license: 'https://github.com/aleff-eco/mexico-api/blob/main/LICENSE',
      isAccessibleForFree: true,
      inLanguage: 'es-MX',
      dateCreated: '2025-07-17',
      copyrightYear: 2025,
      potentialAction: {
        '@type': 'SearchAction',
        target: `${SITE_URL}/buscar?q={search_term_string}`,
        'query-input': 'required name=search_term_string',
      },
      creator: {
        '@type': 'Person',
        name: 'Aleff Espinosa Córdova',
        jobTitle: 'Tech Lead, Cloud y DevOps Engineer',
        url: 'https://www.devaleff.com',
        sameAs: ['https://github.com/aleff-eco', 'https://www.linkedin.com/in/aleff-espinosa-cordova/'],
      },
    }],
  });
});

router.get('/estados', (req, res) => {
  const ruta = [['/', 'Inicio'], ['/estados', 'Estados']];
  send(res, {
    title: 'Códigos postales de México por estado | México API',
    description: `Consulta los ${numero.format(total.codigos_postales)} códigos postales de los 32 estados de México, con sus municipios y colonias según el catálogo oficial de SEPOMEX.`,
    path: '/estados',
    jsonLd: [breadcrumbs(ruta)],
    main: html`${encabezado({
      ruta,
      titulo: 'Códigos postales por estado',
      lead: `Elige un estado para ver sus municipios, colonias y códigos postales. Catálogo de SEPOMEX actualizado al ${actualizado}.`,
      datos: [`${numero.format(total.estados)} estados`, `${numero.format(total.municipios)} municipios`, `${numero.format(total.codigos_postales)} códigos postales`],
    })}
    <section class="section compacta" aria-label="Estados">
      <div class="wrap">
        ${rejillaEstados()}
      </div>
    </section>
    ${desarrolladores({ endpoint: '/api/v2/estados', descripcion: 'Los 32 estados con su clave INEGI y su bounding box.' })}`,
  });
});

router.get('/estado/:ref', (req, res, next) => {
  const ref = referencia(req.params.ref);
  const estado = ref && estadoPorId().get(ref.id);
  if (!estado) return next();
  if (!ref.canonica(estado.nombre)) return res.redirect(301, estadoUrl(estado));

  const municipios = sql(`
    SELECT m.id, m.nombre, count(a.id) AS asentamientos, count(DISTINCT a.cp) AS cps
    FROM municipios m LEFT JOIN asentamientos a ON a.id BETWEEN m.id * 100000 AND m.id * 100000 + 99999
    WHERE m.id BETWEEN ? AND ?
    GROUP BY m.id ORDER BY m.nombre_norm`).all(estado.id * 1000, estado.id * 1000 + 999);
  const asentamientos = municipios.reduce((sum, m) => sum + m.asentamientos, 0);
  const ruta = [['/', 'Inicio'], ['/estados', 'Estados'], [estadoUrl(estado), estado.nombre]];

  send(res, {
    title: `Códigos postales de ${estado.nombre}: municipios y colonias | México API`,
    description: `Los ${numero.format(estado.cps)} códigos postales de ${estado.nombre} en sus ${numero.format(municipios.length)} municipios, con todas sus colonias según el catálogo oficial de SEPOMEX.`,
    path: estadoUrl(estado),
    jsonLd: [breadcrumbs(ruta), {
      '@context': 'https://schema.org',
      '@type': 'AdministrativeArea',
      name: estado.nombre,
      url: `${SITE_URL}${estadoUrl(estado)}`,
      containedInPlace: { '@type': 'Country', name: 'México' },
    }],
    main: html`${encabezado({
      ruta,
      titulo: `Códigos postales de ${estado.nombre}`,
      lead: `${estado.nombre} tiene ${numero.format(estado.cps)} códigos postales y ${numero.format(asentamientos)} colonias y asentamientos en ${numero.format(municipios.length)} municipios.`,
      datos: [`Clave INEGI ${estado.id}`, `${numero.format(municipios.length)} municipios`, `Actualizado al ${actualizado}`],
    })}
    <section class="section compacta" aria-labelledby="municipios-titulo">
      <div class="wrap">
        <h2 id="municipios-titulo">Municipios de ${estado.nombre}</h2>
        ${rejilla(municipios.map((m) => [municipioUrl(m), m.nombre, `${numero.format(m.cps)} C.P. · ${numero.format(m.asentamientos)} colonias`]))}
      </div>
    </section>
    ${desarrolladores({ endpoint: `/api/v2/municipios?estado=${estado.id}`, descripcion: `Los municipios de ${estado.nombre} con su clave INEGI.` })}`,
  });
});

router.get('/municipio/:ref', (req, res, next) => {
  const ref = referencia(req.params.ref);
  const municipio = ref && sql('SELECT id, nombre FROM municipios WHERE id = ?').get(ref.id);
  if (!municipio) return next();
  if (!ref.canonica(municipio.nombre)) return res.redirect(301, municipioUrl(municipio));

  const estado = estadoPorId().get(Math.floor(municipio.id / 1000));
  const filas = sql(`
    SELECT a.cp, a.nombre, a.nombre_norm, t.nombre AS tipo FROM asentamientos a JOIN tipos t ON t.id = a.tipo_id
    WHERE a.id BETWEEN ? AND ? ORDER BY a.cp, a.nombre_norm`).all(municipio.id * 100000, municipio.id * 100000 + 99999);
  const codigos = Map.groupBy(filas, (fila) => fila.cp);
  const ruta = [['/', 'Inicio'], ['/estados', 'Estados'], [estadoUrl(estado), estado.nombre], [municipioUrl(municipio), municipio.nombre]];
  const nombre = `${municipio.nombre}, ${estado.nombre}`;

  send(res, {
    title: `Códigos postales de ${nombre} | México API`,
    description: `Lista de los ${numero.format(codigos.size)} códigos postales y ${numero.format(filas.length)} colonias de ${nombre}, con datos oficiales de SEPOMEX.`,
    path: municipioUrl(municipio),
    jsonLd: [breadcrumbs(ruta), {
      '@context': 'https://schema.org',
      '@type': 'AdministrativeArea',
      name: municipio.nombre,
      url: `${SITE_URL}${municipioUrl(municipio)}`,
      containedInPlace: { '@type': 'AdministrativeArea', name: estado.nombre, url: `${SITE_URL}${estadoUrl(estado)}` },
    }],
    main: html`${encabezado({
      ruta,
      titulo: `Códigos postales de ${municipio.nombre}`,
      lead: `${nombre} tiene ${numero.format(codigos.size)} códigos postales y ${numero.format(filas.length)} colonias y asentamientos.`,
      datos: [`Clave INEGI ${pad(municipio.id)}`, `${numero.format(codigos.size)} códigos postales`, `Actualizado al ${actualizado}`],
    })}
    <section class="section compacta" aria-labelledby="codigos-titulo">
      <div class="wrap">
        <div class="lista-head">
          <h2 id="codigos-titulo">Códigos postales y colonias</h2>
          <label class="filtro" hidden>
            <span class="visually-hidden">Filtrar códigos postales y colonias</span>
            <svg class="icon" aria-hidden="true"><use href="#i-search" /></svg>
            <input type="search" placeholder="Filtrar por colonia o C.P." data-filtro="codigos" autocomplete="off">
          </label>
        </div>
        <ul class="tabla-cp" id="codigos">
          ${[...codigos].map(([cp, colonias]) => html`<li data-texto="${pad(cp)} ${colonias.map((c) => c.nombre_norm).join(' ')}"><a href="${cpUrl(cp)}"><span class="cp">${pad(cp)}</span><span class="colonias">${colonias.map((c) => c.nombre).join(' · ')}</span><svg class="icon" aria-hidden="true"><use href="#i-chevron" /></svg></a></li>`)}
        </ul>
        <p class="sin-resultados" id="codigos-vacio" hidden>Ninguna colonia ni código postal coincide con el filtro.</p>
      </div>
    </section>
    ${desarrolladores({ endpoint: `/api/v2/asentamientos?municipio=${municipio.id}`, descripcion: `Las colonias de ${municipio.nombre} con su ID estable, CP, tipo y zona.` })}`,
  });
});

router.get('/cp/:cp', (req, res, next) => {
  const { cp } = req.params;
  if (!/^\d{4,5}$/.test(cp)) return next();
  if (cp !== pad(cp)) return res.redirect(301, cpUrl(cp));
  const datos = codigoPostal(Number(cp));
  if (!datos) return next();

  const { estado, municipio, asentamientos } = datos;
  const ubicacion = `${municipio.nombre}, ${estado.nombre}`;
  const nombres = asentamientos.map((a) => a.nombre);
  const resumen = nombres.length === 1 ? nombres[0] : `${nombres[0]} y ${nombres.length - 1} más`;
  const vecinos = sql(`
    SELECT cp, nombre, min(id) FROM asentamientos
    WHERE id BETWEEN ? AND ? AND cp <> ?
    GROUP BY cp ORDER BY abs(cp - ?) LIMIT 12`).all(municipio.id * 100000, municipio.id * 100000 + 99999, Number(cp), Number(cp))
    .sort((a, b) => a.cp - b.cp);
  const ruta = [['/', 'Inicio'], [estadoUrl(estado), estado.nombre], [municipioUrl(municipio), municipio.nombre], [cpUrl(cp), `C.P. ${cp}`]];
  const titulo = asentamientos.length === 1 ? `${nombres[0]} (${asentamientos[0].tipo.toLowerCase()})` : `${nombres.length} asentamientos: ${lista(nombres.slice(0, 3))}${nombres.length > 3 ? ' y otros' : ''}`;

  send(res, {
    title: `Código postal ${cp}: ${resumen}, ${ubicacion} | México API`,
    description: `El código postal ${cp} corresponde a ${titulo} en ${ubicacion}. Datos oficiales de SEPOMEX con tipo, zona e ID de cada asentamiento.`,
    path: cpUrl(cp),
    jsonLd: [breadcrumbs(ruta), {
      '@context': 'https://schema.org',
      '@type': 'Place',
      name: `Código postal ${cp}, ${ubicacion}`,
      url: `${SITE_URL}${cpUrl(cp)}`,
      address: {
        '@type': 'PostalAddress',
        postalCode: cp,
        addressLocality: municipio.nombre,
        addressRegion: estado.nombre,
        addressCountry: 'MX',
      },
    }],
    main: html`${encabezado({
      ruta,
      titulo: `Código postal ${cp}`,
      lead: `${lista(nombres)}, en ${ubicacion}.`,
      datos: [
        `${numero.format(asentamientos.length)} ${asentamientos.length === 1 ? 'asentamiento' : 'asentamientos'}`,
        [...new Set(asentamientos.map((a) => a.zona))].join(' y '),
        `Actualizado al ${actualizado}`,
      ],
      acciones: html`<div class="acciones">
          <button class="button outlined" type="button" data-compartir hidden>
            <svg class="icon" aria-hidden="true"><use href="#i-share" /></svg>
            Compartir
          </button>
        </div>`,
    })}
    <section class="section compacta" aria-labelledby="asentamientos-titulo">
      <div class="wrap">
        <h2 id="asentamientos-titulo">${asentamientos.length === 1 ? 'Asentamiento' : 'Colonias y asentamientos'} con el C.P. ${cp}</h2>
        <ul class="fichas">
          ${asentamientos.map((a) => html`<li class="ficha-colonia">
            <h3>${a.nombre}</h3>
            <dl>
              <div><dt>Tipo</dt><dd>${a.tipo}</dd></div>
              <div><dt>Zona</dt><dd>${a.zona}</dd></div>
              <div><dt>Ciudad</dt><dd>${a.ciudad?.nombre ?? 'Sin ciudad registrada'}</dd></div>
              <div><dt>ID</dt><dd class="id">${a.id}<button class="copy icon-only" type="button" data-copy="${a.id}"><svg class="icon" aria-hidden="true"><use href="#i-copy" /></svg><span class="visually-hidden">Copiar ID</span></button></dd></div>
            </dl>
            ${copiar(`${a.nombre}, C.P. ${cp}, ${ubicacion}, México`, 'Copiar dirección')}
          </li>`)}
        </ul>
      </div>
    </section>
    ${vecinos.length ? html`<section class="section compacta borde" aria-labelledby="vecinos-titulo">
      <div class="wrap">
        <h2 id="vecinos-titulo">Más códigos postales de ${municipio.nombre}</h2>
        <div class="chips">
          ${vecinos.map((v) => html`<a class="chip" href="${cpUrl(v.cp)}"><b>${pad(v.cp)}</b>${v.nombre}</a>`)}
        </div>
        <p class="mas"><a href="${municipioUrl(municipio)}">Ver todos los códigos postales de ${municipio.nombre}</a></p>
      </div>
    </section>` : ''}
    ${desarrolladores({ endpoint: `/api/v2/cp/${cp}`, descripcion: `Estado, municipio y colonias del código postal ${cp}.`, json: datos })}`,
  });
});

const IGNORADAS = new Set(['col', 'colonia', 'fracc', 'fraccionamiento', 'codigo', 'postal', 'municipio', 'estado']);

const SUGERENCIAS = ['condesa cuauhtémoc', 'roma norte', 'centro mérida', 'tuxtla gutiérrez', 'jalisco'];

const sugerencias = () => html`<div class="chips sugerencias" aria-label="Ejemplos de búsqueda">
          ${SUGERENCIAS.map((texto) => html`<a class="chip" href="/buscar?q=${encodeURIComponent(texto)}">${texto}</a>`)}
        </div>`;

function buscar(q) {
  const palabras = [...new Set(normalize(q).split(' ').filter((p) => p.length >= 3 && !IGNORADAS.has(p)))].slice(0, 5);
  if (!palabras.length) return null;
  const frase = palabras.join(' ');
  const like = (p) => `%${p}%`;
  const todas = (columnas) => palabras.map(() => `(${columnas.map((c) => `${c} LIKE ?`).join(' OR ')})`).join(' AND ');
  const alguna = (columna) => `(${palabras.map(() => `${columna} LIKE ?`).join(' OR ')})`;
  const valores = (n) => palabras.flatMap((p) => Array(n).fill(like(p)));

  const estados = sql(`SELECT id, nombre FROM estados WHERE ${todas(['nombre_norm'])} ORDER BY nombre_norm`).all(...valores(1));
  const municipios = sql(`
    SELECT m.id, m.nombre, e.nombre AS estado FROM municipios m JOIN estados e ON e.id = m.id / 1000
    WHERE ${todas(['m.nombre_norm', 'e.nombre_norm'])} AND ${alguna('m.nombre_norm')}
    ORDER BY m.nombre_norm = ? DESC, m.nombre_norm LIMIT 24`).all(...valores(2), ...palabras.map(like), frase);
  const columnas = `
    SELECT a.cp, a.nombre, m.nombre AS municipio, e.nombre AS estado`;
  const orden = 'ORDER BY a.nombre_norm = ? DESC, a.nombre_norm LIKE ? DESC, a.nombre_norm, a.id LIMIT 101';
  const colonias = palabras.length === 1
    ? sql(`${columnas}
      FROM asentamientos_fts f
      JOIN asentamientos a ON a.id = f.rowid
      JOIN municipios m ON m.id = a.id / 100000
      JOIN estados e ON e.id = a.id / 100000000
      WHERE asentamientos_fts MATCH ? ${orden}`).all(`"${frase}"`, frase, `${frase}%`)
    : sql(`${columnas}
      FROM asentamientos a
      JOIN municipios m ON m.id = a.id / 100000
      JOIN estados e ON e.id = a.id / 100000000
      WHERE ${todas(['a.nombre_norm', 'm.nombre_norm', 'e.nombre_norm'])} AND ${alguna('a.nombre_norm')} ${orden}`)
      .all(...valores(3), ...palabras.map(like), frase, `%${frase}%`);
  return { estados, municipios, colonias };
}

router.get('/buscar', (req, res) => {
  const q = String(req.query.q ?? '').trim().slice(0, 80);
  const cp = /^(?:(?:c p|cp|codigo|postal) )*(\d{4,5})$/.exec(normalize(q));
  if (cp) return res.redirect(302, cpUrl(cp[1]));
  const ruta = [['/', 'Inicio'], ['/buscar', 'Buscar']];
  const encontrado = q ? buscar(q) : null;
  let resultados = html`<p class="intro">Escribe lo que sepas: un código postal, una colonia, un municipio o un estado.
          También puedes combinarlos, por ejemplo “condesa cuauhtémoc”.</p>
        ${sugerencias()}`;

  if (encontrado) {
    const { estados: enEstados, municipios, colonias } = encontrado;
    const vacio = !enEstados.length && !municipios.length && !colonias.length;
    resultados = html`${enEstados.length ? html`<h2 class="subtitulo">Estados</h2>
        ${rejilla(enEstados.map((e) => [estadoUrl(e), e.nombre, `${numero.format(estadoPorId().get(e.id).cps)} C.P.`]))}` : ''}
        ${municipios.length ? html`<h2 class="subtitulo">Municipios</h2>
        ${rejilla(municipios.map((m) => [municipioUrl(m), m.nombre, m.estado]))}` : ''}
        ${colonias.length ? html`<h2 class="subtitulo">Colonias</h2>
        <ul class="tabla-cp">
          ${colonias.slice(0, 100).map((c) => html`<li><a href="${cpUrl(c.cp)}"><span class="cp">${pad(c.cp)}</span><span class="colonias">${c.nombre}<small>${c.municipio}, ${c.estado}</small></span><svg class="icon" aria-hidden="true"><use href="#i-chevron" /></svg></a></li>`)}
        </ul>
        ${colonias.length > 100 ? html`<p class="mas">Hay más de 100 colonias. Agrega el municipio o el estado, por ejemplo “centro mérida”.</p>` : ''}` : ''}
        ${vacio ? html`<p class="intro">No encontramos nada con “${q}”. Revisa la ortografía, usa menos palabras o prueba con uno de estos ejemplos.</p>
        ${sugerencias()}` : ''}`;
  } else if (q) {
    resultados = html`<p class="intro">Escribe al menos 3 letras de una colonia, municipio o estado, o un código postal.</p>
        ${sugerencias()}`;
  }

  send(res, {
    title: q ? `Buscar “${q}” | México API` : 'Buscar código postal por colonia, municipio o estado | México API',
    description: 'Encuentra el código postal de cualquier colonia, municipio o estado de México con el catálogo oficial de SEPOMEX.',
    path: '/buscar',
    index: !q,
    jsonLd: [breadcrumbs(ruta)],
    main: html`<section class="pagina-head" aria-labelledby="titulo">
      <div class="wrap">
        ${migas(ruta)}
        <h1 id="titulo">${q ? html`Resultados para “${q}”` : 'Buscar código postal'}</h1>
        ${buscador(q)}
      </div>
    </section>
    <section class="section compacta" aria-label="Resultados">
      <div class="wrap">
        ${resultados}
      </div>
    </section>`,
  });
});

const xml = (body) => `<?xml version="1.0" encoding="UTF-8"?>\n${body}\n`;
const urlset = (paths) => xml(`<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${paths.map((path) => `  <url><loc>${SITE_URL}${path}</loc><lastmod>${catalogo.fecha}</lastmod></url>`).join('\n')}
</urlset>`);

const sitemaps = {
  paginas: () => urlset(['/', '/estados', '/buscar', '/docs/', ...estados().map(estadoUrl)]),
  municipios: () => urlset(sql('SELECT id, nombre FROM municipios ORDER BY id').all().map(municipioUrl)),
  'codigos-postales': () => urlset(sql('SELECT DISTINCT cp FROM asentamientos ORDER BY cp').pluck().all().map(cpUrl)),
};
const cache = new Map();

router.get('/robots.txt', (req, res) => {
  res.type('text/plain').set('Cache-Control', 'public, max-age=86400').send(`User-agent: *
Allow: /
Disallow: /api/

Sitemap: ${SITE_URL}/sitemap.xml
`);
});

router.get('/sitemap.xml', (req, res) => {
  res.type('application/xml').set('Cache-Control', 'public, max-age=86400').send(xml(`<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${Object.keys(sitemaps).map((name) => `  <sitemap><loc>${SITE_URL}/sitemaps/${name}.xml</loc><lastmod>${catalogo.fecha}</lastmod></sitemap>`).join('\n')}
</sitemapindex>`));
});

router.get('/sitemaps/:name.xml', (req, res, next) => {
  const { name } = req.params;
  if (!Object.hasOwn(sitemaps, name)) return next();
  if (!cache.has(name)) cache.set(name, sitemaps[name]());
  res.type('application/xml').set('Cache-Control', 'public, max-age=86400').send(cache.get(name));
});

const ERRORES = {
  404: ['Página no encontrada', 'No encontramos esta página', 'Puede que el código postal o la dirección no existan. Búscalo por código postal, colonia o municipio.'],
  429: ['Demasiadas solicitudes', 'Demasiadas búsquedas seguidas', 'Espera unos minutos y vuelve a intentarlo. Mientras, puedes recorrer los estados y municipios.'],
  400: ['Solicitud inválida', 'No pudimos leer esta dirección', 'Revisa que la dirección esté bien escrita, o busca por código postal, colonia o municipio.'],
  500: ['Error del servidor', 'Algo salió mal', 'El servidor tuvo un problema. Inténtalo de nuevo en unos segundos.'],
};

export function paginaError(res, status) {
  const [title, titulo, lead] = ERRORES[Object.hasOwn(ERRORES, status) ? status : status < 500 ? 400 : 500];
  send(res, {
    title: `${title} | México API`,
    description: 'Consulta códigos postales de México con el catálogo oficial de SEPOMEX.',
    path: '/',
    index: false,
    main: html`${encabezado({ titulo, lead })}`,
  }, status);
}

export default router;
