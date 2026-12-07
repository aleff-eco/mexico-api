<img align="right" src="https://visitor-badge.laobi.icu/badge?page_id=aleff-eco.mexico-api" />

# México API

API REST open-source del Catálogo Nacional de Códigos Postales de SEPOMEX: estados, municipios, ciudades, colonias y códigos postales en JSON, con **IDs numéricos estables** y respuestas en milisegundos. En línea desde 2025.

**Sitio:** [mexico-api.devaleff.com](https://mexico-api.devaleff.com) · **Docs interactivas:** [`/docs`](https://mexico-api.devaleff.com/docs) · **Autor:** [devaleff.com](https://devaleff.com)

---

## IDs: guarda un solo número

Cada ubicación tiene un ID entero que sale de las claves oficiales de INEGI y SEPOMEX. No hay autoincrementales: cualquier instancia construida con el mismo archivo de SEPOMEX produce exactamente los mismos IDs.

| Nivel | Fórmula | Ejemplo |
|-------|---------|---------|
| Estado | clave INEGI (1–32) | `9` Ciudad de México |
| Municipio | `estado × 1000 + clave del municipio` (clave INEGI de 5 dígitos) | `9015` Cuauhtémoc |
| Asentamiento | `municipio × 100000 + id_asenta_cpcons` | `901500930` Col. Juárez |

En tu base de datos basta una columna con el `asentamiento_id`: `BIGINT`, o `INT UNSIGNED` en MySQL (el ID más alto posible es 3,299,999,999). Todo lo demás se deriva:

```js
const municipio = Math.floor(id / 100000);     // 9015
const estado = Math.floor(id / 100000000);     // 9
```

```http
GET /api/v2/asentamientos/901500930   → nombre, CP, tipo, zona, ciudad, municipio y estado
```

Los IDs se conservan entre actualizaciones de SEPOMEX: un asentamiento mantiene su `id_asenta_cpcons` aunque cambie de posición en el archivo.

El asentamiento ocupa 5 dígitos aunque SEPOMEX hoy usa 4 (ya hay claves en 9999), para que el formato no cambie si amplían la clave.

> **Ciudades:** la clave de ciudad de SEPOMEX no es única (en San Luis Potosí la clave `01` es "Ciudad Valles" y también "Villa de Pozos"). El ID de ciudad es `estado × 100 + clave`; si la clave se repite, el nombre adicional toma el ID de su primer asentamiento (Villa de Pozos: `2405900001`). Sirve para filtrar, pero no lo uses como llave entre sistemas: usa estado, municipio o asentamiento.

---

## Endpoints v2

| Método | Ruta | Descripción |
|--------|------|-------------|
| `GET` | `/api/v2/cp/:cp` | Estado, municipio y asentamientos de un CP (acepta `6600` o `06600`) |
| `GET` | `/api/v2/asentamientos` | Busca o lista asentamientos. Filtros: `q`, `estado`, `municipio`, `ciudad` |
| `GET` | `/api/v2/asentamientos/:id` | Resuelve un ID de asentamiento |
| `GET` | `/api/v2/municipios` | Busca o lista municipios. Filtros: `q`, `estado` |
| `GET` | `/api/v2/municipios/:id` | Municipio por clave INEGI |
| `GET` | `/api/v2/ciudades` | Busca o lista ciudades. Filtros: `q`, `estado` |
| `GET` | `/api/v2/ciudades/:id` | Ciudad por ID |
| `GET` | `/api/v2/estados` | Estados con bounding box `[min_lng, min_lat, max_lng, max_lat]` |
| `GET` | `/api/v2/estados/:id` | Estado por clave INEGI |
| `GET` | `/api/v2/catalogo` | Fecha, huella (hash) y conteos del catálogo cargado |
| `GET` | `/docs` | Swagger UI |
| `GET` | `/health` | Estado del servicio y sello del catálogo cargado |

- `q` busca por coincidencia parcial, sin acentos ni mayúsculas, mínimo 3 caracteres: `?q=benito juarez`.
- Las listas se paginan con `?page=1&per_page=50` (máximo 500) y responden `{ meta, data }`.
- Estados, municipios y ciudades se ordenan alfabéticamente; los asentamientos, por ID (estado → municipio).

### Ejemplos

```http
GET /api/v2/cp/06600
```

```json
{
  "cp": "06600",
  "estado": { "id": 9, "nombre": "Ciudad de México" },
  "municipio": { "id": 9015, "nombre": "Cuauhtémoc" },
  "asentamientos": [
    {
      "id": 901500930,
      "nombre": "Juárez",
      "tipo": "Colonia",
      "zona": "Urbano",
      "ciudad": { "id": 906, "nombre": "Ciudad de México" }
    }
  ]
}
```

```http
GET /api/v2/municipios?estado=9            → las 16 alcaldías de la CDMX
GET /api/v2/asentamientos?municipio=9015   → colonias de Cuauhtémoc
GET /api/v2/asentamientos?q=condesa&estado=9
```

### Endpoints v1 (legado)

Solo se mantienen por compatibilidad y no recibirán funciones nuevas: usa v2. Responden con la forma original (`d_codigo`, `d_asenta`, `D_mnpio`, …), pero las listas devuelven máximo 200 filas por página y una fila por municipio, ciudad o colonia, así que un nombre puede repetirse. Cada respuesta incluye los encabezados `Deprecation` y `Link`.

| Ruta | Descripción |
|------|-------------|
| `/api/codigo-postal/:cp` | Código postal exacto (5 dígitos) |
| `/api/estado`, `/api/estado/:query` | Lista o busca por estado (mín. 4 caracteres) |
| `/api/municipio`, `/api/municipio/:query` | Lista o busca por municipio |
| `/api/ciudad`, `/api/ciudad/:query` | Lista o busca por ciudad |
| `/api/colonia`, `/api/colonia/:query` | Lista o busca colonias |
| `/api/bbox/:estado` | Bounding box de un estado por nombre |

---

## Páginas para el público

Además de la API, el sitio publica una página por cada código postal, municipio y estado. Están pensadas para que cualquier persona encuentre su código postal desde Google, y para que los desarrolladores vean ahí mismo cómo pedir ese dato a la API.

| Ruta | Contenido |
|------|-----------|
| `/cp/06600` | Colonias del CP con tipo, zona, ciudad e ID, CPs cercanos y el JSON de la API |
| `/municipio/9015-cuauhtemoc` | Todos los CPs y colonias del municipio, con filtro |
| `/estado/9-ciudad-de-mexico` | Municipios del estado con su número de CPs y colonias |
| `/estados` | Los 32 estados |
| `/buscar?q=condesa cuauhtémoc` | Busca con lo que se sepa: CP, colonia, municipio o estado, solos o combinados |
| `/sitemap.xml` | Índice de sitemaps con todas las páginas |

Las páginas se generan en el servidor desde la misma base, con título, descripción, migas y datos estructurados de schema.org. Si el nombre en la URL no coincide, redirigen a la URL canónica.

---

## Instalación

Requiere [Node.js](https://nodejs.org/) 22.9 o superior.

```bash
git clone https://github.com/aleff-eco/mexico-api.git
cd mexico-api
npm install
cp .env.example .env
npm start
```

El servidor queda en `http://localhost:3000`. La base `data/mexico.db` ya viene en el repositorio; no hace falta generarla para arrancar.

En Render u otro host usa `npm start` (o `node src/server.js`) como comando de inicio; `node src/app.js` ya no levanta el servidor. Detrás de un proxy define `TRUST_PROXY` (ver variables de entorno).

---

## Despliegue en tu empresa

México API se puede usar como microservicio privado: es de solo lectura, no guarda estado y no depende de servicios externos. Cada instancia trae su propia base SQLite, así que escala agregando réplicas sin coordinarlas.

### Con Docker

```bash
docker compose up -d --build
curl localhost:3000/health
```

El `Dockerfile` tiene dos variantes:

| Variante | Comando | Contenido |
|---|---|---|
| `api` | `docker build --target api -t mexico-api:api .` | Solo la API en `MODO=microservicio`, sin la carpeta `public/` |
| `sitio` (por defecto) | `docker build -t mexico-api .` | API y sitio público en `MODO=sitio` |

`docker-compose.yml` usa la variante `api` con sistema de archivos de solo lectura y sin privilegios de Linux. Sin Compose:

```bash
docker build --target api -t mexico-api:api .
docker run -d -p 3000:3000 --read-only mexico-api:api
```

Ambas imágenes corren como usuario sin privilegios e incluye un `HEALTHCHECK` contra `/health`. Para usar un catálogo más nuevo sin reconstruir la imagen, monta tu base y apunta `DB_PATH` a ella: `-v /ruta/mexico.db:/data/mexico.db:ro -e DB_PATH=/data/mexico.db`.

### Recomendaciones

- **Fija una versión:** usa un tag de release (`v2.0.0`) en lugar de `main`. Los cambios de cada versión están en `CHANGELOG.md`.
- **Salud:** `GET /health` responde `200` con la fecha y el sello del catálogo, o `503` si la base no responde. Úsalo en Kubernetes (`livenessProbe` y `readinessProbe`) o en tu balanceador.
- **Despliegues sin cortes:** con `SIGTERM` el servidor deja de aceptar conexiones, termina las solicitudes en curso y sale; a los 10 segundos sale de todos modos.
- **Red interna:** con `MODO=microservicio` no hay HTML ni enlaces externos. Restringe `CORS_ORIGIN` si lo consumen navegadores.
- **Actualizar el catálogo:** reconstruye la base con `npm run build-db` y compara el sello entre instancias con `/api/v2/catalogo`.
- **Seguridad:** la base se abre en solo lectura y todas las consultas son preparadas. Reporta vulnerabilidades según `SECURITY.md`.
- **Datos:** el código es MIT, pero el catálogo es de Correos de México y no permite su comercialización. Puedes usarlo dentro de tu empresa; no lo revendas.

---

## Actualizar el catálogo de SEPOMEX

1. **Descarga** el catálogo en formato TXT desde el [portal de Correos de México](https://www.correosdemexico.gob.mx/SSLServicios/ConsultaCP/Descarga.aspx) (todos los estados).
2. **Descomprime** `CPdescarga.txt` en la carpeta `data/` del proyecto: `data/CPdescarga.txt`.
3. **Detén** el servidor si está corriendo: en Windows la base abierta no se puede reemplazar.
4. **Reconstruye** la base indicando la fecha de publicación del catálogo (unos segundos; reemplaza `data/mexico.db` al terminar):

   ```bash
   npm run build-db 2026-12-05
   ```

   Sin fecha se usa la fecha de modificación del TXT, que cambia al copiarlo. Acepta otra ruta de origen: `npm run build-db 2026-12-05 /ruta/CPdescarga.txt`. Al terminar imprime los conteos y el hash del catálogo, avisa si SEPOMEX trae inconsistencias menores (por ejemplo, claves de ciudad repetidas) y se detiene sin tocar la base si un CP pertenece a más de un municipio.
5. **Verifica** que la instancia responde bien:

   ```bash
   npm test
   ```

6. **Arranca** el servidor de nuevo con `npm start`.

### Comparar instancias

`GET /api/v2/catalogo` devuelve la huella de los datos cargados:

```json
{
  "esquema": 2,
  "fecha": "2026-12-05",
  "hash": "b16cad1af76064e8f3fab4c4faab8ce7e5d032b25d24cc26e37429356938a80e",
  "generado": "2026-12-07T03:20:56.834Z",
  "registros": { "estados": 32, "municipios": 2478, "ciudades": 674, "asentamientos": 159589, "codigos_postales": 31852 }
}
```

Dos instancias con el mismo `hash` tienen exactamente los mismos datos e IDs, sin importar quién ni cuándo generó la base. `fecha` es la fecha del archivo de SEPOMEX usado y `generado`, el momento de la construcción.

```bash
curl -s https://instancia-a/api/v2/catalogo | jq -r .hash
curl -s https://instancia-b/api/v2/catalogo | jq -r .hash
```

---

## Variables de entorno

| Variable | Por defecto | Uso |
|----------|-------------|-----|
| `MODO` | `sitio` | Valores predefinidos para `PUBLIC_SITE`, `RATE_LIMIT` y `LOG_REQUESTS` (ver la tabla de abajo) |
| `PORT` | `3000` | Puerto HTTP |
| `TRUST_PROXY` | sin definir | Número de proxies delante del servidor, para obtener la IP real del cliente. Si el número no coincide, el límite deja de distinguir usuarios o se puede evadir falsificando la IP. Sin proxy déjalo vacío |
| `RATE_LIMIT` | `300` | Solicitudes por IP cada 15 minutos a `/api`. `0` lo desactiva |
| `PUBLIC_SITE` | `true` | `false` apaga la portada, las páginas HTML y los sitemaps; quedan la API, `/docs` y `/health` |
| `CORS_ORIGIN` | cualquiera | Orígenes permitidos para `/api`, separados por coma: `https://app.empresa.com,https://admin.empresa.com` |
| `LOG_REQUESTS` | `false` | `true` escribe una línea JSON por solicitud: hora, método, ruta, estado, milisegundos e IP |

| `MODO` | `PUBLIC_SITE` | `RATE_LIMIT` | `LOG_REQUESTS` | Uso |
|---|---|---|---|---|
| `sitio` | `true` | `300` | `false` | Instancia pública, como mexico-api.devaleff.com; es el valor de `.env.example` |
| `microservicio` | `false` | `0` | `true` | API privada dentro de una empresa |
| `local` | `true` | `0` | `true` | Desarrollo en tu máquina: pon `MODO=local` en tu `.env` |

Una variable definida explícitamente siempre gana sobre su modo: `MODO=microservicio` con `RATE_LIMIT=1000` aplica un límite de 1000. Un `MODO` desconocido detiene el arranque con un error.
| `DB_PATH` | `data/mexico.db` | Ruta alternativa a la base |
| `SITE_URL` | `https://mexico-api.devaleff.com` | URL pública para las URLs canónicas, los sitemaps y los ejemplos de `curl` |

---

## Rendimiento

- SQLite de solo lectura con consultas preparadas una sola vez y memoria mapeada.
- La jerarquía vive en el ID: listar las colonias de un municipio es un recorrido por rango de la llave primaria, sin índices extra.
- Búsqueda de texto con índice FTS5 de trigramas (coincidencia parcial sin recorrer la tabla).
- Respuestas de 1 a 3 ms medidas de extremo a extremo en local; `Cache-Control` de un día y `ETag` para que un CDN sirva las repetidas.

---

## Estructura

```
mexico-api/
├── data/
│   ├── mexico.db          # Base generada (versionada)
│   ├── bbox.json          # Bounding boxes por clave INEGI
│   └── CPdescarga.txt     # Fuente de SEPOMEX (no versionada)
├── public/                # CSS, JS, logo y fuentes (OFL)
├── scripts/
│   └── build-db.js        # CPdescarga.txt → mexico.db
├── src/
│   ├── app.js             # Express y middlewares
│   ├── server.js          # Arranque del servidor
│   ├── db.js              # Conexión SQLite de solo lectura
│   ├── http.js            # Errores, validación y paginación
│   ├── openapi.js         # Especificación OpenAPI 3.1
│   ├── lib/normalize.js   # Normalización de texto
│   ├── routes/
│   │   ├── v2.js
│   │   ├── v1.js          # Compatibilidad
│   │   └── pages.js       # Páginas HTML y sitemaps
│   └── views/
│       ├── layout.js      # Plantilla común: head, menú y pie
│       ├── html.js        # Escape de HTML y formatos
│       └── home.html      # Contenido de la portada
└── test/
    └── api.test.js
```

## Scripts

| Script | Descripción |
|--------|-------------|
| `npm start` | Servidor |
| `npm run dev` | Servidor con recarga automática |
| `npm run build-db` | Genera `data/mexico.db` desde `data/CPdescarga.txt` |
| `npm test` | Pruebas de integridad de datos y de la API |

## Errores

Todas las respuestas de error son JSON con `message`:

| Código | Causa |
|--------|-------|
| `400` | Parámetro inválido (CP mal formado, búsqueda corta, ID no numérico, `page` fuera de rango) |
| `404` | Recurso o ruta inexistente; en v1 también búsquedas sin resultados |
| `429` | Límite de solicitudes excedido |
| `500` | Error interno |

En v2 una búsqueda sin resultados responde `200` con `data: []`.

---

## Datos

- **Fuente:** Catálogo Nacional de Códigos Postales, SEPOMEX / Correos de México.
- **Cobertura:** 32 estados · 2,478 municipios · 674 ciudades · 159,589 asentamientos · 31,852 códigos postales (catálogo del 5 de diciembre de 2026).

## Licencia

MIT © 2025–2026 Aleff Espinosa Cordova. Consulta el archivo `LICENSE`.

> El Catálogo Nacional de Códigos Postales es propiedad de Correos de México. No está permitida su comercialización total o parcial.
