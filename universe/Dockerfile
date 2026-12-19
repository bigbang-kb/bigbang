# Universe as one container: the API and the web app on port 4100.
#   docker compose up -d          (see docker-compose.yml and README.md)
# Data lives in /data (a volume); nothing else is written.

# --- build: compile the server and bundle the web app ----------------------
FROM node:22-bookworm-slim AS build
WORKDIR /app
# Only needed if better-sqlite3 has no prebuilt binary for this platform.
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 make g++ \
 && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY tsconfig.base.json tsconfig.json tsconfig.build.json vite.config.ts ./
COPY src ./src
COPY web ./web
RUN npm run build && npm prune --omit=dev --no-audit --no-fund

# --- run -------------------------------------------------------------------
FROM node:22-bookworm-slim
# git and ssh read the projects' source code; tini forwards stop signals.
RUN apt-get update \
 && apt-get install -y --no-install-recommends git openssh-client ca-certificates tini \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production \
    UNIVERSE_DATA_DIR=/data \
    UNIVERSE_IN_CONTAINER=true
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
# Owned by the unprivileged user, so new volumes mounted here are too.
RUN mkdir -p /data/sources && chown -R node:node /data
USER node
EXPOSE 4100
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.UNIVERSE_PORT||4100)+'/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "dist/server/main.js"]
