#!/bin/zsh
# Fail the step itself when anything here fails. Without this, a failed
# `xcodegen generate` was masked by the last command succeeding: the step went
# green and the build died one step later with "mx.xcodeproj does not exist",
# far from the real error.
set -euo pipefail

RELEASE_URL=https://github.com/yonaskolb/XcodeGen/releases/download/2.38.0/xcodegen.zip
XCODEGEN_DIR=$HOME/xcodegen

echo "Xcode: $(xcodebuild -version | tr '\n' ' ')"
echo "macOS: $(sw_vers -productVersion)"

curl -L -f "$RELEASE_URL" -o /tmp/xcodegen.zip
unzip -o -q /tmp/xcodegen.zip -d "$XCODEGEN_DIR"

cd "$CI_PRIMARY_REPOSITORY_PATH"
"$XCODEGEN_DIR/xcodegen/bin/xcodegen" version
"$XCODEGEN_DIR/xcodegen/bin/xcodegen" generate

if [[ ! -d mx.xcodeproj ]]; then
  echo "error: xcodegen finished but mx.xcodeproj is missing" >&2
  exit 1
fi

# trust swift macro targets
defaults write com.apple.dt.Xcode IDESkipMacroFingerprintValidation -bool YES
