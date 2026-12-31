#!/usr/bin/env bash
# Run the PR Checks workflow (.github/workflows/pr-checks.yml) on this machine.
#
# Used when GitHub Actions cannot run (or should not be spent) and the result
# must still gate a merge. It mirrors the workflow's jobs and environment:
#
#   static   repository audits, type-check, lint/format, build, frontend tests,
#            i18n, RTL/a11y, source-size, architecture census/ratchet, mobile
#            source contracts
#   db       migrations job, backend shards 1-8 + coverage floors, startup boot,
#            architecture regression lanes
#   browser  offline/IndexedDB, Phase 9 language and mobile browser smokes,
#            Factory mobile, iPhone Duo (needs a Chromium; skipped if none)
#   actions  actionlint and zizmor with the workflow's versions/settings
#
# Each backend shard gets its own throwaway PostgreSQL instance (like each CI
# runner), so every shard can use the database name the tests expect (heliumdb).
#
# Usage: scripts/run-local-pr-checks.sh [--base <sha>] [--only static,db,browser,actions]
#                                       [--jobs <n>] [--shards 1,2,...] [--out <dir>]
# --shards runs only those backend shards and keeps the other shards' coverage from an earlier
# run with the same --out checkout, so a gate split across invocations still merges all 8.
# When run as root, PostgreSQL runs as the postgres user, so <out> must be traversable by it
# (the default, under $TMPDIR or /tmp, is).
# Exit status is 0 only when no step failed. Results: <out>/results.txt, logs in <out>/logs.
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
STAGES="static,db,browser,actions"
BASE=""
OUT="${TMPDIR:-/tmp}/erp-local-ci"
JOBS=""
SHARDS="1 2 3 4 5 6 7 8"
while [[ $# -gt 0 ]]; do
  case "$1" in
    --base) BASE="$2"; shift 2 ;;
    --only) STAGES="$2"; shift 2 ;;
    --jobs) JOBS="$2"; shift 2 ;;
    --shards) SHARDS="${2//,/ }"; shift 2 ;;
    --out) OUT="$2"; shift 2 ;;
    *) echo "Unknown argument: $1" >&2; exit 2 ;;
  esac
done
want() { [[ ",$STAGES," == *",$1,"* ]]; }

if [[ -n "$(git status --porcelain)" ]]; then
  echo "Working tree must be clean: the run restores tracked files it rewrites." >&2
  exit 2
fi
if [[ -z "$BASE" ]]; then
  git fetch -q origin main && BASE="$(git merge-base origin/main HEAD)"
fi
[[ "$BASE" =~ ^[0-9a-f]{40}$ ]] || { echo "Base must be a full commit SHA (got '$BASE')." >&2; exit 2; }
export BASE

mkdir -p "$OUT/logs"
LOGS="$OUT/logs"; RESULTS="$OUT/results.txt"; : > "$RESULTS"
export OUT LOGS RESULTS
echo "Head $(git rev-parse HEAD), base $BASE, stages $STAGES" | tee "$OUT/run.txt"

# ---- Node: the version pinned in .nvmrc (the workflow's node-version) ----
NODE_WANT="$(cat .nvmrc)"
if [[ "$(node -v 2>/dev/null)" != "v$NODE_WANT" ]]; then
  NODE_DIR="${XDG_CACHE_HOME:-$HOME/.cache}/erp-local-ci/node-v$NODE_WANT-linux-x64"
  if [[ ! -x "$NODE_DIR/bin/node" ]]; then
    mkdir -p "$(dirname "$NODE_DIR")"
    curl -fsSL "https://nodejs.org/dist/v$NODE_WANT/node-v$NODE_WANT-linux-x64.tar.xz" | tar -xJ -C "$(dirname "$NODE_DIR")" \
      || { echo "Could not download Node $NODE_WANT." >&2; exit 2; }
  fi
  export PATH="$NODE_DIR/bin:$PATH"
