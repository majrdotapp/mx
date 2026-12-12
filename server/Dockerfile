# base
# ------------------------------------------------
FROM node:20-bookworm-slim as base

RUN apt-get update && apt-get install -y \
  openssl \
  python3 \
  build-essential \
  && rm -rf /var/lib/apt/lists/*

USER node
WORKDIR /home/node/app

COPY --chown=node:node .yarn/plugins .yarn/plugins
COPY --chown=node:node .yarn/releases .yarn/releases
# COPY --chown=node:node .yarn/patches .yarn/patches
COPY --chown=node:node .yarnrc.yml .
COPY --chown=node:node package.json .
COPY --chown=node:node api/package.json api/
COPY --chown=node:node web/package.json web/
COPY --chown=node:node yarn.lock .

RUN --mount=type=cache,target=/home/node/.yarn/berry/cache,uid=1000 \
  --mount=type=cache,target=/home/node/.cache,uid=1000 \
  CI=1 yarn install

COPY --chown=node:node redwood.toml .
COPY --chown=node:node graphql.config.js .

# api build
# ------------------------------------------------
FROM base as api_build

COPY --chown=node:node api api
RUN yarn redwood build api

# web prerender build
# ------------------------------------------------
FROM api_build as web_build_with_prerender

COPY --chown=node:node web web
RUN yarn redwood build web

# web build
# ------------------------------------------------
FROM base as web_build

COPY --chown=node:node web web
RUN yarn redwood build web --no-prerender

# serve
# ------------------------------------------------
FROM node:20-bookworm-slim as serve

RUN apt-get update && apt-get install -y \
  openssl \
  && rm -rf /var/lib/apt/lists/*

USER node
WORKDIR /home/node/app

COPY --chown=node:node .yarn/plugins .yarn/plugins
COPY --chown=node:node .yarn/releases .yarn/releases
COPY --chown=node:node .yarnrc.yml .
COPY --chown=node:node api/package.json .
COPY --chown=node:node yarn.lock .

RUN --mount=type=cache,target=/home/node/.yarn/berry/cache,uid=1000 \
  --mount=type=cache,target=/home/node/.cache,uid=1000 \
  CI=1 yarn workspaces focus api --production

COPY --chown=node:node redwood.toml .
COPY --chown=node:node graphql.config.js .

COPY --chown=node:node --from=api_build /home/node/app/api/dist /home/node/app/api/dist
COPY --chown=node:node --from=api_build /home/node/app/api/db /home/node/app/api/db
COPY --chown=node:node --from=api_build /home/node/app/node_modules/.prisma /home/node/app/node_modules/.prisma
COPY --chown=node:node --from=api_build /home/node/app/api/server.config.js /home/node/app/api/

COPY --chown=node:node --from=web_build /home/node/app/web/dist /home/node/app/web/dist

ENV NODE_ENV=production

COPY --chown=node:node .env.defaults .
COPY --chown=node:node docker docker

# Apple's root CAs — the trust anchors for verifying StoreKit 2 signed transactions.
# @apple/app-store-server-library ships none, so appStore.ts loads them from the directory
# named by APPLE_ROOT_CERTS_DIR (set it to /home/node/app/api/certs/apple). With the
# directory missing or empty the verifier is null and EVERY song purchase fails closed
# after Apple has already charged the buyer — see api/certs/apple/README.md.
COPY --chown=node:node api/certs/apple /home/node/app/api/certs/apple

EXPOSE 3001

ENTRYPOINT ["sh"]
CMD ["docker/api.sh"]

FROM serve as worker

COPY docker/worker /home/node/app/worker
COPY scripts /home/node/app/scripts

ENTRYPOINT ["node"]
CMD ["docker/worker.js"]
