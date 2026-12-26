#!/usr/bin/env bash
# Image build step: an empty ERP schema, the connector's own security tables and the sample company.
set -euo pipefail
initdb --pgdata=/srv/database --auth=trust --username=postgres --encoding=UTF8 --locale=C.UTF-8 >/dev/null
pg_ctl --pgdata=/srv/database --options="-c listen_addresses=127.0.0.1 -c unix_socket_directories=/tmp" --wait start >/dev/null
createdb --host=127.0.0.1 hmd_connector_staging
MIGRATION_CONFIRMATION=APPLY_SCHEMA_MIGRATIONS node scripts/db/migrate.mjs apply
psql "$DATABASE_URL" --quiet --set=ON_ERROR_STOP=1 --file=node_modules/hmd-system-connector/schema/security-store.sql
node --import tsx scripts/connector-staging/seed.ts
pg_ctl --pgdata=/srv/database --wait stop >/dev/null