fi
echo "node $(node -v), npm $(npm -v)"

step() { # step <name> <command...>: run in a subshell, record PASS/FAIL and duration
  local name="$1"; shift; local t; t=$(date +%s)
  if bash -c "$*" > "$LOGS/$name.log" 2>&1; then s=PASS; else s=FAIL; fi
  echo "$s $name ($(( $(date +%s) - t ))s)" | tee -a "$RESULTS"
}
skip() { echo "SKIP $1 ($2)" | tee -a "$RESULTS"; }

step install 'npm ci --no-audit --bin-links=true'
grep -q '^FAIL install' "$RESULTS" && { echo "npm ci failed; see $LOGS/install.log" >&2; exit 1; }
export CI=true NODE_OPTIONS=--max-old-space-size=4096

# ---- throwaway PostgreSQL instances ----
PG_PIDS=()
PG_BIN="$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)"
[[ -z "$PG_BIN" ]] && command -v pg_config >/dev/null && PG_BIN="$(pg_config --bindir)"
as_pg() { if [[ "$(id -u)" == 0 ]]; then runuser -u postgres -- "$@"; else "$@"; fi; }
pg_start() { # pg_start <index>: initdb + start on port 55430+index, password auth for postgres/postgres
  local dir="$OUT/pg/$1" port=$((55430 + $1))
  rm -rf "$dir"; mkdir -p "$dir"; [[ "$(id -u)" == 0 ]] && chown postgres "$dir" "$OUT/pg"
  echo postgres > "$OUT/pg/.pw"; [[ "$(id -u)" == 0 ]] && chown postgres "$OUT/pg/.pw"
  as_pg "$PG_BIN/initdb" -D "$dir/data" -U postgres --pwfile="$OUT/pg/.pw" -A scram-sha-256 -E UTF8 --locale=C.UTF-8 >/dev/null || return 1
  as_pg "$PG_BIN/pg_ctl" -D "$dir/data" -l "$dir/server.log" -w -o \
    "-p $port -k $dir -c listen_addresses=localhost -c max_locks_per_transaction=256 -c fsync=off -c synchronous_commit=off" start >/dev/null || return 1
  PGPASSWORD=postgres psql -q -h 127.0.0.1 -p "$port" -U postgres -d postgres -c "CREATE DATABASE heliumdb" || return 1
  PG_PIDS+=("$dir/data")
}
pg_stop_all() { for d in "${PG_PIDS[@]}"; do as_pg "$PG_BIN/pg_ctl" -D "$d" -m immediate stop >/dev/null 2>&1; done; }
fresh_heliumdb() { PGPASSWORD=postgres psql -q -h 127.0.0.1 -p "$1" -U postgres -d postgres \
  -c "DROP DATABASE IF EXISTS heliumdb WITH (FORCE)" -c "CREATE DATABASE heliumdb"; }
cleanup() { pg_stop_all; git checkout -q -- . 2>/dev/null; }
trap cleanup EXIT
trap 'exit 130' INT TERM

