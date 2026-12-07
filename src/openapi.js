const json = (schema, description = 'OK') => ({ description, content: { 'application/json': { schema } } });
const schema = (name) => ({ $ref: `#/components/schemas/${name}` });
const param = (name) => ({ $ref: `#/components/parameters/${name}` });
const error = (description) => json(schema('Error'), description);
const page = (item) => ({
  type: 'object',
  properties: { meta: schema('Meta'), data: { type: 'array', items: item } },
});
const ref = { type: 'object', properties: { id: { type: 'integer' }, nombre: { type: 'string' } } };
const idPath = (description, example) => ({
  name: 'id', in: 'path', required: true, description, schema: { type: 'integer', example },
});

function collection(tag, summary, item, filters) {
  return {
    get: {
      tags: [tag],
      summary,
      parameters: [param('q'), ...filters.map(param), param('page'), param('per_page')],
      responses: { 200: json(page(schema(item))), 400: error('Parámetros inválidos') },
    },
  };
}

function item(tag, summary, name, id) {
  return {
    get: {
      tags: [tag],
      summary,
      parameters: [id],
      responses: { 200: json(schema(name)), 400: error('Id inválido'), 404: error('No encontrado') },
    },
  };
}

function legacy(summary, parameters = [], paginated = true) {
  return {
    get: {
      tags: ['v1 (legado)'],
      deprecated: true,
      summary,
      parameters: [...parameters, ...(paginated ? [param('page'), param('per_page_v1')] : [])],
      responses: {
        200: json(page(schema('FilaV1'))),
        400: error('Parámetros inválidos'),
        ...(paginated && { 404: error('Sin resultados') }),
      },
    },
  };
}

const query = (name) => ({ name, in: 'path', required: true, schema: { type: 'string', minLength: 4 } });

