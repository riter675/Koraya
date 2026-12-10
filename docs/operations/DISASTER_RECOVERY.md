# Backups and disaster recovery

Status: **designed and drill-tested locally; not yet operated in any hosted environment.** Numbers below were measured
on a developer workstation (Docker Desktop, Windows 11) on 2026-12-09 with small data sets. They prove that the
procedures work. They do not prove anything about production volumes.

## 1. Objectives

| Objective | Target | How it is met |
|---|---|---|
| RPO (maximum data loss) | **15 min** | Continuous WAL archiving, `archive_timeout = 60 s`: a committed transaction reaches the repository within about 1 min under normal operation. |
| RTO (time to service) | **4 h** | Point-in-time restore from the last full or differential backup plus WAL replay, using a scripted procedure that has been rehearsed (section 6). |

These are targets, not contractual commitments. They are only met in production if all of the following hold:
- the repository is off-host, in object storage in another failure domain;
- backup freshness is monitored and alerted on (see OBSERVABILITY.md);
- the drill is run on a schedule.

## 2. What must be recoverable

| Asset | Where it lives | Protection |
|---|---|---|
| All business data, audit trail, imported files (BYTEA `import_file.content`), outbox, encrypted secrets and wrapped data keys | PostgreSQL database `fincore` | pgBackRest (physical + WAL), plus a weekly logical dump |
| Roles `fincore_app`, `fincore_system`, the runtime login and the owner | PostgreSQL cluster (global objects) | Recreated by `deploy/postgres/bootstrap-roles.sql`. Not included in `pg_dump`. |
| Key-encryption keys `CRYPTO_KEY_k*` | Secret manager | Escrowed separately from the backups. **A backup is useless without them** (ADR-0021). |
| Backup repository passphrase `PGBACKREST_REPO1_CIPHER_PASS` | Secret manager | Escrowed separately from the repository. |
| Session-sealing key of the frontend (`SESSION_SECRET`) | Secret manager | Losing it only signs users out. |
| Application images | Container registry | Rebuilt from a tagged commit if lost. |

There is no other state. The application instances are stateless, and the BFF refresh-coordination cache is
process-local and disposable.

## 3. Mechanisms

### 3.1 Physical backups and WAL archiving (primary)

- **Tool:** pgBackRest 2.60.1 from the PostgreSQL project's signed apt repository. The image is
  `deploy/backup/Dockerfile` (base pinned by digest) and the configuration is `deploy/backup/pgbackrest.conf`.
- **PostgreSQL settings:**
  - `wal_level=replica`
  - `archive_mode=on`
  - `archive_timeout=60`
  - `archive_command='pgbackrest --stanza=koraya archive-push %p'`
- **Encryption:** the repository is encrypted (`repo1-cipher-type=aes-256-cbc`) with a passphrase from the
  environment. The drill checks that the repository cannot be read without it. Compression is `zst`.
- **Schedule (production):**
  - full backup weekly (Sunday 02:00 UTC);
  - differential backup daily (02:00 UTC);
  - WAL archived continuously.
  - Retention: 2 full backups and all of their WAL, so point-in-time recovery reaches back 1 to 2 weeks.
  - Extend the retention if regulators or customers require it (see COMPLIANCE_READINESS.md).
- **Repository location (production):** object storage (`repo1-type=s3` plus `repo1-s3-*`) in another region or
  provider, with object lock or versioning against deletion by a compromised host. The access key is limited to that
  bucket. The S3 path was tested with `deploy/single-host` (docker-compose + `backup.sh`) against an S3-compatible
  server over TLS (SeaweedFS, path-style URIs): stanza creation, full and differential backups, WAL archiving,
  `check`, and a restore from the bucket into a fresh volume with the row count compared. Re-run on 2026-12-10 with
  `deploy/single-host/restore-test.sh`, which automates that restore (throwaway resources, archiving off, exact row
  counts per table, duration): 2,000 rows restored, 1,000 of them only in archived WAL, ready in 10 s. Not yet run
  against a real provider endpoint (Backblaze B2 is the chosen target, DEPLOY_SINGLE_HOST.md section 6).

### 3.2 Logical dumps (secondary)

- `pg_dump -Fc` weekly and before every migration deployment. A dump is portable across major versions and
  architectures, and is used for long-term archives and for forensic copies.
- Encrypt the dump before it leaves the host, for example with `age` or `gpg --symmetric` using a key held in the
  secret manager, and store it apart from the pgBackRest repository.
- A dump only restores after the roles exist (section 5.2). This was found during the verification: the RLS policies
  and default privileges reference roles that `pg_dump` does not export.

### 3.3 Local development stack

`docker-compose.yml` keeps `postgres:17-alpine` **without** archiving. The physical backup image is Debian (glibc),
and switching an existing alpine (musl) data volume to it can change text collation order and silently corrupt
indexes on text columns. A migration to the Debian image is a dump and restore (section 5.2), not an image swap. Local
data is protected by `pg_dump` before risky operations.

