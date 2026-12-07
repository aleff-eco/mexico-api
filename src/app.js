import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import swaggerUi from 'swagger-ui-express';
import { join } from 'node:path';
import { sql } from './db.js';
import { HttpError } from './http.js';
import { openapi } from './openapi.js';
import v1 from './routes/v1.js';
import v2, { catalogo } from './routes/v2.js';
import pages, { paginaError } from './routes/pages.js';

const integer = (value, fallback) => {
  const number = Number.parseInt(value ?? '', 10);
  return Number.isNaN(number) ? fallback : number;
};

const enabled = (value, fallback) => (value === undefined || value === '' ? fallback : !/^(false|0|no|off)$/i.test(value));

function logRequests(req, res, next) {
  if (req.path === '/health') return next();
  const start = process.hrtime.bigint();
  res.on('finish', () => {
    console.log(JSON.stringify({
      time: new Date().toISOString(),
      method: req.method,
      path: req.originalUrl,
      status: res.statusCode,
      ms: Math.round(Number(process.hrtime.bigint() - start) / 1e4) / 100,
      ip: req.ip,
    }));
  });
  next();
}

export const MODOS = {
  sitio: { PUBLIC_SITE: 'true', RATE_LIMIT: '300', LOG_REQUESTS: 'false' },
  microservicio: { PUBLIC_SITE: 'false', RATE_LIMIT: '0', LOG_REQUESTS: 'true' },
  local: { PUBLIC_SITE: 'true', RATE_LIMIT: '0', LOG_REQUESTS: 'true' },
};

export function createApp(variables = process.env) {
  const modo = variables.MODO || 'sitio';
  if (!Object.hasOwn(MODOS, modo)) throw new Error(`MODO "${modo}" no existe; usa ${Object.keys(MODOS).join(', ')}`);
  const env = { ...MODOS[modo], ...Object.fromEntries(Object.entries(variables).filter(([, value]) => value !== '')) };
  const app = express();
  const publicSite = enabled(env.PUBLIC_SITE, true);
  const limit = integer(env.RATE_LIMIT, 300);
  app.locals.modo = modo;
  const origins = (env.CORS_ORIGIN ?? '').split(',').map((origin) => origin.trim()).filter(Boolean);

  if (env.TRUST_PROXY) app.set('trust proxy', /^\d+$/.test(env.TRUST_PROXY) ? Number(env.TRUST_PROXY) : env.TRUST_PROXY);
  if (enabled(env.LOG_REQUESTS, false)) app.use(logRequests);

  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        fontSrc: ["'self'"],
        imgSrc: ["'self'", "data:", "https://github.com", "https://avatars.githubusercontent.com"],
        connectSrc: ["'self'"],
        upgradeInsecureRequests: null,
      },
    },
  }));

  app.get('/health', (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (app.locals.closing) return res.status(503).json({ status: 'closing' });
    try {
      sql('SELECT 1').get();
      res.json({ status: 'ok', catalogo: { fecha: catalogo.fecha, hash: catalogo.hash } });
    } catch {
      res.status(503).json({ status: 'error' });
    }
  });

  const limitar = limit > 0 ? [rateLimit({
    windowMs: 15 * 60 * 1000,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (req, res, next) => next(new HttpError(429, 'Demasiadas solicitudes, intenta de nuevo en 15 minutos.')),
  })] : [];

  app.use(
    '/api',
    cors({ origin: origins.length ? origins : '*' }),
    ...limitar,
    (req, res, next) => {
      res.set('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
      next();
    },
  );
  app.use('/api/v2', v2);
  app.use('/api', v1);
  app.use('/docs', swaggerUi.serve, swaggerUi.setup(openapi, { customSiteTitle: 'Documentación de la API | México API' }));

  if (publicSite) {
    if (limitar.length) app.use('/buscar', ...limitar);
    app.use(pages);
    app.use(express.static(join(import.meta.dirname, '..', 'public'), {
      maxAge: '1d',
      setHeaders: (res, file) => {
        if (/\.(html|css|js)$/.test(file)) res.set('Cache-Control', 'no-cache');
      },
    }));
  }

  app.use((req, res, next) => {
    next(new HttpError(404, 'Ruta no encontrada.'));
  });

  app.use((err, req, res, next) => {
    const status = Number.isInteger(err.status) && err.status >= 400 && err.status < 600 ? err.status : 500;
    if (status >= 500) console.error(err);
    if (publicSite && !/^\/api(?:[/?]|$)/i.test(req.originalUrl)) return paginaError(res, status);
    res
      .status(status)
      .set('Cache-Control', 'no-store')
      .json({ message: status < 500 ? err.message : 'Error interno del servidor.' });
  });

  return app;
}

export const app = createApp();

// ALEFF ESPINOSA CORDOVA
