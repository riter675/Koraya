#!/usr/bin/env bash
# Restores a pg_dump custom-format file into a THROWAWAY container and prints what it contains (DISASTER_RECOVERY.md).
# Roles are cluster objects that pg_dump does not include, and the row-level security policies reference
# fincore_app / fincore_system and the schema owner's default privileges: they are created first, as on a real
# recovery target (where deploy/postgres/bootstrap-roles.sql creates them).
# Usage: deploy/backup/verify-logical-dump.sh /absolute/path/to/fincore.dump [owner role, default fincore]
set -euo pipefail
export MSYS_NO_PATHCONV=1
DUMP=${1:?usage: verify-logical-dump.sh <dump file> [owner role]}
OWNER=${2:-fincore}
C=koraya-restore-check
cleanup() { docker rm -f $C >/dev/null 2>&1 || true; }
trap cleanup EXIT
cleanup
DIR=$(cd "$(dirname "$DUMP")" && { pwd -W 2>/dev/null || pwd; })   # pwd -W: Windows path under Git Bash
docker run -d --name $C -e POSTGRES_PASSWORD="$(openssl rand -hex 16)" -v "$DIR:/backups:ro" postgres:17-alpine >/dev/null
for _ in $(seq 1 60); do docker exec $C pg_isready -q -U postgres 2>/dev/null && break; sleep 1; done; sleep 2
docker exec $C psql -U postgres -qtAX -v ON_ERROR_STOP=1 \
  -c "CREATE ROLE \"$OWNER\" NOLOGIN" -c "CREATE ROLE fincore_app NOLOGIN" -c "CREATE ROLE fincore_system NOLOGIN"   -c "CREATE DATABASE fincore OWNER \"$OWNER\""
t=$(date +%s)
docker exec $C pg_restore -U postgres -d fincore --exit-on-error "/backups/$(basename "$DUMP")"
echo "restore: OK in $(( $(date +%s) - t ))s"
docker exec $C psql -U postgres -d fincore -tAX -F ' ' \
  -c "SELECT 'schema version', max(version::int) FROM flyway_schema_history WHERE success" \
  -c "SELECT 'tables', count(*) FROM information_schema.tables WHERE table_schema = 'public'" \
  -c "SELECT 'rls tables', count(*) FROM pg_class WHERE relrowsecurity AND relnamespace = 'public'::regnamespace" \
  -c "SELECT 'organizations', count(*) FROM organization" \
  -c "SELECT 'transactions', count(*) FROM financial_transaction" \
  -c "SELECT 'audit events', count(*) FROM audit_event"
