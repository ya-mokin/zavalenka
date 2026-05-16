# syntax=docker/dockerfile:1
# Сборка: shared + server (tsc) + client (vite). Запуск: один процесс node, статика + Socket.IO.
FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json ./

COPY shared ./shared
COPY server ./server
COPY client ./client

# В контейнере workspace:* иногда даёт EUNSUPPORTEDPROTOCOL — используем file:.
RUN sed -i 's#"@zavalinka/shared": "workspace:\*"#"@zavalinka/shared": "file:../shared"#' server/package.json client/package.json

RUN npm install

# Пустое значение — клиент подключается к тому же origin (см. client/src/config.ts).
ARG VITE_SOCKET_URL=
ENV VITE_SOCKET_URL=$VITE_SOCKET_URL
# Опционально: метка в футере (иначе версия из package.json + время сборки).
ARG VITE_APP_BUILD=
ENV VITE_APP_BUILD=$VITE_APP_BUILD

RUN npm run build
RUN npm prune --omit=dev

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=8080

RUN addgroup -g 1001 -S nodejs && adduser -S nodejs -u 1001

COPY --from=builder --chown=nodejs:nodejs /app/package.json ./
COPY --from=builder --chown=nodejs:nodejs /app/node_modules ./node_modules
COPY --from=builder --chown=nodejs:nodejs /app/server/package.json ./server/
COPY --from=builder --chown=nodejs:nodejs /app/server/dist ./server/dist
COPY --from=builder --chown=nodejs:nodejs /app/client/dist ./client/dist

USER nodejs
EXPOSE 8080
CMD ["node", "server/dist/index.js"]