# ---- static jobs ----
if want static; then
  step ci-node-tests 'node --test tests/ci-*.node.test.mjs'
  step pr-protection-policy 'node scripts/verify-pr-protection-policy.mjs'
  # Mirrors the hmd-connector-contract job: fetch only the pinned connector commit, then check.
  step hmd-connector-contract 'sha=$(node -p "require(\"./.github/hmd-connector-compatibility.json\").connectorCommit") \
    && [[ "$sha" =~ ^[0-9a-f]{40}$ ]] && rm -rf "$OUT/hmd-connector" && git init -q "$OUT/hmd-connector" \
    && git -C "$OUT/hmd-connector" fetch -q --depth 1 https://github.com/hassandakik/hmd-system-connector "$sha" \
    && git -C "$OUT/hmd-connector" checkout -q FETCH_HEAD \
    && node --test tests/hmd-connector-contract.node.test.mjs tests/hmd-connector-later-reviews.node.test.mjs \
    && node scripts/hmd-connector-contract-check.mjs . "$OUT/hmd-connector"'
  for s in verify:env-docs audit:type-escapes verify:clean-maintenance-types test:type-env-policy audit:doc-index \
    audit:write-routes audit:write-evidence audit:write-validation audit:toolchain audit:scripts audit:ui-unification audit:layering-debt check:raw-sql; do
    step "${s//:/-}" "npm run $s"
  done
  step route-access-coverage 'DATABASE_URL= npm run verify:route-access-coverage'
  step readable-logging 'node scripts/verify-readable-logging-release.mjs'
  step typecheck 'npm run check'
  step lint 'npm run lint'
  step lint-ratchet 'npm run audit:lint-ratchet'
  step format-changed 'npm run format:check:changed -- --base "$BASE"'
  step build 'npm run build'
  step frontend-coverage 'npm run test:frontend:coverage'
  step i18n-ratchet 'node scripts/verify-i18n-audit-classifier.mjs && mkdir -p artifacts/i18n-audit && node scripts/run-i18n-pr-ratchet.mjs "$BASE" artifacts/i18n-audit'
  step account-selector 'node --test tests/account-selector-audit.node.test.mjs && node scripts/audit-account-selector-new-code.mjs --base "$BASE"'
  step rtl-accessibility 'node scripts/verify-program7d-accessibility-responsive.mjs && node node_modules/vitest/vitest.mjs run --config vitest.config.i18n-contracts.ts'
  step source-size 'node --test tests/file-line-policy.node.test.mjs'
  step shared-helpers 'node scripts/audit-shared-helpers.mjs --compare-ref "$BASE"'
  step architecture-census 'node --test tests/architecture-census.node.test.mjs tests/file-line-policy.node.test.mjs tests/architecture-ratchet.node.test.mjs && node scripts/audit-architecture-census.mjs && node scripts/audit-architecture-ratchet.mjs --compare-ref "$BASE"'
  step ux-consistency 'npm run audit:ux-consistency'
  step iphone-duo-contracts 'node scripts/verify-iphone-duo-inventory.mjs && node scripts/verify-iphone-duo-release.mjs'
  step mobile-contract-matrix 'node scripts/verify-mobile-responsive-release-regression.mjs'
  step mobile-focused-tests 'node node_modules/vitest/vitest.mjs run --config vitest.config.frontend.ts tests/ui/mobile-responsive-*.test.ts tests/ui/factory-mobile-*.test.* tests/ui/iphone-duo-proforma.test.tsx tests/ui/iphone-duo-bonus.test.tsx tests/ui/iphone-duo-downloads.test.ts client/src/components/MobileBarcodeScanner.test.tsx client/src/pages/factory/ContinuousPressingScanner.test.tsx'
fi

# The db and browser stages boot dist/; build it if the static stage did not.
if { want db || want browser; } && ! want static; then step build 'npm run build'; fi

