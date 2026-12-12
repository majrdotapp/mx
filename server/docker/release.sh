#!/bin/sh

set -ex

# Default behavior: run migrations in release_command.
# Set MIGRATE_ON_BOOT=true to shift migrations to app boot instead.
if [ "${MIGRATE_ON_BOOT:-}" != "true" ]; then
  "$(dirname "$0")/migrate.sh"
fi