export const openapi = {
  openapi: '3.1.0',
  info: {
    title: 'México API',
    version: '2.0.0',
    description: `Catálogo Nacional de Códigos Postales de SEPOMEX con identificadores numéricos estables.

**IDs jerárquicos** (claves oficiales INEGI y SEPOMEX, iguales en cualquier instancia):
- \`estado.id\` = clave INEGI del estado (1–32)
- \`municipio.id\` = estado × 1000 + clave del municipio (p. ej. 9015 = Cuauhtémoc, CDMX)
- \`asentamiento.id\` = municipio × 100000 + id_asenta_cpcons (p. ej. 901500930)

Guarda solo \`asentamiento.id\` en tu base de datos: \`id / 100000\` es el municipio y \`id / 100000000\` el estado
(división entera); \`GET /api/v2/asentamientos/{id}\` devuelve el resto.

Búsqueda \`q\` sin acentos ni mayúsculas, por coincidencia parcial (mínimo 3 caracteres).`,
  },
  servers: [{ url: '/' }],
  tags: [
    { name: 'Códigos postales' },
    { name: 'Asentamientos' },
    { name: 'Municipios' },
    { name: 'Ciudades', description: 'La clave de ciudad de SEPOMEX no es única; no la uses como llave entre sistemas.' },
    { name: 'Estados' },
    { name: 'Catálogo' },
    { name: 'v1 (legado)', description: 'Compatibilidad con la versión 1. Usa /api/v2 en integraciones nuevas.' },
  ],
  paths: {
    '/api/v2/cp/{cp}': {
      get: {
        tags: ['Códigos postales'],
        summary: 'Estado, municipio y asentamientos de un código postal',
        parameters: [{
          name: 'cp', in: 'path', required: true,
          description: '5 dígitos (se acepta sin el cero inicial)',
          schema: { type: 'string', pattern: '^[0-9]{4,5}$', example: '06600' },
        }],
        responses: {
          200: json(schema('CodigoPostal')),
          400: error('Código postal inválido'),
          404: error('Código postal no encontrado'),
        },
      },
    },
    '/api/v2/asentamientos': collection('Asentamientos', 'Buscar o listar asentamientos (colonias)', 'Asentamiento', ['estado', 'municipio', 'ciudad']),
    '/api/v2/asentamientos/{id}': item('Asentamientos', 'Resolver un asentamiento por id', 'Asentamiento', idPath('Id de asentamiento', 901500930)),
    '/api/v2/municipios': collection('Municipios', 'Buscar o listar municipios', 'Lugar', ['estado']),
    '/api/v2/municipios/{id}': item('Municipios', 'Municipio por id', 'Lugar', idPath('Clave INEGI del municipio', 9015)),
    '/api/v2/ciudades': collection('Ciudades', 'Buscar o listar ciudades', 'Lugar', ['estado']),
    '/api/v2/ciudades/{id}': item('Ciudades', 'Ciudad por id', 'Lugar', idPath('Id de ciudad', 906)),
    '/api/v2/estados': collection('Estados', 'Listar estados con su bounding box', 'Estado', []),
    '/api/v2/estados/{id}': item('Estados', 'Estado por id', 'Estado', idPath('Clave INEGI del estado', 9)),
    '/api/v2/catalogo': {
      get: {
        tags: ['Catálogo'],
        summary: 'Versión y huella del catálogo cargado (para comparar instancias)',
        responses: { 200: json(schema('Catalogo')) },
      },
    },
    '/health': {
      get: {
        tags: ['Catálogo'],
        summary: 'Estado del servicio para balanceadores y Kubernetes',
        responses: {
          200: json({
            type: 'object',
            properties: {
              status: { type: 'string', example: 'ok' },
              catalogo: { type: 'object', properties: { fecha: { type: 'string' }, hash: { type: 'string' } } },
            },
          }),
          503: json({ type: 'object', properties: { status: { type: 'string', example: 'error' } } }, 'La base no responde'),
        },
      },
    },
    '/api/codigo-postal/{cp}': legacy('Código postal exacto', [{
      name: 'cp', in: 'path', required: true, schema: { type: 'string', pattern: '^[0-9]{5}$', example: '06600' },
    }], false),
    '/api/estado': legacy('Listar estados'),
    '/api/estado/{query}': legacy('Asentamientos de los estados que coinciden', [query('query')]),
    '/api/municipio': legacy('Listar municipios'),
    '/api/municipio/{query}': legacy('Asentamientos de los municipios que coinciden', [query('query')]),
    '/api/ciudad': legacy('Listar ciudades'),
    '/api/ciudad/{query}': legacy('Asentamientos de las ciudades que coinciden', [query('query')]),
    '/api/colonia': legacy('Listar colonias'),
    '/api/colonia/{query}': legacy('Buscar colonias', [query('query')]),
    '/api/bbox/{estado}': {
      get: {
        tags: ['v1 (legado)'],
        deprecated: true,
        summary: 'Bounding box de un estado por nombre',
        parameters: [query('estado')],
        responses: { 200: json(schema('BboxV1')), 400: error('Búsqueda inválida'), 404: error('Estado no encontrado') },
      },
    },
  },
  components: {
    parameters: {
      q: { name: 'q', in: 'query', description: 'Texto a buscar (mínimo 3 caracteres)', schema: { type: 'string', minLength: 3 } },
      estado: { name: 'estado', in: 'query', description: 'Id del estado', schema: { type: 'integer', example: 9 } },
      municipio: { name: 'municipio', in: 'query', description: 'Id del municipio', schema: { type: 'integer', example: 9015 } },
      ciudad: { name: 'ciudad', in: 'query', description: 'Id de la ciudad', schema: { type: 'integer' } },
      page: { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1, default: 1 } },
      per_page: { name: 'per_page', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 500, default: 50 } },
      per_page_v1: { name: 'per_page', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 200, default: 50 } },
    },
    schemas: {
      Ref: ref,
      Meta: {
        type: 'object',
        properties: {
          page: { type: 'integer' },
          per_page: { type: 'integer' },
          total: { type: 'integer' },
          total_pages: { type: 'integer' },
        },
      },
      Error: { type: 'object', properties: { message: { type: 'string' } } },
      Estado: {
        type: 'object',
        properties: {
          id: { type: 'integer', example: 9 },
          nombre: { type: 'string', example: 'Ciudad de México' },
          bbox: {
            type: 'array', items: { type: 'number' }, minItems: 4, maxItems: 4,
            description: '[min_lng, min_lat, max_lng, max_lat] (orden GeoJSON)',
          },
        },
      },
      Lugar: {
        type: 'object',
        properties: { id: { type: 'integer' }, nombre: { type: 'string' }, estado: schema('Ref') },
      },
      Asentamiento: {
        type: 'object',
        properties: {
          id: { type: 'integer', example: 901500930 },
          nombre: { type: 'string', example: 'Juárez' },
          cp: { type: 'string', example: '06600' },
          tipo: { type: 'string', example: 'Colonia' },
          zona: { type: 'string', example: 'Urbano' },
          ciudad: { oneOf: [schema('Ref'), { type: 'null' }] },
          municipio: schema('Ref'),
          estado: schema('Ref'),
        },
      },
      CodigoPostal: {
        type: 'object',
        properties: {
          cp: { type: 'string', example: '06600' },
          estado: schema('Ref'),
          municipio: schema('Ref'),
          asentamientos: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'integer' },
                nombre: { type: 'string' },
                tipo: { type: 'string' },
                zona: { type: 'string' },
                ciudad: { oneOf: [schema('Ref'), { type: 'null' }] },
              },
            },
          },
        },
      },
      Catalogo: {
        type: 'object',
        properties: {
          esquema: { type: 'integer' },
          fecha: { type: 'string', format: 'date', description: 'Fecha del archivo de SEPOMEX usado' },
          hash: { type: 'string', description: 'SHA-256 de los datos; igual en instancias con el mismo catálogo' },
          generado: { type: 'string', format: 'date-time' },
          registros: {
            type: 'object',
            properties: {
              estados: { type: 'integer' },
              municipios: { type: 'integer' },
              ciudades: { type: 'integer' },
              asentamientos: { type: 'integer' },
              codigos_postales: { type: 'integer' },
            },
          },
        },
      },
      FilaV1: {
        type: 'object',
        properties: {
          d_codigo: { type: 'string' },
          d_estado: { type: 'string' },
          d_ciudad: { type: 'string' },
          D_mnpio: { type: 'string' },
          d_asenta: { type: 'string' },
          d_tipo_asenta: { type: 'string' },
        },
      },
      BboxV1: {
        type: 'object',
        properties: {
          bbox: {
            type: 'object',
            properties: {
              estado: { type: 'string' },
              min_lat: { type: 'number' },
              max_lat: { type: 'number' },
              min_lng: { type: 'number' },
              max_lng: { type: 'number' },
            },
          },
        },
      },
    },
  },
};
