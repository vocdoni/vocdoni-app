#!/bin/sh
# Uploads the client source maps to PostHog error tracking, then deletes every .map from dist so they
# are never served. Without POSTHOG_CLI_API_KEY it only deletes them, and a failed upload is a warning:
# readable error traces must never hold back a release.
set -eu

DIST_DIR="${1:-dist}"

upload() {
  export POSTHOG_CLI_PROJECT_ID="${POSTHOG_CLI_PROJECT_ID:-234248}"
  # npx and the CLI's binary download have no time limit of their own.
  cli="timeout -k 10 ${POSTHOG_CLI_TIMEOUT:-300} npx -y @posthog/cli@0.19.0 --host ${POSTHOG_CLI_HOST:-https://eu.posthog.com}"
  # Injected in a copy, so a run cut short never leaves half-written chunks in dist.
  cp -R "$DIST_DIR/client" "$DIST_DIR/client.injected" &&
    $cli sourcemap inject --directory "$DIST_DIR/client.injected" &&
    rm -rf "$DIST_DIR/client" &&
    mv "$DIST_DIR/client.injected" "$DIST_DIR/client" &&
    $cli sourcemap upload --directory "$DIST_DIR/client"
}

if [ -z "${POSTHOG_CLI_API_KEY:-}" ]; then
  echo "POSTHOG_CLI_API_KEY not set: skipping source map upload."
elif ! upload; then
  echo "WARNING: source map upload failed, this build's errors will stay minified in PostHog." >&2
fi

rm -rf "$DIST_DIR/client.injected"
find "$DIST_DIR" -name '*.map' -type f -delete