## 4. Behaviour of the application after a restore

- **Outbox:** events that were `PENDING` or `PROCESSING` at the target time are delivered again (at-least-once). Each
  webhook carries the original event id, and receivers must deduplicate on it (docs/api/webhooks.md). Emails may be
  sent twice.
- **Sessions:** refresh tokens issued after the target time no longer exist, so those users sign in again. Tokens
  revoked after the target time are valid again. **After a point-in-time restore, revoke all sessions:**
  `UPDATE user_session SET revoked_at = now(), revoke_reason = 'DISASTER_RECOVERY' WHERE revoked_at IS NULL` (access and refresh tokens are checked against their session).
- **Audit trail:** events after the target time are lost together with the data they describe. Record the restore
  itself as an incident, with the target time and the reason.
- **Imports:** an import that was running at the target time is picked up again by the outbox. Duplicates are refused
  by the file hash and by the line fingerprints.

## 5. Procedures

### 5.1 Point-in-time restore (physical)

1. Declare the incident and stop the application instances, so that nothing writes to the old primary.
2. Choose the target, a time just before the damage, in UTC, and write it in the incident record.
3. Provision an empty data volume on the replacement host with the same image and configuration.
4. `pgbackrest --stanza=koraya --type=time "--target=<UTC time>" --target-action=promote restore`, with
   `PGBACKREST_REPO1_CIPHER_PASS` set.
5. Start PostgreSQL and wait for `SELECT pg_is_in_recovery()` to return `false`.
6. Run `deploy/postgres/bootstrap-roles.sql`. It is idempotent: it sets the runtime password and checks memberships.
7. Start one application instance. The startup checks must pass:
   - Flyway validates;
   - "Database runtime login … is least-privilege";
   - no "data key … not configured" error.
8. Run the checks in section 5.3, then revoke the sessions (section 4), then reopen traffic.
9. Run a new full backup at once, because the restored cluster starts a new timeline.

### 5.2 Restore from a logical dump

1. Create the cluster, then the owner role and the roles from `bootstrap-roles.sql`. Without them `pg_restore` fails
   on the first policy.
2. `createdb -O <owner> fincore`, then `pg_restore -d fincore --exit-on-error <dump>`, without `--no-owner`, so
   that table ownership stays with the owner (ADR-0020).
3. Continue from step 7 above.
4. `deploy/backup/verify-logical-dump.sh <dump> [owner]` rehearses steps 1 and 2 in a throwaway container.

### 5.3 Post-restore checks

- `flyway_schema_history` is at the expected version.
- `/actuator/health/readiness` is `UP`.
- Row counts of `organization`, `financial_transaction` and `audit_event` are plausible against the last known
  figures.
- The re-encryption metric `fincore_crypto_encrypted_values` lists only configured keys.
- A test sign-in, a read of one known organization and the reconciliation summary all work.

## 6. Drill results (measured)

### 6.1 Physical: `deploy/backup/dr-drill.sh`

The drill uses throwaway containers and volumes named `koraya-dr-drill-*` and removes them at exit. It never touches
application data. Run on 2026-12-09:

| Step | Result |
|---|---|
| Stanza creation, `pgbackrest check` | OK |
| Full backup (22.2 MB, 966 files, empty cluster) | **3 s** |
| 1000 rows written after the backup; target time noted; 500 rows written after it; WAL switched | Segment archived **1 s** after the switch. 0 archiver failures since the stanza was created. |
| Data volume and container destroyed | — |
| Point-in-time restore, WAL replay and promotion | **4 s** |
| Restored data | **1000** rows before the target, **0** after it, as expected |
| Repository read without the passphrase | **Refused** (encrypted, `aes-256-cbc`) |

### 6.2 Logical: `deploy/backup/verify-logical-dump.sh`

The run used the dump of the local database taken before migration V14 (210 KB):
- restore OK in 2 s;
- schema version 13;
- 34 tables, of which 23 have row-level security;
- the expected data present.

The first attempt failed because the roles were missing. The procedure in 5.2 was corrected accordingly.

### 6.3 What these numbers do not show

- Restore time grows with database size and WAL volume. Estimate it in staging with a copy of the real size before
  relying on the 4 h RTO.
- Network throughput to object storage was not measured.

## 7. Drill schedule and ownership

- Run the physical drill quarterly, and after any change to PostgreSQL, pgBackRest or the roles. It runs in staging
  against a restore of a production backup. **Never run it in production.**
- Record each drill (date, backup used, restore duration, checks) in the operations log. A failed drill is an
  incident.
- Owner: the operator on duty. Backup freshness and archive failures are alerted (OBSERVABILITY.md, alerts
  `KorayaBackupStale` and `KorayaWalArchiveFailing`).
