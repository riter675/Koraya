#!/usr/bin/env bash
# Restore test from the object-storage repository (docs/operations/DISASTER_RECOVERY.md). Restores the latest backup
# plus archived WAL into THROWAWAY Docker resources named koraya-restore-test-*, starts that copy with WAL archiving
# off (it must never write into the repository), then compares exact row counts table by table with the live
# database. The application's containers and volumes are only read. Prints the measured duration.
# UNLOGGED tables (rate_limit_window, V9: transient counters) are never in a physical backup, by PostgreSQL design:
# they come back empty, so they are left out of the comparison.
# Usage: ./restore-test.sh        (after ./backup.sh full has succeeded at least once)
set -euo pipefail
export MSYS_NO_PATHCONV=1   # Git Bash on Windows would rewrite the container paths; no effect elsewhere
cd "$(dirname "$0")"
[ -f backup.env ] || { echo "backups not configured (no backup.env)" >&2; exit 1; }
P=koraya-restore-test
PGBACKREST_REPO1_CIPHER_PASS="$(grep -E '^PGBACKREST_CIPHER_PASS=' .env | cut -d= -f2-)"
export PGBACKREST_REPO1_CIPHER_PASS   # passed by name only: never on a command line
live="$(docker compose ps -q postgres)"
[ -n "$live" ] || { echo "the postgres service is not running" >&2; exit 1; }
IMAGE="$(docker inspect "$live" -f '{{.Image}}')"   # the very image the live database runs
net="$(docker inspect "$live" -f '{{range $k, $v := .NetworkSettings.Networks}}{{$k}}{{end}}')"

cleanup() { docker rm -f $P-db >/dev/null 2>&1 || true; docker volume rm -f $P-data >/dev/null 2>&1 || true; }
trap cleanup EXIT
cleanup

# Dollar quotes are SQL, not shell expansions.
# shellcheck disable=SC2016
counts='SELECT t.table_name || $$=$$ || (xpath($$/row/c/text()$$, query_to_xml(format($$SELECT count(*) AS c FROM public.%I$$, t.table_name), false, true, $$$$)))[1]::text
        FROM information_schema.tables t JOIN pg_class c ON c.relname = t.table_name AND c.relnamespace = $$public$$::regnamespace
        WHERE t.table_schema = $$public$$ AND t.table_type = $$BASE TABLE$$ AND c.relpersistence <> $$u$$ ORDER BY 1'

start=$(date +%s)
echo "$(date -u +%FT%TZ) restoring the latest backup into $P-data"
docker run --rm --network "$net" --env-file backup.env -e PGBACKREST_REPO1_CIPHER_PASS -u postgres \
  -v $P-data:/var/lib/postgresql/data "$IMAGE" pgbackrest --stanza=koraya restore >/dev/null
docker run -d --name $P-db --network "$net" --env-file backup.env -e PGBACKREST_REPO1_CIPHER_PASS \
  -v $P-data:/var/lib/postgresql/data "$IMAGE" postgres -c archive_mode=off >/dev/null
for _ in $(seq 1 300); do
  if [ "$(docker exec -u postgres $P-db psql -U fincore -qtAX -d fincore -c 'SELECT pg_is_in_recovery()' 2>/dev/null)" = "f" ]; then break; fi
  sleep 1
done
[ "$(docker exec -u postgres $P-db psql -U fincore -qtAX -d fincore -c 'SELECT pg_is_in_recovery()')" = "f" ] \
  || { echo "restored copy did not finish recovery" >&2; docker logs --tail 30 $P-db >&2; exit 1; }
elapsed=$(( $(date +%s) - start ))

restored="$(docker exec -u postgres $P-db psql -U fincore -qtAX -d fincore -c "$counts")"
current="$(docker compose exec -T -u postgres postgres psql -U fincore -qtAX -d fincore -c "$counts")"
tables=$(printf '%s\n' "$restored" | grep -c '=')
rows=$(printf '%s\n' "$restored" | awk -F= '{s += $2} END {print s + 0}')
echo "restored: $tables tables, $rows rows, service-ready copy in ${elapsed}s"
if [ "$restored" = "$current" ]; then
  echo "RESULT: OK, row counts identical to the live database for every table"
else
  echo "RESULT: DIFFERENT (writes after the last archived WAL segment explain small gaps; archive_timeout is 5 min):"
  diff <(printf '%s\n' "$current") <(printf '%s\n' "$restored") | grep '^[<>]' || true
  exit 1
fi