# ---- database jobs ----
if want db; then
  [[ -z "$PG_BIN" ]] && { echo "PostgreSQL server binaries not found." >&2; exit 2; }
  if [[ -z "$JOBS" ]]; then # ~2 GB and 2 cores per shard (one test fork plus vitest), at most 8
    mem_gb=$(( $(awk '/MemAvailable/ {print $2}' /proc/meminfo) / 1048576 ))
    JOBS=$(( mem_gb / 2 < $(nproc) / 2 ? mem_gb / 2 : $(nproc) / 2 )); (( JOBS < 1 )) && JOBS=1; (( JOBS > 8 )) && JOBS=8
  fi
  for i in $(seq 0 8); do pg_start "$i" || { echo "Could not start PostgreSQL instance $i." >&2; exit 2; }; done
  P0=55430
  export PGSSLMODE=disable
  (
    export ADMIN_URL="postgresql://postgres:postgres@127.0.0.1:$P0/postgres" MIGRATION_TEST_ADMIN_URL="postgresql://postgres:postgres@127.0.0.1:$P0/postgres"
    export SESSION_SECRET=ci-session-secret-for-boot-check-0123456789abcdef
    U="postgresql://postgres:postgres@127.0.0.1:$P0"; export U
    step migrations-runtime-ddl 'npm run audit:runtime-ddl'
    step migrations-plan 'npm run db:migrate:plan'
    step migrations-tests 'npm run test:db:migrations'
    step migrations-fresh-install 'set -e; node scripts/db/ci-sql.mjs "$ADMIN_URL" "CREATE DATABASE erp_fresh" "CREATE DATABASE erp_manifest"; export DATABASE_URL=$U/erp_fresh; MIGRATION_CONFIRMATION=APPLY_SCHEMA_MIGRATIONS npm run db:migrate; npm run db:migrate:status; npm run db:verify; DATABASE_URL=$U/erp_manifest npm run db:manifest:check'
    step migrations-boot-no-ddl 'DATABASE_URL=$U/erp_fresh NODE_ENV=production npm run verify:boot-no-ddl'
    step new-company-release 'set -e; node scripts/db/ci-sql.mjs "$ADMIN_URL" "CREATE DATABASE erp_new_company TEMPLATE erp_fresh"; DATABASE_URL=$U/erp_new_company node scripts/verify-new-company-release.mjs'
    step migrations-refuse-incomplete 'set -e; export NODE_ENV=production; node scripts/db/ci-sql.mjs "$ADMIN_URL" "CREATE DATABASE erp_incomplete TEMPLATE erp_fresh"; node scripts/db/ci-sql.mjs $U/erp_incomplete "ALTER TABLE vouchers DROP COLUMN currency CASCADE"; DATABASE_URL=$U/erp_incomplete node scripts/db/verify-boot-no-ddl.mjs --expect-refusal'
    step migrations-release-preflight 'if node scripts/verify-database-release.mjs --commit="$(git rev-parse HEAD)" > "$OUT/release-preflight.json"; then exit 1; fi; grep -q "\"ok\": false" "$OUT/release-preflight.json"'
  )
  export NODE_ENV=test SESSION_SECRET=ci-session-secret CSRF_ENFORCE=0 ENABLE_SCHEDULERS=false
  run_shard() { # run_shard <n>: CI's backend job for one shard, on instance n
    local n="$1" port=$((55430 + $1)); export DATABASE_URL="postgresql://postgres:postgres@localhost:$port/heliumdb" PORT=$((5000 + n))
    MIGRATION_CONFIRMATION=APPLY_SCHEMA_MIGRATIONS npm run db:migrate && npm run db:verify || return 1
    if [[ "$n" == 1 ]]; then # startup check once, as every CI shard does
      node --import ./server/startupPreload.mjs dist/index.js > "$LOGS/backend-boot-server.log" 2>&1 & local app=$!
      local ok=1; for _ in $(seq 1 180); do curl -fsS "http://127.0.0.1:$PORT/api/health/db" >/dev/null 2>&1 && { ok=0; break; }; kill -0 $app 2>/dev/null || break; sleep 1; done
      kill $app 2>/dev/null; wait $app 2>/dev/null; [[ $ok == 0 ]] || { echo "Application did not become ready"; return 1; }
    fi
    BACKEND_COVERAGE_SHARD=1 SHARD=$n npm run test:backend:coverage -- --shard=$n/8 --coverage.reportsDirectory=coverage/shard-run-$n
  }
  export -f run_shard step
  rm -rf coverage/backend-shards; for s in $SHARDS; do rm -rf "coverage/shard-run-$s"; done
  printf '%s\n' $SHARDS | xargs -P "$JOBS" -I{} bash -c 'step backend-shard-{} "run_shard {}"'
  step backend-coverage-floors 'set -e; for s in 1 2 3 4 5 6 7 8; do mkdir -p coverage/backend-shards/shard-$((s-1)); cp coverage/shard-run-$s/coverage-final.json coverage/backend-shards/shard-$((s-1))/; done; BACKEND_TEST_SHARDS=8 node scripts/run-backend-verification.mjs --merge-only'
  step coverage-ratchet 'npm run audit:coverage-ratchet'
  baseline="$(node -p "require('./config/architecture-regression.json').baselineCommit")"
  git cat-file -e "$baseline^{commit}" 2>/dev/null || git fetch -q origin "$baseline"
  for lane in backend frontend; do
    fresh_heliumdb "$P0"
    step "architecture-regression-$lane" "export DATABASE_URL=postgresql://postgres:postgres@localhost:$P0/heliumdb ARCHITECTURE_REGRESSION_DISPOSABLE_DB=1 PORT=5000; node --test tests/architecture-regression-plan.node.test.mjs && MIGRATION_CONFIRMATION=APPLY_SCHEMA_MIGRATIONS npm run db:migrate && node scripts/run-architecture-regression.mjs --lane $lane"
  done
