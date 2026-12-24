# Stage 1: Install full dependencies with locked Bun version and build frontend + backend
FROM oven/bun:1.4.5 AS builder
WORKDIR /app

COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

COPY . .
RUN bun run build

# Stage 2: Install production-only dependencies strictly from bun.lock
FROM oven/bun:1.4.5 AS prod-deps
WORKDIR /app

COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production

# Stage 3: Minimal Node.js 22 runtime image
FROM node:22-slim AS runner
WORKDIR /app

ENV NODE_ENV=production

COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules
COPY --chown=node:node package.json ./
COPY --from=builder --chown=node:node /app/dist ./dist
COPY --from=builder --chown=node:node /app/server.js ./server.js

USER node

EXPOSE 8080

CMD ["node", "server.js"]
