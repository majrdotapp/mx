#!/bin/zsh
#
# Xcode Cloud post-build hook — uploads this build's debug symbols to Sentry so
# crashes symbolicate. If you do not use Sentry, delete this file.
#
# The Xcode Cloud workflow must define three environment variables:
#   SENTRY_AUTH_TOKEN — secret. A Sentry ORGANIZATION auth token. Sentry
#   requires an org token for debug-file upload; a personal token is not a
#   substitute.
#   SENTRY_ORG, SENTRY_PROJECT — your Sentry organization and project slugs.
#
#   Set the token in App Store Connect (your app → Xcode Cloud → Manage
#   Workflows → workflow → Environment). Xcode's workflow editor has rejected
#   org tokens with "Failed to save the environment variable SENTRY_AUTH_TOKEN
#   due to invalid value"; App Store Connect accepted the same value.
#
# This FAILS THE BUILD on a missing token or a failed upload, deliberately. The
# alternative — warn and continue — ships a build whose crashes can never be
# read: dSYMs are build-specific, so a missed upload is not recoverable after
# the fact. Nothing here mutates the archive, so a failed run is safe to re-run.
# If a transient Sentry outage ever blocks a release, soften by appending
# `|| echo "::warning::dSYM upload failed"` to the upload line — but knowingly,
# not by default.

set -euo pipefail

# Xcode Cloud runs this hook after EVERY xcodebuild action, including test-only
# runs that produce no archive. Checked before the token so a test action in a
# workflow without the secret doesn't fail on a step that has nothing to do.
if [[ -z "${CI_ARCHIVE_PATH:-}" ]]; then
  echo "CI_ARCHIVE_PATH unset — not an archive action, no dSYMs to upload."
  exit 0
fi

if [[ -z "${SENTRY_AUTH_TOKEN:-}" ]]; then
  echo "error: SENTRY_AUTH_TOKEN is not set in this Xcode Cloud workflow." >&2
  echo "       Add it as a SECRET environment variable and re-run the build." >&2
  echo "       Without it, this archive ships permanently unsymbolicatable." >&2
  exit 1
fi

# Set both in the Xcode Cloud workflow, next to SENTRY_AUTH_TOKEN.
export SENTRY_ORG="${SENTRY_ORG:?set SENTRY_ORG in the Xcode Cloud workflow}"
export SENTRY_PROJECT="${SENTRY_PROJECT:?set SENTRY_PROJECT in the Xcode Cloud workflow}"

# The installer drops sentry-cli into $INSTALL_DIR, which is NOT on PATH — the
# previous version exported INSTALL_DIR and then invoked a bare `sentry-cli`,
# which would only have resolved if the tool happened to be preinstalled. Put
# the install dir on PATH so the freshly-installed binary is the one that runs.
if ! command -v sentry-cli >/dev/null 2>&1; then
  echo "Installing Sentry CLI"
  export INSTALL_DIR="$PWD"
  curl -sL https://sentry.io/get-cli/ | bash
  export PATH="$INSTALL_DIR:$PATH"
fi

echo "Uploading dSYMs from $CI_ARCHIVE_PATH to $SENTRY_ORG/$SENTRY_PROJECT"
# --include-sources embeds source context so Sentry can show the offending lines
# inline. NB: that uploads THIS APP'S SOURCE to Sentry. It matches the original
# intent of this script and is scoped to our own first-party code, but it is a
# real third-party data decision — drop the flag for a symbol-only upload, at
# the cost of source context in every stack trace.
sentry-cli debug-files upload --include-sources "$CI_ARCHIVE_PATH"
