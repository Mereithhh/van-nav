#!/usr/bin/env bash
set -euo pipefail

# Builds the Safari Web Extension bundle and converts it into a macOS/iOS Xcode project
# when running on macOS with Xcode installed.
ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT_DIR"

pnpm build:safari

OUT_DIR="$ROOT_DIR/.output/safari-mv3"
XCODE_OUT="$ROOT_DIR/.output/safari-xcode"

if ! command -v xcrun >/dev/null 2>&1; then
  echo "[safari] Built MV3 bundle at $OUT_DIR (xcrun unavailable on this OS; run on macOS with Xcode to wrap .app)."
  exit 0
fi

rm -rf "$XCODE_OUT"
xcrun safari-web-extension-converter "$OUT_DIR" \
  --project-location "$XCODE_OUT" \
  --app-name "Van Nav for Safari" \
  --bundle-identifier "com.mereith.vannav.safari" \
  --swift \
  --no-open \
  --force

echo "[safari] Xcode project generated at $XCODE_OUT"
