#!/usr/bin/env bash
# pgBackRest backup to object storage. Usage: backup.sh full|diff|check|info. Does nothing until backup.env exists.
# When BACKUP_HEARTBEAT_URL is set in backup.env, full/diff runs ping it on success and <url>/fail on failure.
set -Eeuo pipefail   # -E: the ERR trap (failure heartbeat) also fires inside functions
cd "$(dirname "$0")"
[ -f backup.env ] || { echo "$(date -u +%FT%TZ) backups not configured (no backup.env)"; exit 0; }
heartbeat="$(grep -E '^BACKUP_HEARTBEAT_URL=' backup.env | cut -d= -f2- || true)"
ping_hb() { [ -n "$heartbeat" ] && curl -fsS -m 10 --retry 3 -o /dev/null "$heartbeat$1" || true; }
type="${1:-diff}"
pgb() { docker compose exec -T -u postgres postgres pgbackrest --stanza=koraya "$@"; }
case "$type" in
  full|diff)
    trap 'ping_hb /fail' ERR
    pgb stanza-create   # idempotent: succeeds when the stanza already exists and matches
    echo "$(date -u +%FT%TZ) $type backup"; pgb --type="$type" backup
    pgb check
    ping_hb "" ;;
  check) pgb check ;;
  info)  pgb info ;;
  *) echo "usage: $0 full|diff|check|info" >&2; exit 2 ;;
esac
