#!/usr/bin/env bash
# Fill the empty local database "erp" with a copy of LIVE_DATABASE_URL.
#
# Reads live only: the session is read-only. Row security is on for tables the
# owner may not bypass, so the maintenance scope, which every policy admits,
# makes all rows visible. This is a throwaway copy for trying the system, never
# a backup (docs/operations/database-backup-rollback-recovery.md).
#
# Message and email credentials, sign-in sessions and device subscriptions are
# never copied, so the trial cannot message anyone.
set -euo pipefail
: "${LIVE_DATABASE_URL:?}" "${LOCAL_ADMIN_URL:?}"

PGOPTIONS="-c default_transaction_read_only=on -c app.company_scope_maintenance=on -c statement_timeout=0" \
  pg_dump "$LIVE_DATABASE_URL" --enable-row-security --lock-wait-timeout=10s \
  --exclude-schema='currency_fix_backup_*' \
  --exclude-table-data='public.historical_sales_cost_repair*' \
  --exclude-table-data=public.whatsapp_settings \
  --exclude-table-data=public.export_settings \
  --exclude-table-data=public.export_recipients \
  --exclude-table-data=public.session \
  --exclude-table-data=public.notification_push_subscriptions |
  PGOPTIONS="-c synchronous_commit=off -c maintenance_work_mem=256MB" \
    psql "$LOCAL_ADMIN_URL" --quiet --no-psqlrc --set=ON_ERROR_STOP=1 --output=/dev/null
psql "$LOCAL_ADMIN_URL" --quiet --no-psqlrc --command="ANALYZE"
