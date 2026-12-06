# syntax=docker/dockerfile:1.7

FROM node:24-bookworm-slim AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
ENV MONGOMS_DISABLE_POSTINSTALL="1"
RUN corepack enable && corepack prepare pnpm@12.3.4 --activate

FROM base AS deps
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/shared-types/package.json ./packages/shared-types/package.json
COPY packages/shared-validation/package.json ./packages/shared-validation/package.json
COPY apps/api/package.json ./apps/api/package.json
COPY apps/dashboard/package.json ./apps/dashboard/package.json
COPY apps/mobile/package.json ./apps/mobile/package.json
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    NODE_ENV=development pnpm install --prod=false --filter @togethertrack/api... --filter @togethertrack/dashboard... --frozen-lockfile

FROM deps AS shared-builder
COPY tsconfig.base.json tsconfig.json ./
COPY packages/ ./packages/
RUN pnpm --filter @togethertrack/shared-types build \
    && pnpm --filter @togethertrack/shared-validation build

FROM shared-builder AS dashboard-builder
ARG NEXT_PUBLIC_API_BASE_URL=http://localhost:4000/api/v1
ARG NEXT_PUBLIC_MAP_TILE_URL=https://tile.openstreetmap.org/{z}/{x}/{y}.png
ENV NODE_ENV=production
ENV NEXT_PUBLIC_API_BASE_URL=${NEXT_PUBLIC_API_BASE_URL}
ENV NEXT_PUBLIC_MAP_TILE_URL=${NEXT_PUBLIC_MAP_TILE_URL}
ENV NEXT_OUTPUT_STANDALONE=true
COPY apps/dashboard/ ./apps/dashboard/
RUN pnpm --filter @togethertrack/dashboard build \
    && mkdir -p /prod/dashboard/apps/dashboard/.next \
    && cp -R apps/dashboard/.next/standalone/. /prod/dashboard/ \
    && cp -R apps/dashboard/.next/static /prod/dashboard/apps/dashboard/.next/static \
    && if [ -d apps/dashboard/public ]; then cp -R apps/dashboard/public /prod/dashboard/apps/dashboard/public; fi

FROM shared-builder AS api-builder
COPY apps/api/ ./apps/api/
RUN pnpm --filter @togethertrack/api build \
    && pnpm --filter @togethertrack/api deploy --prod --legacy /prod/api \
    && rm -rf /prod/api/src /prod/api/test /prod/api/vitest.config.ts

FROM node:24-bookworm-slim AS api
WORKDIR /app
ENV NODE_ENV=production
ENV API_HOST=0.0.0.0
ENV API_PORT=4000
COPY --chown=node:node --from=api-builder /prod/api ./
USER node
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD ["node", "-e", "fetch('http://127.0.0.1:' + (process.env.API_PORT || '4000') + '/api/v1/health').then((r) => { if (!r.ok) process.exit(1); }).catch(() => process.exit(1));"]
CMD ["node", "dist/server.js"]

FROM node:24-bookworm-slim AS dashboard
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
COPY --chown=node:node --from=dashboard-builder /prod/dashboard ./
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD ["node", "-e", "fetch('http://127.0.0.1:' + (process.env.PORT || '3000') + '/login').then((r) => { if (!r.ok) process.exit(1); }).catch(() => process.exit(1));"]
CMD ["node", "apps/dashboard/server.js"]

# Default final target when Dokploy builds ./Dockerfile as a single Application
FROM node:24-bookworm-slim AS all-in-one
WORKDIR /app
ENV NODE_ENV=production
ENV API_HOST=0.0.0.0
ENV API_PORT=4000
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
COPY --chown=node:node --from=api-builder /prod/api /app/api
COPY --chown=node:node --from=dashboard-builder /prod/dashboard /app/dashboard
COPY --chown=node:node docker/start-all.mjs /app/start-all.mjs
USER node
EXPOSE 3000 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=25s --retries=3 \
    CMD ["node", "-e", "Promise.all([fetch('http://127.0.0.1:' + (process.env.API_PORT || '4000') + '/api/v1/health'), fetch('http://127.0.0.1:' + (process.env.PORT || '3000') + '/login')]).then((rs) => { if (rs.some((r) => !r.ok)) process.exit(1); }).catch(() => process.exit(1));"]
CMD ["node", "/app/start-all.mjs"]
