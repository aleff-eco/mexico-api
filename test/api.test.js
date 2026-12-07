import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { app, createApp } from '../src/app.js';
import { db } from '../src/db.js';

let server;
let base;

before(() => {
  server = app.listen(0);
  base = `http://localhost:${server.address().port}`;
});

after(() => server.close());

async function get(path) {
  const res = await fetch(base + path);
  return { status: res.status, headers: res.headers, body: await res.json() };
}

describe('integridad de la base', () => {
  test('cada asentamiento apunta a un municipio y estado existentes', () => {
    const huerfanos = db.prepare(`
      SELECT count(*) AS n FROM asentamientos a
      WHERE NOT EXISTS (SELECT 1 FROM municipios WHERE id = a.id / 100000)
         OR NOT EXISTS (SELECT 1 FROM estados WHERE id = a.id / 100000000)
         OR (a.ciudad_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM ciudades WHERE id = a.ciudad_id))`).get();
    assert.equal(huerfanos.n, 0);
  });

  test('cada municipio y ciudad pertenece a un estado existente', () => {
    const { n } = db.prepare(`
      SELECT (SELECT count(*) FROM municipios m WHERE NOT EXISTS (SELECT 1 FROM estados WHERE id = m.id / 1000))
        + (SELECT count(*) FROM ciudades c WHERE NOT EXISTS (SELECT 1 FROM estados WHERE id = c.estado_id)) AS n`).get();
    assert.equal(n, 0);
  });
});

describe('v2', () => {
  test('catálogo con huella y conteos', async () => {
    const { status, body } = await get('/api/v2/catalogo');
    assert.equal(status, 200);
    assert.match(body.hash, /^[0-9a-f]{64}$/);
    assert.equal(body.registros.estados, 32);
    assert.ok(body.registros.asentamientos > 100000);
  });

  test('código postal agrupado por estado y municipio', async () => {
    const { status, headers, body } = await get('/api/v2/cp/06600');
    assert.equal(status, 200);
    assert.match(headers.get('cache-control'), /public/);
    assert.equal(body.cp, '06600');
    assert.deepEqual(body.estado, { id: 9, nombre: 'Ciudad de México' });
    assert.equal(body.municipio.id, 9015);
    assert.ok(body.asentamientos.some((a) => a.nombre === 'Juárez'));
    for (const a of body.asentamientos) assert.equal(Math.floor(a.id / 100000), 9015);
  });

  test('acepta el CP sin el cero inicial', async () => {
    const [cinco, cuatro] = await Promise.all([get('/api/v2/cp/06600'), get('/api/v2/cp/6600')]);
    assert.deepEqual(cuatro.body, cinco.body);
  });

  test('el id de asentamiento resuelve toda la ubicación', async () => {
    const { body: cp } = await get('/api/v2/cp/06600');
    const { id } = cp.asentamientos.find((a) => a.nombre === 'Juárez');
    const { status, body } = await get(`/api/v2/asentamientos/${id}`);
    assert.equal(status, 200);
    assert.equal(body.cp, '06600');
    assert.equal(body.municipio.id, Math.floor(id / 100000));
    assert.equal(body.estado.id, Math.floor(id / 100000000));
  });

  test('estados con bbox en orden GeoJSON', async () => {
    const { body } = await get('/api/v2/estados?per_page=500');
    assert.equal(body.meta.total, 32);
    for (const e of body.data) {
      const [minLng, minLat, maxLng, maxLat] = e.bbox;
      assert.ok(minLng < maxLng && minLat < maxLat, e.nombre);
    }
  });

  test('municipios filtrados por estado', async () => {
    const { body } = await get('/api/v2/municipios?estado=9&per_page=500');
    assert.equal(body.meta.total, 16);
    for (const m of body.data) assert.equal(m.estado.id, 9);
  });

  test('búsqueda sin acentos ni mayúsculas', async () => {
    const { body } = await get('/api/v2/municipios?q=CUAUHTEMOC');
    assert.ok(body.data.some((m) => m.id === 9015));
  });

  test('búsqueda de asentamientos combinada con filtro', async () => {
    const { body } = await get('/api/v2/asentamientos?q=juarez&municipio=9015');
    assert.ok(body.meta.total >= 1);
    for (const a of body.data) {
      assert.equal(a.municipio.id, 9015);
      assert.match(a.nombre.normalize('NFD').replace(/[\u0300-\u036f]/g, ''), /juarez/i);
    }
  });

  test('paginación acotada', async () => {
    const { body } = await get('/api/v2/asentamientos?estado=9&per_page=9999&page=2');
    assert.equal(body.meta.per_page, 500);
    assert.equal(body.meta.page, 2);
    assert.equal(body.data.length, 500);
  });

  test('errores con estado HTTP y mensaje', async () => {
    const cases = [
      ['/api/v2/cp/abc', 400],
      ['/api/v2/cp/00000', 404],
      ['/api/v2/asentamientos?q=ab', 400],
      ['/api/v2/asentamientos?estado=x', 400],
      ['/api/v2/estados/99', 404],
      ['/api/v2/estados?page=100000000000000000000', 400],
      ['/api/v2/no-existe', 404],
    ];
    for (const [path, expected] of cases) {
      const { status, headers, body } = await get(path);
      assert.equal(status, expected, path);
      assert.equal(headers.get('cache-control'), 'no-store', path);
      assert.equal(typeof body.message, 'string', path);
    }
  });
});

