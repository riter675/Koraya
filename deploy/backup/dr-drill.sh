#!/usr/bin/env bash
# Disaster-recovery drill (docs/operations/DISASTER_RECOVERY.md). Runs ONLY on throwaway Docker resources named
# koraya-dr-drill-*; it never touches the application's database or volumes.
#
#  1. starts PostgreSQL with WAL archiving to an encrypted pgBackRest repository, takes a full backup;
#  2. writes 1000 rows after the backup (they exist only in archived WAL), notes the target time, writes 500 more;
#  3. destroys the database container and its data volume (simulated loss);
#  4. restores to the target time and checks: 1000 rows present, the 500 later rows absent;
#  5. checks the repository cannot be read without the cipher passphrase.
# Prints measured durations. Usage: deploy/backup/dr-drill.sh
set -euo pipefail
export MSYS_NO_PATHCONV=1
P=koraya-dr-drill
IMAGE=koraya/postgres-pgbackrest:17
DATA=$P-data REPO=$P-repo
CIPHER=$(openssl rand -base64 48)   # throwaway passphrase for this drill only

cleanup() { docker rm -f $P-db >/dev/null 2>&1 || true; docker volume rm -f $DATA $REPO >/dev/null 2>&1 || true; }
trap cleanup EXIT
cleanup

psqlc() { docker exec -u postgres $P-db psql -v ON_ERROR_STOP=1 -qtAX -d postgres -c "$1"; }
start_db() {
  docker run -d --name $P-db -e POSTGRES_PASSWORD="$(openssl rand -hex 16)" -e PGBACKREST_REPO1_CIPHER_PASS="$CIPHER" \
    -v $DATA:/var/lib/postgresql/data -v $REPO:/var/lib/pgbackrest $IMAGE \
    postgres -c wal_level=replica -c archive_mode=on -c archive_timeout=60 \
             -c "archive_command=pgbackrest --stanza=koraya archive-push %p" >/dev/null
  for _ in $(seq 1 120); do
    if docker exec -u postgres $P-db pg_isready -q -d postgres 2>/dev/null && [ "$(psqlc 'SELECT pg_is_in_recovery()' 2>/dev/null)" = "f" ]; then return 0; fi
    sleep 1
  done
  docker logs $P-db | tail -20; echo "database did not become ready" >&2; exit 1
}
now() { date +%s; }

echo "== build image"; docker build -q -t $IMAGE "$(dirname "$0")" >/dev/null
docker volume create $DATA >/dev/null; docker volume create $REPO >/dev/null
echo "== start database with WAL archiving"; start_db
# The image's init runs a temporary server first: wait until the final server is the one answering.
sleep 3
docker exec -u postgres $P-db pgbackrest --stanza=koraya stanza-create
docker exec -u postgres $P-db pgbackrest --stanza=koraya check
# Segments the server tried to archive before the stanza existed failed and are retried: only count failures from now on.
psqlc "SELECT pg_stat_reset_shared('archiver')" >/dev/null

echo "== full backup"; t=$(now)
docker exec -u postgres $P-db pgbackrest --stanza=koraya --type=full backup
backup_s=$(( $(now) - t ))

echo "== writes after the backup"
psqlc "CREATE TABLE drill (id int PRIMARY KEY, phase text NOT NULL, at timestamptz NOT NULL DEFAULT clock_timestamp())"
psqlc "INSERT INTO drill (id, phase) SELECT g, 'before-target' FROM generate_series(1, 1000) g"
sleep 2; TARGET=$(psqlc "SELECT to_char(clock_timestamp() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS.US') || '+00'"); sleep 2
psqlc "INSERT INTO drill (id, phase) SELECT g, 'after-target' FROM generate_series(1001, 1500) g"
# Wait until the WAL segment holding the last commit is archived (archive_timeout bounds this in normal operation).
SEG=$(psqlc "SELECT pg_walfile_name(pg_current_wal_lsn())"); psqlc "SELECT pg_switch_wal()" >/dev/null; t=$(now)
until [ "$(psqlc "SELECT coalesce(last_archived_wal >= '$SEG', false) FROM pg_stat_archiver")" = "t" ]; do
  [ $(( $(now) - t )) -lt 120 ] || { echo "DRILL FAILED: WAL $SEG not archived" >&2; exit 1; }; sleep 1
done
echo "WAL segment $SEG archived after $(( $(now) - t ))s"
echo "target time: $TARGET; archiver failures since stanza creation: $(psqlc 'SELECT failed_count FROM pg_stat_archiver')"

echo "== simulated loss: container and data volume destroyed"
docker rm -f $P-db >/dev/null; docker volume rm $DATA >/dev/null; docker volume create $DATA >/dev/null

echo "== point-in-time restore"; t=$(now)
docker run --rm -u postgres -e PGBACKREST_REPO1_CIPHER_PASS="$CIPHER" -v $DATA:/var/lib/postgresql/data -v $REPO:/var/lib/pgbackrest $IMAGE \
  pgbackrest --stanza=koraya --type=time "--target=$TARGET" --target-action=promote restore
start_db
restore_s=$(( $(now) - t ))

before=$(psqlc "SELECT count(*) FROM drill WHERE phase = 'before-target'")
after=$(psqlc "SELECT count(*) FROM drill WHERE phase = 'after-target'")
echo "rows before target: $before (expected 1000), rows after target: $after (expected 0)"
[ "$before" = "1000" ] && [ "$after" = "0" ] || { echo "DRILL FAILED: restored data does not match the target" >&2; exit 1; }

echo "== freshness metrics exported for alerting (backup-metrics.sh)"
docker exec -u postgres -e PGBACKREST_REPO1_CIPHER_PASS="$CIPHER" $P-db backup-metrics.sh | grep -v '^#'

echo "== repository is encrypted"
if docker run --rm -u postgres -v $REPO:/var/lib/pgbackrest $IMAGE pgbackrest --stanza=koraya info >/dev/null 2>&1; then
  echo "DRILL FAILED: repository readable without the cipher passphrase" >&2; exit 1
fi
docker run --rm -u postgres -e PGBACKREST_REPO1_CIPHER_PASS="$CIPHER" -v $REPO:/var/lib/pgbackrest $IMAGE pgbackrest --stanza=koraya info | grep -E "cipher|full backup|wal archive min/max" || true
echo "repository unreadable without the passphrase: OK"

echo "== DRILL PASSED: full backup ${backup_s}s, restore + WAL replay + promotion ${restore_s}s"
