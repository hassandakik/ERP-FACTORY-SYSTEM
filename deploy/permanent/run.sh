#!/bin/bash
set -euo pipefail
db(){ psql "$DATABASE_URL" -XqAt -v ON_ERROR_STOP=1 "$@"; }
[[ $(db -c 'select current_database()') == erp_sandbox ]] || exit 1
if [[ ${COPY_SOURCE:-disabled} != disabled ]]; then
  if [[ $(db -c "select to_regclass('public.users') is null") == t ]]; then
    echo "Starting snapshot"
    PGOPTIONS="-c default_transaction_read_only=on -c app.company_scope_maintenance=on -c statement_timeout=0" \
      pg_dump "$COPY_SOURCE" --no-owner --no-privileges --enable-row-security --lock-wait-timeout=10s \
      --exclude-schema='currency_fix_backup_*' --exclude-table-data='public.historical_sales_cost_repair*' \
      --exclude-table-data=public.whatsapp_settings --exclude-table-data=public.export_settings \
      --exclude-table-data=public.export_recipients --exclude-table-data=public.session \
      --exclude-table-data=public.notification_push_subscriptions > /tmp/seed.sql
    unset COPY_SOURCE
    db -1 -f /tmp/seed.sql >/dev/null
    rm /tmp/seed.sql
  fi
  unset COPY_SOURCE
  echo "Snapshot loaded"
  db -c "select current_database(), (select count(*) from public.users) as users, (select count(*) from public.companies) as companies, (select count(*) from public.user_company_roles) as assignments"
  exec node -e "require('http').createServer((req,res)=>{res.statusCode=req.url==='/api/health/ready'?200:503;res.end('Initializing')}).listen(process.env.PORT||10000)"
fi
unset COPY_SOURCE
echo 'Isolated ERP database, users, companies, assignments'
db -c "select current_database(), (select count(*) from public.users), (select count(*) from public.companies), (select count(*) from public.user_company_roles)"
exec npm start
