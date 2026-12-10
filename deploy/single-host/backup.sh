#!/usr/bin/env bash
# pgBackRest backup to object storage. Usage: backup.sh full|diff|check|info. Does nothing until backup.env exists.
set -euo pipefail
cd "$(dirname "$0")"
[ -f backup.env ] || { echo "$(date -u +%FT%TZ) backups not configured (no backup.env)"; exit 0; }
type="${1:-diff}"
pgb() { docker compose exec -T -u postgres postgres pgbackrest --stanza=koraya "$@"; }
case "$type" in
  full|diff)
    pgb stanza-create   # idempotent: succeeds when the stanza already exists and matches
    echo "$(date -u +%FT%TZ) $type backup"; pgb --type="$type" backup ;;
  check) pgb check ;;
  info)  pgb info ;;
  *) echo "usage: $0 full|diff|check|info" >&2; exit 2 ;;
esac
