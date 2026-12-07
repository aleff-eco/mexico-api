# Changelog

Todas las versiones siguen [versionado semántico](https://semver.org/lang/es/).

## [2.0.0] - Sin publicar

### Agregado

- API v2 en `/api/v2` con IDs jerárquicos derivados de las claves de INEGI y SEPOMEX.
- `scripts/build-db.js` para reconstruir la base desde el TXT oficial, con validaciones y sello SHA-256 del catálogo.
- Páginas HTML por código postal, municipio y estado, buscador global (CP, colonia, municipio o estado, solos o combinados) y sitemaps.
- `MODO` (`sitio`, `microservicio`, `local`) con valores predefinidos, y las variables `PUBLIC_SITE`, `RATE_LIMIT=0`, `CORS_ORIGIN` y `LOG_REQUESTS` para ajustarlos.
- `GET /health`, apagado limpio con `SIGTERM`, `Dockerfile` con variantes `api` y `sitio`, y `docker-compose.yml`.
- Pruebas de integridad y de la API, y CI en GitHub Actions.

### Cambiado

- v1 queda como legado: listas con máximo 200 filas por página, una fila por entidad y encabezados `Deprecation`.
- `TRUST_PROXY` ya no tiene valor por defecto.
- El servidor arranca con `src/server.js`; `node src/app.js` ya no levanta el servidor.

### Eliminado

- `src/db/data.json` y los scripts de importación de la v1.
