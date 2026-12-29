FROM node:22 AS builder
ARG VOCDONI_ENVIRONMENT
ENV VOCDONI_ENVIRONMENT=$VOCDONI_ENVIRONMENT
WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN corepack enable && corepack prepare pnpm@10.16.1 --activate
RUN pnpm install --frozen-lockfile --ignore-scripts

COPY . .
RUN pnpm prepare && pnpm build && pnpm prune --prod --ignore-scripts

FROM node:22-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000
ENV NODE_OPTIONS="--max-old-space-size=328"

COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/server ./server

# For /version.json (server/version.mjs) and the build-commit meta tag (src/ssr/commit-sha.ts).
ARG COMMIT_SHA=
ARG BUILD_URL=
ENV BUILD_COMMIT=$COMMIT_SHA
ENV BUILD_URL=$BUILD_URL

USER node

EXPOSE 3000
CMD ["node", "server/index.mjs"]
