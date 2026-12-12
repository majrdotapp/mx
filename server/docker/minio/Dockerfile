# The local file storage (MinIO) and its client (mc).
#
# MinIO no longer publishes container images: minio/minio, minio/mc, and the
# quay.io copies cannot be pulled. So this file builds both programs from
# source. It uses the versions of the last community image (2025-09-07), and
# it checks each commit id. The first build takes some minutes. After that,
# Docker uses its build cache. Each build step deletes the Go caches and the
# source, so the build cache keeps only the two programs.
#
# MinIO and mc use the GNU AGPL v3 license. This file only builds them on your
# computer. The MX code does not include or link them.
FROM golang:1.24-bookworm AS build
ENV CGO_ENABLED=0
WORKDIR /src

ARG MINIO_TAG=RELEASE.2025-09-07T16-13-09Z
ARG MINIO_COMMIT=07c3a429bfed433e49018cb0f78a52145d4bedeb
RUN git -c advice.detachedHead=false clone --quiet --depth 1 --branch "$MINIO_TAG" https://github.com/minio/minio minio \
 && cd minio \
 && test "$(git rev-parse HEAD)" = "$MINIO_COMMIT" \
 && go build -trimpath -ldflags "$(go run buildscripts/gen-ldflags.go)" -o /out/minio . \
 && cd /src && rm -rf minio && go clean -cache -modcache

ARG MC_TAG=RELEASE.2025-08-13T08-35-41Z
ARG MC_COMMIT=7394ce0dd2a80935aded936b09fa12cbb3cb8096
RUN git -c advice.detachedHead=false clone --quiet --depth 1 --branch "$MC_TAG" https://github.com/minio/mc mc \
 && cd mc \
 && test "$(git rev-parse HEAD)" = "$MC_COMMIT" \
 && go build -trimpath -ldflags "$(go run buildscripts/gen-ldflags.go)" -o /out/mc . \
 && cd /src && rm -rf mc && go clean -cache -modcache

FROM debian:bookworm-slim
COPY --from=build /out/minio /out/mc /usr/local/bin/

COPY ./app/majr/setup.sh /app/majr/setup.sh
COPY ./app/majr/default.webp /app/majr/default.webp
COPY ./app/majr/demo /app/majr/demo

ENTRYPOINT ["minio"]
CMD ["server", "/data", "--console-address", ":9001"]
