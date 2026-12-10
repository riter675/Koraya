#!/usr/bin/env bash
# Creates .env with fresh random secrets for this host. Run once on the server; never commit .env.
# Usage: ./init-secrets.sh koraya-demo.duckdns.org
set -euo pipefail
cd "$(dirname "$0")"
host="${1:?usage: ./init-secrets.sh <public host name>}"
[[ "$host" =~ ^[a-z0-9.-]+$ ]] || { echo "invalid host name: $host" >&2; exit 1; }
if [ -e .env ]; then echo ".env already exists: refusing to overwrite secrets (data is encrypted with them)" >&2; exit 1; fi
umask 077
cat > .env <<ENV
KORAYA_HOST=$host
POSTGRES_PASSWORD=$(openssl rand -hex 24)
DB_RUNTIME_PASSWORD=$(openssl rand -hex 24)
CRYPTO_ACTIVE_KEY_ID=k1
CRYPTO_KEY_K1=$(openssl rand -base64 32)
KORAYA_SESSION_SECRET=$(openssl rand -base64 48 | tr -d '\n')
PGBACKREST_CIPHER_PASS=$(openssl rand -base64 48 | tr -d '\n')
ENV
echo "Wrote $(pwd)/.env (mode 600). Copy it to a safe place outside this server: without CRYPTO_KEY_K1 and"
echo "PGBACKREST_CIPHER_PASS, encrypted data and backups cannot be read."
