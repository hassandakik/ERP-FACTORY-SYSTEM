#!/usr/bin/env bash
# Restore an off-site backup into a new, empty database. Never over a database in use.
#
#   restore.sh list                        show the backups that are stored
#   restore.sh <folder/name or file>       restore that one
#
# Needs BACKUP_AGE_IDENTITY_FILE (the private key file) and RESTORE_DATABASE_URL, and the
# storage settings of render.yaml unless a downloaded file is given.
set -euo pipefail
umask 077
export RCLONE_CONFIG="" # settings come from the environment only
choice=${1:?Give \"list\", a stored backup or a downloaded file}
if [ "$choice" = list ]; then
  exec rclone lsf --recursive --files-only --format "tsp" --separator "  " "offsite:${BACKUP_BUCKET:?}"
fi
: "${BACKUP_AGE_IDENTITY_FILE:?}" "${RESTORE_DATABASE_URL:?}"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

objects=$(psql "$RESTORE_DATABASE_URL" --no-psqlrc --tuples-only --no-align --set=ON_ERROR_STOP=1 --command \
  "SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public'")
[ "$objects" = 0 ] || {
  echo "STOPPED: the target database is not empty. Create a new one." >&2
  exit 1
}

file=$choice
if [ ! -f "$file" ]; then
  file="$work/backup.age"
  rclone copyto "offsite:${BACKUP_BUCKET:?}/$choice" "$file"
fi
age --decrypt --identity "$BACKUP_AGE_IDENTITY_FILE" --output "$work/erp.dump" "$file"
# Query statistics are the old server's own, and many hosts forbid that extension and its comment.
pg_restore --list "$work/erp.dump" | grep -vE ' EXTENSION .*pg_stat_statements|COMMENT - EXTENSION' >"$work/all"
# Row rules last: they bind the owner too, and PostgreSQL refuses to check a link through them.
rules=' (ROW SECURITY|POLICY) '
grep -vE "$rules" "$work/all" >"$work/tables"
grep -E "$rules" "$work/all" >"$work/rules"
for part in tables rules; do
  pg_restore --dbname="$RESTORE_DATABASE_URL" --exit-on-error --no-owner --no-acl --jobs=2 \
    --use-list="$work/$part" "$work/erp.dump"
done
PGOPTIONS="-c client_min_messages=error" psql "$RESTORE_DATABASE_URL" --no-psqlrc --quiet --command="ANALYZE"
echo "Restored. Next, from the ERP's code: npm run db:restore:permissions"
