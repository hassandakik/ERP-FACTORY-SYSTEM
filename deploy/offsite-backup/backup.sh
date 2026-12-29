#!/usr/bin/env bash
# Copy the live database to storage outside Render: read, restore, compare, encrypt, upload.
#
# Live is only read. The copy is restored into a private PostgreSQL in this container
# and must match live, table by table, before it is uploaded. Only the holder of the
# private key can open an uploaded file; this job has no way to read one back.
set -euo pipefail
umask 077
export RCLONE_CONFIG="" # settings come from the environment only
: "${LIVE_DATABASE_URL:?}" "${BACKUP_AGE_RECIPIENT:?}" "${BACKUP_BUCKET:?}"

here=$(cd "$(dirname "$0")" && pwd)
work=$(mktemp -d)
say() { echo "[backup] $(date -u +%H:%M:%S) $*"; }
fail() {
  say "FAILED: $*"
  exit 1
}
cleanup() {
  [ -f "$work/data/postmaster.pid" ] && pg_ctl -D "$work/data" -m immediate stop >/dev/null 2>&1
  rm -rf "$work"
}
trap cleanup EXIT
trap 'say "FAILED at line $LINENO"' ERR
[[ "$BACKUP_AGE_RECIPIENT" =~ ^age1[a-z0-9]{58}$ ]] || fail "BACKUP_AGE_RECIPIENT is not an age public key"

# Row rules are on for tables the owner may not bypass. The maintenance scope, which
# they admit, makes every row visible; hidden-tables.sql finds any table that does not.
live_options="-c default_transaction_read_only=on -c app.company_scope_maintenance=on -c statement_timeout=0 -c idle_in_transaction_session_timeout=0"
quiet=(--no-psqlrc --quiet --tuples-only --no-align --field-separator=$'\t' --set=ON_ERROR_STOP=1)

# One snapshot for the comparison and the copy, so entries saved meanwhile change neither.
mkfifo "$work/ask"
PGOPTIONS="$live_options" psql "$LIVE_DATABASE_URL" "${quiet[@]}" <"$work/ask" &
session=$!
exec 3>"$work/ask"
ask() { # ask <file>: run the statements on stdin in the snapshot, writing the answer to <file>
  { printf '\\o %s\n' "$work/$1.part"; cat; printf '\\o\n\\! mv %s %s\n' "$work/$1.part" "$work/$1"; } >&3
  while [ ! -f "$work/$1" ]; do
    kill -0 "$session" 2>/dev/null || fail "the live database refused a question"
    sleep 0.2
  done
}
say "reading live"
ask snapshot <<<"BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY; SELECT pg_export_snapshot();"
ask hidden <"$here/hidden-tables.sql"
ask live <"$here/fingerprint.sql"

dump="$work/erp.dump"
PGOPTIONS="$live_options" pg_dump "$LIVE_DATABASE_URL" --format=custom --compress=zstd:6 --file="$dump" \
  --snapshot="$(cat "$work/snapshot")" --enable-row-security --no-owner --no-acl \
  --lock-wait-timeout=60s --exclude-table-data=public.session
exec 3>&-
wait "$session"
say "copied: $(wc -l <"$work/live") lines to compare, $(du -h "$dump" | cut -f1)"

name="erp-$(date -u +%Y%m%dT%H%M%SZ).dump.age"
age --recipient "$BACKUP_AGE_RECIPIENT" --output "$work/$name" "$dump"
upload() { # upload <folder>: rclone compares the checksum with the storage's own
  rclone copyto --s3-no-check-bucket --retries 5 "$work/$name" "offsite:$BACKUP_BUCKET/$1/$name"
  say "uploaded $1/$name"
}

matches_live() { # restore the copy here and compare it with live
  local copy="host=$work user=postgres dbname=erp_restore"
  initdb --pgdata="$work/data" --auth=trust --username=postgres --encoding=UTF8 --locale=C.UTF-8 >/dev/null &&
    pg_ctl -D "$work/data" -w -l "$work/postgres.log" -o "-c listen_addresses='' -c unix_socket_directories=$work \
      -c fsync=off -c full_page_writes=off -c synchronous_commit=off -c max_wal_size=2GB" start >/dev/null &&
    createdb --host="$work" --username=postgres erp_restore &&
    pg_restore --dbname="$copy" --exit-on-error --no-owner --no-acl --jobs=2 "$dump" &&
    psql "$copy" "${quiet[@]}" --file="$here/fingerprint.sql" >"$work/restored" &&
    diff "$work/live" "$work/restored" | head -20 &&
    cmp --silent "$work/live" "$work/restored"
}
started=$SECONDS
if ! matches_live; then
  # Better a copy that may need repair than none; the alarm still sounds.
  upload unverified
  fail "the restored copy does not match live"
fi
say "restored and matched live in $((SECONDS - started)) s"

# The storage deletes each folder's old files by its own rules; this job never deletes.
upload recent
kept() { rclone lsf "offsite:$BACKUP_BUCKET/$1/" --include "erp-$2*" 2>/dev/null | grep -q .; }
kept daily "$(date -u +%Y%m%d)" || upload daily
kept monthly "$(date -u +%Y%m)" || upload monthly

# Reported last, so that one unreadable table never costs the backup of all the others.
hidden=$(awk -F'\t' '$2 > 0 { print $1 }' "$work/hidden" | paste -sd' ')
[ -z "$hidden" ] || fail "uploaded, but rows of these tables may be missing: $hidden"
[ -z "${BACKUP_HEARTBEAT_URL:-}" ] || curl --fail --silent --show-error --max-time 20 --retry 3 --output /dev/null "$BACKUP_HEARTBEAT_URL"
say "done"
