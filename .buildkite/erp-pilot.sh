#!/usr/bin/env bash
# Manual Buildkite provider pilot. Not a release gate; no production credentials.
set -euo pipefail
test "${BUILDKITE_BRANCH:-}" = 'dot/buildkite-erp-pilot'
test "${BUILDKITE_SOURCE:-}" = 'ui'
test "$(git rev-parse HEAD)" = "${BUILDKITE_COMMIT:?Expected a pinned commit}"
docker run --rm \
  --volume "$PWD:/repo" --workdir /repo \
  node:24.22.2-bookworm bash -euo pipefail -c '
    test "$(node --version)" = v24.22.2
    npm run verify:lockfile
    npm run audit:toolchain
    npm ci --no-audit --bin-links=true
    node --test tests/ci-*.node.test.mjs
    npm run audit:type-escapes
    npm run audit:write-routes
    npm run check:raw-sql
  '
if [[ "${ERP_PILOT_EXERCISE_FAILURE:-0}" == "1" ]]; then
  printf '%s\n' 'Intentional non-production failure: GitHub status reporting test.'
  exit 42
fi
