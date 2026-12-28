#!/usr/bin/env bash
# Start a private PostgreSQL, copy live into it once, then run the ERP on the copy.
# Everything lives in the container: suspending the service removes the copy.
set -uo pipefail

data=${TRIAL_DATA_DIR:-/srv/database}
here=$(cd "$(dirname "$0")" && pwd)
port=${TRIAL_DB_PORT:-5432}

# Stay up on a failed copy: a restart loop would read the whole live database again and again.
halt() {
  echo "[trial] STOPPED: $1"
  exec sleep infinity
}

initdb --pgdata="$data" --auth=trust --username=postgres --encoding=UTF8 --locale=en_US.UTF-8 >/dev/null || halt "initdb failed"
postgres -D "$data" -c listen_addresses=127.0.0.1 -c port="$port" -c unix_socket_directories=/tmp \
  -c shared_buffers=192MB -c max_connections=40 -c max_wal_size=2GB -c timezone=UTC -c log_min_error_statement=panic &
database=$!
until pg_isready --host=127.0.0.1 --port="$port" --quiet; do
  kill -0 "$database" 2>/dev/null || halt "the database did not start"
  sleep 0.2
done

# The same roles as live. erp_user owns the tables; it creates erp_app itself, as Render's does.
password=$(head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n')
admin="postgres://postgres@127.0.0.1:$port"
psql "$admin/postgres" --quiet --no-psqlrc --set=ON_ERROR_STOP=1 --set=password="$password" <<'SQL' || halt "roles failed"
CREATE ROLE erp_user LOGIN CREATEROLE CREATEDB PASSWORD :'password';
CREATE ROLE primaryuser NOLOGIN;
CREATE ROLE datadog NOLOGIN;
CREATE ROLE render_mgmt NOLOGIN;
CREATE ROLE render_conn NOLOGIN;
SET ROLE erp_user;
CREATE ROLE erp_app NOLOGIN;
CREATE ROLE erp_backup NOLOGIN;
RESET ROLE;
CREATE DATABASE erp OWNER erp_user;
SQL

echo "[trial] copying live"
LOCAL_ADMIN_URL="$admin/erp" bash "$here/copy-live.sh" || halt "the copy failed"
# One sign-in for this copy only; its bcrypt hash comes from the service's settings.
psql "$admin/erp" --quiet --no-psqlrc --set=ON_ERROR_STOP=1 --single-transaction <<'SQL' || halt "the trial sign-in failed"
\getenv login_hash TRIAL_LOGIN_HASH
INSERT INTO users (username, password, active) VALUES ('trial-check', :'login_hash', true);
INSERT INTO user_company_roles (user_id, company_id, role)
  SELECT u.id, c.id, 'Developer' FROM users u CROSS JOIN companies c WHERE u.username = 'trial-check' AND c.active;
SQL
echo "[trial] copy ready"

# From here on nothing in this container knows the live connection string.
unset LIVE_DATABASE_URL TRIAL_LOGIN_HASH
export DATABASE_URL="postgres://erp_user:$password@127.0.0.1:$port/erp" PGSSLMODE=disable

# Optional: run for some minutes with the settings as given, then restart the ERP on the
# same data with the owner's login, so that every answer of the two can be compared.
if [ -n "${TRIAL_OWNER_LOGIN_AFTER_MINUTES:-}" ]; then
  timeout --kill-after=60s "${TRIAL_OWNER_LOGIN_AFTER_MINUTES}m" ${TRIAL_START_COMMAND:-npm start}
  echo "[trial] same data, now with the owner's login"
  export DATABASE_RESTRICTED_LOGIN=0
fi
exec ${TRIAL_START_COMMAND:-npm start}