describe('v1 (compatibilidad)', () => {
  test('código postal con los campos originales', async () => {
    const { status, body } = await get('/api/codigo-postal/06600');
    assert.equal(status, 200);
    assert.deepEqual(Object.keys(body.meta), ['page', 'per_page', 'total', 'total_pages']);
    assert.deepEqual(
      Object.keys(body.data[0]).sort(),
      ['D_mnpio', 'd_asenta', 'd_ciudad', 'd_codigo', 'd_estado', 'd_tipo_asenta'],
    );
  });

  test('búsquedas por texto y bbox', async () => {
    assert.ok((await get('/api/estado/chia')).body.meta.total > 0);
    assert.ok((await get('/api/municipio/cuauhtemoc')).body.meta.total > 0);
    assert.ok((await get('/api/colonia/condesa')).body.meta.total > 0);
    assert.equal((await get('/api/bbox/chiapas')).body.bbox.estado, 'Chiapas');
  });

  test('errores originales', async () => {
    assert.equal((await get('/api/codigo-postal/123')).status, 400);
    assert.deepEqual((await get('/api/codigo-postal/00000')).body.data, []);
    assert.equal((await get('/api/estado/abc')).status, 400);
    assert.equal((await get('/api/colonia/zzzzzz')).status, 404);
    assert.equal((await get('/api/colonia?page=100000000000000000000')).status, 400);
  });

  test('marcada como obsoleta sin afectar a v2', async () => {
    const { headers } = await get('/api/estado');
    assert.match(headers.get('deprecation'), /^@\d+$/);
    assert.match(headers.get('link'), /rel="deprecation"/);
    assert.equal((await get('/api/v2/no-existe')).headers.get('deprecation'), null);
  });

  test('el total de las listas coincide con sus filas', async () => {
    for (const name of ['municipio', 'ciudad']) {
      const { body } = await get(`/api/${name}?per_page=200`);
      const last = await get(`/api/${name}?per_page=200&page=${body.meta.total_pages}`);
      assert.equal((body.meta.total_pages - 1) * 200 + last.body.data.length, body.meta.total, name);
    }
  });
});

