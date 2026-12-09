#!/bin/sh
# Writes backup and WAL-archiving freshness in the Prometheus text format, for node_exporter's textfile collector
# (OBSERVABILITY.md alerts KorayaBackupStale, KorayaBackupRepositoryUnreadable, KorayaWalArchiveFailing).
# Runs on the database host as the postgres user, e.g. every minute from cron:
#   * * * * * /usr/local/bin/backup-metrics.sh > /var/lib/node_exporter/textfile/koraya_backup.prom.tmp \
#             && mv /var/lib/node_exporter/textfile/koraya_backup.prom.tmp /var/lib/node_exporter/textfile/koraya_backup.prom
# Needs PGBACKREST_REPO1_CIPHER_PASS in its environment (to read the repository) and local psql access.
set -eu
STANZA=${STANZA:-koraya}
info=$(pgbackrest --stanza="$STANZA" --output=json info 2>/dev/null || echo '')
# Completed backups carry "timestamp":{"start":<epoch>,"stop":<epoch>}; the most recent stop is the last success.
last=$(printf '%s' "$info" | grep -o '"stop":[0-9][0-9]*' | cut -d: -f2 | sort -n | tail -1)
ok=1; [ -n "$last" ] || { ok=0; last=0; }
echo "# HELP koraya_backup_last_success_timestamp_seconds End time of the most recent completed pgBackRest backup."
echo "# TYPE koraya_backup_last_success_timestamp_seconds gauge"
echo "koraya_backup_last_success_timestamp_seconds{stanza=\"$STANZA\"} $last"
echo "# HELP koraya_backup_repository_readable 1 if the repository could be read with the configured passphrase."
echo "# TYPE koraya_backup_repository_readable gauge"
echo "koraya_backup_repository_readable{stanza=\"$STANZA\"} $ok"
psql -qtAX -d postgres -F ' ' -c "SELECT coalesce(extract(epoch FROM last_archived_time)::bigint, 0), failed_count, coalesce(extract(epoch FROM last_failed_time)::bigint, 0) FROM pg_stat_archiver" |
while read -r archived failed failed_at; do
  echo "# HELP koraya_wal_last_archived_timestamp_seconds Time the last WAL segment was archived."
  echo "# TYPE koraya_wal_last_archived_timestamp_seconds gauge"
  echo "koraya_wal_last_archived_timestamp_seconds $archived"
  echo "# HELP koraya_wal_archive_failures_total WAL archiving failures since the statistics were reset."
  echo "# TYPE koraya_wal_archive_failures_total counter"
  echo "koraya_wal_archive_failures_total $failed"
  echo "# HELP koraya_wal_last_failure_timestamp_seconds Time of the last WAL archiving failure (0 if none)."
  echo "# TYPE koraya_wal_last_failure_timestamp_seconds gauge"
  echo "koraya_wal_last_failure_timestamp_seconds $failed_at"
done
