import { app } from './app.js';
import { db } from './db.js';

const port = Number(process.env.PORT) || 3000;
const server = app.listen(port, () => console.log(`México API en http://localhost:${port} (modo ${app.locals.modo})`));

function shutdown(signal) {
  if (app.locals.closing) return;
  console.log(`${signal} recibido, cerrando conexiones`);
  app.locals.closing = true;
  server.close(() => {
    db.close();
    process.exit(0);
  });
  server.closeIdleConnections();
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
