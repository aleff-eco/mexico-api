import { html, raw } from './html.js';

export const SITE_URL = (process.env.SITE_URL || 'https://mexico-api.devaleff.com').replace(/\/$/, '');

const SPRITE = raw(`<svg class="visually-hidden" aria-hidden="true">
    <symbol id="i-copy" viewBox="0 0 24 24">
      <rect width="13" height="13" x="9" y="9" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </symbol>
    <symbol id="i-check" viewBox="0 0 24 24">
      <path d="M20 6 9 17l-5-5" />
    </symbol>
    <symbol id="i-book" viewBox="0 0 24 24">
      <path d="M12 7v14" />
      <path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z" />
    </symbol>
    <symbol id="i-github" viewBox="0 0 24 24">
      <path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.4 5.4 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4" />
      <path d="M9 18c-4.51 2-5-2-7-2" />
    </symbol>
    <symbol id="i-globe" viewBox="0 0 24 24">
      <circle cx="12" cy="12" r="10" />
      <path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20" />
      <path d="M2 12h20" />
    </symbol>
    <symbol id="i-linkedin" viewBox="0 0 24 24">
      <path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z" />
      <rect width="4" height="12" x="2" y="9" />
      <circle cx="4" cy="4" r="2" />
    </symbol>
    <symbol id="i-seal" viewBox="0 0 24 24">
      <path d="M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z" />
      <path d="m9 12 2 2 4-4" />
    </symbol>
    <symbol id="i-search" viewBox="0 0 24 24">
      <circle cx="11" cy="11" r="8" />
      <path d="m21 21-4.3-4.3" />
    </symbol>
    <symbol id="i-chevron" viewBox="0 0 24 24">
      <path d="m9 18 6-6-6-6" />
    </symbol>
    <symbol id="i-share" viewBox="0 0 24 24">
      <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" />
      <path d="m16 6-4-4-4 4" />
      <path d="M12 2v13" />
    </symbol>
  </svg>`);

const MENU = [
  ['/', 'Consulta'],
  ['/estados', 'Estados'],
  ['/buscar', 'Buscar'],
  ['/#endpoints', 'Para desarrolladores'],
];

const ldJson = (data) => raw(JSON.stringify(data).replace(/</g, '\\u003c'));

export function breadcrumbs(items) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map(([path, name], i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name,
      item: `${SITE_URL}${path}`,
    })),
  };
}

export function migas(items) {
  return html`<nav class="migas" aria-label="Ruta">
          <ol>
            ${items.map(([path, name], i) => (i === items.length - 1
              ? html`<li><span aria-current="page">${name}</span></li>`
              : html`<li><a href="${path}">${name}</a></li>`))}
          </ol>
        </nav>`;
}

export function layout({
  title,
  description,
  path,
  main,
  menu = MENU,
  jsonLd = [],
  scripts = ['/sitio.js'],
  index = true,
  skip = '#contenido',
}) {
  const url = `${SITE_URL}${path}`;
  return html`<!DOCTYPE html>
<html lang="es">

<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <title>${title}</title>
  <meta name="description" content="${description}">
  <meta name="author" content="Aleff Espinosa Cordova">
  <meta name="robots" content="${index ? 'index,follow,max-image-preview:large' : 'noindex,follow'}">
  <meta name="color-scheme" content="light">
  <meta name="theme-color" content="#7a1c3b">
  <link rel="canonical" href="${url}">
  <link rel="icon" href="/favicon.ico">
  <link rel="apple-touch-icon" href="/logo.png">
  <link rel="preload" href="/fonts/montserrat.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="preload" href="/fonts/noto-sans.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="/styles.css">
  <meta property="og:type" content="website">
  <meta property="og:locale" content="es_MX">
  <meta property="og:site_name" content="México API">
  <meta property="og:url" content="${url}">
  <meta property="og:title" content="${title}">
  <meta property="og:description" content="${description}">
  <meta property="og:image" content="${SITE_URL}/og-image.png">
  <meta property="og:image:width" content="1024">
  <meta property="og:image:height" content="1024">
  <meta property="og:image:alt" content="Logo de México API">
  <meta name="twitter:card" content="summary">
  <meta name="twitter:title" content="${title}">
  <meta name="twitter:description" content="${description}">
  <meta name="twitter:image" content="${SITE_URL}/og-image.png">
  ${jsonLd.map((data) => html`<script type="application/ld+json">${ldJson(data)}</script>
  `)}${scripts.map((src) => html`<script src="${src}" defer></script>
  `)}
</head>

<body>
  ${SPRITE}

  <a class="skip" href="${skip}">Ir al contenido</a>

  <header class="masthead">
    <div class="wrap masthead-row">
      <a class="brand" href="/">
        <img src="/logo.png" width="44" height="44" alt="">
        <span>
          <strong>México API</strong>
          <small>Códigos postales de México</small>
        </span>
      </a>
      <div class="utilities">
        <a class="button outlined" href="/docs">
          <svg class="icon" aria-hidden="true"><use href="#i-book" /></svg>
          <span class="label">Documentación</span>
        </a>
        <a class="icon-button" href="https://github.com/aleff-eco/mexico-api" target="_blank" rel="noopener"
          aria-label="Código en GitHub">
          <svg class="icon" aria-hidden="true"><use href="#i-github" /></svg>
        </a>
      </div>
    </div>
    <nav class="menu" aria-label="Secciones">
      <div class="wrap">
        <div class="menu-links">
          ${menu.map(([href, label]) => html`<a href="${href}"${href === path ? raw(' aria-current="page"') : ''}>${label}</a>`)}
        </div>
      </div>
    </nav>
  </header>

  <main id="contenido">
${main}
  </main>

  <footer class="footer">
    <div class="wrap footer-grid">
      <div>
        <div class="footer-brand">
          <span><img src="/logo.png" width="34" height="34" alt="" loading="lazy"></span>
          México API
        </div>
        <div class="people">
          <a href="https://github.com/aleff-eco" target="_blank" rel="noopener">
            <img src="https://github.com/aleff-eco.png?size=64" width="32" height="32" alt="" loading="lazy">
            <span>Aleff Espinosa Córdova</span>
          </a>
          <a href="https://github.com/4DRIAN0RTIZ" target="_blank" rel="noopener">
            <img src="https://github.com/4DRIAN0RTIZ.png?size=64" width="32" height="32" alt="" loading="lazy">
            <span>Adrian Ortiz</span>
          </a>
        </div>
        <p class="legal">Proyecto independiente y de código abierto, sin relación con el Gobierno de México ni con
          Correos de México. Datos del Catálogo Nacional de Códigos Postales, que no permite su comercialización. Código
          bajo licencia MIT. © 2025–${new Date().getFullYear()} Aleff Espinosa Córdova.</p>
      </div>
      <nav class="footer-links" aria-label="Enlaces">
        <a href="/estados">Códigos postales por estado</a>
        <a href="/docs">Documentación</a>
        <a href="https://github.com/aleff-eco/mexico-api" target="_blank" rel="noopener">GitHub</a>
        <a href="https://devaleff.com" target="_blank" rel="noopener">devaleff.com</a>
      </nav>
    </div>
  </footer>
</body>

</html>
`;
}