fi

# ---- browser jobs ----
if want browser; then
  CHROME="${CHROME_BIN:-}"
  for c in /opt/pw-browsers/chromium /usr/bin/google-chrome /usr/bin/google-chrome-stable /usr/bin/chromium; do
    [[ -z "$CHROME" && -x "$c" ]] && CHROME="$c"
  done
  if [[ -z "$CHROME" ]]; then skip browser "no Chromium found; set CHROME_BIN"
  else
    export CHROME_BIN="$CHROME" PUPPETEER_EXECUTABLE_PATH="$CHROME"
    step offline-browser 'npm run test:offline:browser'
    step factory-blue-theme-browser 'node scripts/verify-factory-blue-theme-browser.mjs'
    [[ ${#PG_PIDS[@]} -eq 0 ]] && { pg_start 0 || { echo "Could not start PostgreSQL." >&2; exit 2; }; }
    fresh_heliumdb 55430
    export DATABASE_URL=postgresql://postgres:postgres@localhost:55430/heliumdb PGSSLMODE=disable NODE_ENV=test SESSION_SECRET=ux-regression-browser-secret \
      CSRF_ENFORCE=0 ENABLE_SCHEDULERS=false PORT=5000 API_RATE_LIMIT_MAX=100000 API_RATE_LIMIT_WRITE_MAX=100000 API_RATE_LIMIT_ACCESS_MAX=100000 \
      API_RATE_LIMIT_ANON_MAX=100000 LOGIN_RATE_LIMIT_MAX=100000 ERP_SMOKE_BASE_URL=http://127.0.0.1:5000 ERP_SMOKE_OUTPUT_DIR=artifacts/ux-regression-browser \
      ERP_SMOKE_USERNAME="ux_local_$$" ERP_SMOKE_PASSWORD="ux-local-$$-1" ERP_SMOKE_REQUIRE_AUTHENTICATED=1 ERP_SMOKE_REQUIRE_EXACT_ROUTES=1 ERP_DUO_CREATE_FIXTURES=1
    step browser-fixture 'MIGRATION_CONFIRMATION=APPLY_SCHEMA_MIGRATIONS node scripts/db/migrate.mjs apply && node scripts/prepare-browser-smoke-fixture.mjs'
    APP=""
    stop_app() { [[ -n "$APP" ]] && { kill "$APP" 2>/dev/null; wait "$APP" 2>/dev/null; APP=""; }; }
    start_app() {
      stop_app
      node --expose-gc --import ./server/startupPreload.mjs --import ./server/runtimeMemoryGuard.mjs dist/index.js >> "$LOGS/browser-server.log" 2>&1 & APP=$!
      for _ in $(seq 1 180); do curl -fsS http://127.0.0.1:5000/api/health/db >/dev/null 2>&1 && return 0; kill -0 "$APP" 2>/dev/null || return 1; sleep 1; done; return 1
    }
    smoke() { # smoke <name> <script> [VAR=value...]: fresh app per suite, as in CI
      local name="$1" script="$2"; shift 2; local t; t=$(date +%s)
      if start_app && env "$@" node "$script" > "$LOGS/$name.log" 2>&1; then s=PASS; else s=FAIL; fi
      echo "$s $name ($(( $(date +%s) - t ))s)" | tee -a "$RESULTS"
    }
    FACTORY=(ERP_FACTORY_MOBILE_CREATE_SEEDS=1 ERP_FACTORY_MOBILE_REQUIRE_SEEDS=1 ERP_FACTORY_MOBILE_STRICT_TABLES=1)
    DUO=(ERP_DUO_LANGUAGES=en ERP_DUO_VIEWPORTS=duo-cover,duo-inner ERP_DUO_TRANSITIONS=1)
    smoke phase9-language-browser scripts/run-language-browser-smoke.mjs
    for w in foundation factory erp regression; do smoke "mobile-$w-browser" "scripts/verify-mobile-responsive-$w-browser.mjs"; done
    smoke factory-mobile-browser scripts/verify-factory-mobile-browser.mjs "${FACTORY[@]}"
    smoke factory-blue-theme-auth-browser scripts/verify-factory-blue-theme-auth-browser.mjs "${FACTORY[@]}"
    smoke iphone-duo-developer scripts/verify-iphone-duo-browser.mjs "${FACTORY[@]}" "${DUO[@]}" \
      ERP_DUO_ROUTES=/tracking,/factory/monthly-production-matrix,/factory/production-bonuses,/properties/rentals,/sp/reports,/retail/inventory \
      ERP_DUO_OUTPUT_DIR=artifacts/ux-regression-browser/duo-developer
    smoke iphone-duo-pos scripts/verify-iphone-duo-browser.mjs "${FACTORY[@]}" "${DUO[@]}" "ERP_SMOKE_USERNAME=${ERP_SMOKE_USERNAME}_duo_pos" \
      ERP_DUO_ROLE=POS ERP_DUO_ROUTES=/pos-containers,/retail/pos,/retail/stock-count ERP_DUO_OUTPUT_DIR=artifacts/ux-regression-browser/duo-pos
    smoke retail-pos-layout-browser scripts/verify-retail-pos-layout-browser.mjs
    stop_app
  fi
fi

# ---- workflow linting ----
if want actions; then
  AL_VERSION="$(sed -n 's/^ *ACTIONLINT_VERSION: *"\{0,1\}\([0-9.]*\)"\{0,1\}/\1/p' .github/workflows/pr-checks.yml | head -1)"
  AL="$OUT/actionlint"
  [[ -x "$AL" ]] || curl -fsSL "https://github.com/rhysd/actionlint/releases/download/v$AL_VERSION/actionlint_${AL_VERSION}_linux_amd64.tar.gz" | tar -xz -C "$OUT" actionlint 2>/dev/null
  if [[ -x "$AL" ]]; then step actionlint "find .github/workflows -maxdepth 1 \\( -name '*.yml' -o -name '*.yaml' \\) -print0 | xargs -0 $AL -color=false"
  else skip actionlint "could not download v$AL_VERSION"; fi
  command -v zizmor >/dev/null || python3 -m pip install -q --require-hashes -r .github/requirements/zizmor.txt >/dev/null 2>&1
  if command -v zizmor >/dev/null; then step zizmor 'zizmor --offline --persona regular --min-severity low --min-confidence medium .github'
  else skip zizmor "zizmor is not installed"; fi
fi

echo "---"
grep -c '^PASS' "$RESULTS" | xargs -I{} echo "{} passed"
grep -E '^(FAIL|SKIP)' "$RESULTS" || true
echo "Logs: $LOGS"
! grep -q '^FAIL' "$RESULTS"
