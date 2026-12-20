# Backquery Studio: the web app and the API in one image. Postgres runs in its own container (see docker-compose.yml).
# Two stages: "build" has all the tools; the final image has only Node and the built files.

# ---- Stage 1: install, then build the web app (static files) and the server (one bundled .mjs file) ----
FROM node:22-slim AS build
WORKDIR /app

# Copy only the package manifests first: Docker caches this layer, so `npm ci` reruns only when dependencies change.
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
RUN npm ci

COPY tsconfig.base.json ./
COPY packages packages
COPY apps apps
# The git commit shown in Settings › About. The build has no .git folder, so `npm run app:up` passes it in.
ARG APP_COMMIT=""
ENV APP_COMMIT=$APP_COMMIT
RUN npm run build -w @backquery/web && npm run build -w @backquery/server

# ---- Stage 2: the runtime image. No node_modules, no TypeScript, no source code, and no secrets. ----
FROM node:22-slim
ENV NODE_ENV=production
WORKDIR /app

COPY --from=build /app/apps/server/dist apps/server/dist
COPY --from=build /app/apps/server/drizzle apps/server/drizzle
COPY --from=build /app/apps/web/dist apps/web/dist

# Run as the unprivileged "node" user that the base image provides, with a folder it can write logs to.
RUN mkdir -p /app/logs && chown node:node /app/logs
USER node

# Inside a container the server must listen on all of the container's interfaces, or Docker can't forward
# traffic to it. docker-compose.yml still publishes the port on 127.0.0.1 only, so on your machine it stays local.
ENV HOST=0.0.0.0 \
    PORT=3001 \
    STATIC_DIR=apps/web/dist \
    MIGRATE_ON_START=true
EXPOSE 3001

# Healthy once the server answers on the container's network address, the one Docker forwards to.
# (Asking 127.0.0.1 would pass even if the server listened on loopback only, where Docker can't reach it.)
# Any HTTP answer counts, including the Host check's 403: this checks reachability, not the allowlist.
HEALTHCHECK --interval=5s --timeout=3s --start-period=10s --retries=10 \
  CMD ["node", "-e", "fetch('http://' + require('node:os').hostname() + ':3001/api/settings').then(() => process.exit(0), () => process.exit(1))"]

CMD ["node", "--enable-source-maps", "apps/server/dist/server.mjs"]
