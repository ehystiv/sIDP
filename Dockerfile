###################
# BUILD
###################
# Node 24 is the current LTS line. Odd majors (25, 27, ...) are short-lived
# "Current" releases, and Node 25+ no longer bundles corepack.
FROM node:25-alpine AS build

# corepack reads the pnpm version from "packageManager" in package.json.
# Installing it from npm keeps this working on Node versions that no longer
# bundle it.
RUN npm install -g corepack@latest && corepack enable

# Required to compile native addons (argon2, unrs-resolver) when no prebuilt
# binary matches the platform
RUN apk add --no-cache python3 make g++

# Needed by pnpm for non-interactive destructive operations (prune)
ENV CI=true

WORKDIR /app

# Fetch backend deps into the virtual store (only the lockfile and workspace
# settings are needed, so this layer is invalidated only when they change)
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm fetch

RUN pnpm install --frozen-lockfile --offline

# Copy source and build backend + frontend SPA
COPY . .
RUN pnpm run build:all

# Strip devDependencies before copying to the production image
ENV NODE_ENV=production
RUN pnpm prune --prod

###################
# PRODUCTION
###################
FROM node:25-alpine AS production

ENV NODE_ENV=production

WORKDIR /app

# node_modules contains native binaries compiled for Alpine — both stages
# use the same image so the binaries are compatible
COPY --chown=node:node --from=build /app/package.json ./package.json
COPY --chown=node:node --from=build /app/node_modules ./node_modules
COPY --chown=node:node --from=build /app/dist ./dist
# ServeStaticModule resolves join(__dirname, '..', 'frontend', 'dist') → /app/frontend/dist
COPY --chown=node:node --from=build /app/frontend/dist ./frontend/dist

USER node

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT:-3000}/api/health" > /dev/null || exit 1

CMD ["node", "dist/main.js"]
