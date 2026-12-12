# media-encoding service.
#
# This service lifts the MX server's
# proven Node encoders (fluent-ffmpeg / sharp / heic-convert) verbatim rather than
# re-deriving the HLS ladder in Python, so artists' media fidelity is preserved.
#
# Static ffmpeg/ffprobe are copied from mwader/static-ffmpeg (same source the MX
# server's worker uses). One image runs both process groups (server | worker) — Fly's
# [processes] picks the command per group; default CMD runs the API.

FROM mwader/static-ffmpeg:8.1.2@sha256:33f770f812cbfc3de96c547157fc9faf8bd95a36481753439ffa761045167585 AS ffmpeg

# --- build stage: install deps + compile TS ---
FROM node:24-slim AS build
WORKDIR /code
ENV NODE_ENV=development
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

# --- runtime stage ---
FROM node:24-slim AS runtime
WORKDIR /code
ENV NODE_ENV=production \
    NODE_OPTIONS=--enable-source-maps

# ffmpeg/ffprobe on PATH for fluent-ffmpeg.
COPY --from=ffmpeg /ffmpeg /usr/local/bin/ffmpeg
COPY --from=ffmpeg /ffprobe /usr/local/bin/ffprobe

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY --from=build /code/dist ./dist

# Pre-create the default scratch dir owned by the runtime user so the worker can write
# intermediates without needing a writable /tmp mount reconfigured per platform.
RUN mkdir -p /tmp/media-encoding && chown -R node:node /tmp/media-encoding

# Drop to the unprivileged built-in `node` user (uid 1000). The API and worker process
# untrusted media through ffmpeg/heic-convert/sharp; running that as root would give a decode
# CVE the whole container. Code in /code stays root-owned and read-only to this user; only the
# scratch dir (above) and S3 are written. Bind port is >1024, so no privilege is needed.
USER node

EXPOSE 8080
# Default command = the HTTP API. Fly's [processes] overrides this for the worker
# group. Bind $PORT on 0.0.0.0 (IPv4) so Fly health checks / routing reach it; the
# same image runs unchanged on Cloud Run (which also injects PORT).
CMD ["node", "dist/server.js"]