describe('páginas', () => {
  async function page(path) {
    const res = await fetch(base + path, { redirect: 'manual' });
    return { status: res.status, location: res.headers.get('location'), type: res.headers.get('content-type'), text: await res.text() };
  }

  test('código postal con título, migas y datos estructurados', async () => {
    const { status, text } = await page('/cp/06600');
    assert.equal(status, 200);
    assert.match(text, /<title>Código postal 06600: Juárez, Cuauhtémoc, Ciudad de México/);
    assert.match(text, /<link rel="canonical" href="https:\/\/[^"]+\/cp\/06600">/);
    assert.match(text, /"@type":"BreadcrumbList"/);
    assert.match(text, /href="\/municipio\/9015-cuauhtemoc"/);
    assert.match(text, /901500930/);
  });

  test('redirige a la URL canónica', async () => {
    assert.equal((await page('/cp/6600')).location, '/cp/06600');
    assert.equal((await page('/estado/9')).location, '/estado/9-ciudad-de-mexico');
    assert.equal((await page('/municipio/9015-otro')).location, '/municipio/9015-cuauhtemoc');
    assert.equal((await page('/municipio/09015-cuauhtemoc')).location, '/municipio/9015-cuauhtemoc');
    assert.equal((await page('/estado/9-Ciudad-de-M%C3%A9xico')).location, '/estado/9-ciudad-de-mexico');
    assert.equal((await page('/buscar?q=06600')).location, '/cp/06600');
  });

  test('estado, municipio, estados y búsqueda', async () => {
    assert.match((await page('/estado/9-ciudad-de-mexico')).text, /Municipios de Ciudad de México/);
    assert.match((await page('/municipio/9015-cuauhtemoc')).text, /href="\/cp\/06600"/);
    assert.match((await page('/estados')).text, /href="\/estado\/7-chiapas"/);
    const busqueda = await page('/buscar?q=condesa');
    assert.match(busqueda.text, /noindex/);
    assert.match(busqueda.text, /href="\/cp\/06140"/);
  });

  test('búsqueda global con lo que se sepa', async () => {
    const combinada = (await page('/buscar?q=condesa%20cuauht%C3%A9moc')).text;
    assert.match(combinada, /href="\/cp\/06140"/);
    assert.doesNotMatch(combinada, /Tijuana/);
    assert.match((await page('/buscar?q=tuxtla%20chiapas')).text, /href="\/municipio\/7101-tuxtla-gutierrez"/);
    assert.match((await page('/buscar?q=jalisco')).text, /href="\/estado\/14-jalisco"/);
    assert.equal((await page('/buscar?q=c%C3%B3digo%20postal%2006600')).location, '/cp/06600');
    assert.equal((await page('/buscar?q=C.P.%2006600')).location, '/cp/06600');
    const conAnio = await page('/buscar?q=constitucion%20de%201917');
    assert.equal(conAnio.status, 200);
    assert.match(conAnio.text, /Constituci[oó]n de 1917/);
    assert.match((await page('/buscar?q=zzzzqx')).text, /No encontramos nada/);
  });

  test('escapa lo que escribe el usuario', async () => {
    const { text } = await page('/buscar?q=%3Cscript%3Exx');
    assert.doesNotMatch(text, /<script>xx/);
    assert.match(text, /&lt;script&gt;xx/);
  });

  test('errores en HTML fuera de la API y en JSON dentro', async () => {
    const { status, type } = await page('/cp/00000');
    assert.equal(status, 404);
    assert.match(type, /text\/html/);
    assert.match((await page('/API/v2/cp/00000')).type, /json/);
    assert.doesNotMatch((await page('/cp/%E0')).text, /El servidor tuvo un problema/);
  });

  test('robots.txt apunta al sitemap de esta instancia', async () => {
    assert.match((await page('/robots.txt')).text, /Sitemap: https?:\/\/[^/]+\/sitemap\.xml/);
  });

  test('sitemaps con todas las URLs', async () => {
    assert.match((await page('/sitemap.xml')).text, /sitemaps\/codigos-postales\.xml/);
    const cps = (await page('/sitemaps/codigos-postales.xml')).text.match(/<loc>/g).length;
    assert.equal(cps, db.prepare('SELECT count(DISTINCT cp) AS n FROM asentamientos').get().n);
  });
});

