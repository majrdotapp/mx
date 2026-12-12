#!/bin/sh

set -ex

if [ "${MIGRATE_ON_BOOT:-}" = "true" ]; then
  "$(dirname "$0")/migrate.sh"
fi

# exec so rw-server (node) replaces this shell as PID 1 and receives Fly's
# kill_signal (SIGINT) directly — otherwise the signal stops at `sh` and the
# server never shuts down gracefully (e.g. the logger's PostHog batch flush).
# ./node_modules/.bin/rw-server $@
exec ./node_modules/.bin/rw-server --side api --port ${PORT} $@
# yarn rw serve api --port ${PORT} $@
