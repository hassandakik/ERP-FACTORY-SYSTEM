#!/usr/bin/env bash
# Runs the private database and the test service together. If either stops, the
# container stops, so the host restarts both.
set -uo pipefail
postgres -D /srv/database -c listen_addresses=127.0.0.1 -c unix_socket_directories=/tmp \
  -c shared_buffers=32MB -c max_connections=40 &
database=$!
until pg_isready --host=127.0.0.1 --quiet; do
  kill -0 "$database" 2>/dev/null || exit 1
  sleep 0.2
done
node --max-old-space-size=256 /srv/service/service.mjs &
service=$!
trap 'kill -TERM "$service" 2>/dev/null' TERM INT
wait -n "$service" "$database"
status=$?
kill -TERM "$service" 2>/dev/null
wait "$service"
kill -INT "$database" 2>/dev/null
wait "$database"
exit "$status"
