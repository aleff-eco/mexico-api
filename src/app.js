import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import swaggerUi from 'swagger-ui-express';
import { join } from 'node:path';
import { HttpError } from './http.js';
import { openapi } from './openapi.js';
import v1 from './routes/v1.js';
import v2 from './routes/v2.js';

export const app = express();

const trustProxy = process.env.TRUST_PROXY;
if (trustProxy) app.set('trust proxy', /^\d+$/.test(trustProxy) ? Number(trustProxy) : trustProxy);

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

app.use(
  '/api',
  cors(),
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: Number.parseInt(process.env.RATE_LIMIT, 10) || 300,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { message: 'Demasiadas solicitudes, intenta de nuevo en 15 minutos.' },
  }),
  (req, res, next) => {
    res.set('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
    next();
  },
);
app.use('/api/v2', v2);
app.use('/api', v1);
app.use('/docs', swaggerUi.serve, swaggerUi.setup(openapi, { customSiteTitle: 'Documentación de la API | México API' }));
app.use(express.static(join(import.meta.dirname, '..', 'public'), {
  maxAge: '1d',
  setHeaders: (res, file) => {
    if (/\.(html|css|js)$/.test(file)) res.set('Cache-Control', 'no-cache');
  },
}));

app.use((req, res, next) => {
  next(new HttpError(404, 'Ruta no encontrada.'));
});

app.use((err, req, res, next) => {
  const status = Number.isInteger(err.status) && err.status >= 400 && err.status < 600 ? err.status : 500;
  if (status >= 500) console.error(err);
  res
    .status(status)
    .set('Cache-Control', 'no-store')
    .json({ message: status < 500 ? err.message : 'Error interno del servidor.' });
});

// ALEFF ESPINOSA CORDOVA