describe('modo microservicio', () => {
  async function withApp(env, run) {
    const instance = createApp(env).listen(0);
    try {
      await run(`http://localhost:${instance.address().port}`);
    } finally {
      instance.closeAllConnections();
      await new Promise((resolve) => instance.close(resolve));
    }
  }

  test('health con el sello del catálogo', async () => {
    const { status, headers, body } = await get('/health');
    assert.equal(status, 200);
    assert.equal(body.status, 'ok');
    assert.match(body.catalogo.hash, /^[0-9a-f]{64}$/);
    assert.equal(headers.get('cache-control'), 'no-store');
  });

  test('PUBLIC_SITE=false deja solo la API', async () => {
    await withApp({ PUBLIC_SITE: 'false' }, async (url) => {
      assert.equal((await fetch(`${url}/api/v2/cp/06600`)).status, 200);
      assert.equal((await fetch(`${url}/health`)).status, 200);
      for (const path of ['/', '/cp/06600', '/sitemap.xml', '/styles.css']) {
        const res = await fetch(url + path);
        assert.equal(res.status, 404, path);
        assert.match(res.headers.get('content-type'), /json/, path);
      }
    });
  });

  test('RATE_LIMIT=0 desactiva el límite y CORS_ORIGIN lo restringe', async () => {
    await withApp({ RATE_LIMIT: '0', CORS_ORIGIN: 'https://app.empresa.com' }, async (url) => {
      const res = await fetch(`${url}/api/v2/estados/9`, { headers: { Origin: 'https://otro.com' } });
      assert.equal(res.headers.get('ratelimit'), null);
      assert.equal(res.headers.get('access-control-allow-origin'), null);
      const permitido = await fetch(`${url}/api/v2/estados/9`, { headers: { Origin: 'https://app.empresa.com' } });
      assert.equal(permitido.headers.get('access-control-allow-origin'), 'https://app.empresa.com');
    });
  });

  test('MODO aplica valores predefinidos y las variables explícitas ganan', async () => {
    await withApp({ MODO: 'microservicio' }, async (url) => {
      assert.equal((await fetch(`${url}/`)).status, 404);
      assert.equal((await fetch(`${url}/api/v2/estados/9`)).headers.get('ratelimit'), null);
    });
    await withApp({ MODO: 'microservicio', RATE_LIMIT: '1000', PUBLIC_SITE: '' }, async (url) => {
      assert.match((await fetch(`${url}/api/v2/estados/9`)).headers.get('ratelimit'), /1000-in-15min/);
      assert.equal((await fetch(`${url}/`)).status, 404);
    });
    assert.throws(() => createApp({ MODO: 'produccion' }), /MODO "produccion" no existe/);
  });

  test('el límite también cubre el buscador y responde 429 en HTML', async () => {
    await withApp({ RATE_LIMIT: '1' }, async (url) => {
      assert.equal((await fetch(`${url}/buscar?q=condesa`)).status, 200);
      const bloqueada = await fetch(`${url}/buscar?q=roma`);
      assert.equal(bloqueada.status, 429);
      assert.match(await bloqueada.text(), /Demasiadas búsquedas seguidas/);
      const api = await fetch(`${url}/api/v2/estados/9`);
      assert.equal(api.status, 429);
      assert.match((await api.json()).message, /Demasiadas solicitudes/);
    });
  });

  test('por defecto aplica el límite y permite cualquier origen', async () => {
    const res = await fetch(`${base}/api/v2/estados/9`, { headers: { Origin: 'https://otro.com' } });
    assert.match(res.headers.get('ratelimit'), /300-in-15min/);
    assert.equal(res.headers.get('access-control-allow-origin'), '*');
  });
});
