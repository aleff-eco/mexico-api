FROM node:22-bookworm-slim AS api

ENV NODE_ENV=production PORT=3000 MODO=microservicio
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY src ./src
COPY data/mexico.db ./data/mexico.db

USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s \
  CMD ["node", "-e", "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "src/server.js"]

FROM api AS sitio

ENV MODO=sitio
COPY public ./public
