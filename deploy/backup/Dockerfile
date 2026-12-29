# PostgreSQL 17 with pgBackRest (encrypted backups, continuous WAL archiving, point-in-time restore).
# ca-certificates: the base image has no root certificates, so TLS to the object storage would be refused.
# Packages come from the PostgreSQL project's signed apt repository (PGDG), already configured in the base image.
FROM postgres:17-bookworm@sha256:1eff563f6c868b9b433566e9f3cf6e5c79fbd3b95bf70ec7277d376cdbfc50d7
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates pgbackrest=2.60.1-1.pgdg12+1 \
 && rm -rf /var/lib/apt/lists/* \
 && install -d -o postgres -g postgres -m 0750 /var/lib/pgbackrest /var/log/pgbackrest /var/spool/pgbackrest /etc/pgbackrest
COPY pgbackrest.conf /etc/pgbackrest/pgbackrest.conf
RUN chown postgres:postgres /etc/pgbackrest/pgbackrest.conf && chmod 0640 /etc/pgbackrest/pgbackrest.conf
COPY --chmod=0755 backup-metrics.sh /usr/local/bin/backup-metrics.sh
