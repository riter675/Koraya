#!/usr/bin/env bash
# Deploys the checked-out commit on this host: builds the API jar and the images, then (re)starts the stack.
# Refuses a commit whose GitHub CI did not pass, unless SKIP_CI_CHECK=1 (emergencies only).
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"; root="$(cd "$here/../.." && pwd)"
cd "$root"
[ -f "$here/.env" ] || { echo "missing $here/.env: run ./init-secrets.sh <host> first" >&2; exit 1; }

git pull --ff-only
sha="$(git rev-parse HEAD)"
if [ "${SKIP_CI_CHECK:-0}" != "1" ]; then
  repo="$(git remote get-url origin | sed -E 's#(git@github.com:|https://github.com/)##; s#\.git$##')"
  ci="$(curl -fsS "https://api.github.com/repos/$repo/actions/runs?head_sha=$sha&per_page=1" \
        | grep -o '"conclusion": *"[a-z_]*"' | head -1 | sed 's/.*"\([a-z_]*\)"$/\1/' || true)"
  [ "$ci" = "success" ] || { echo "CI for $sha is '${ci:-not finished}': not deploying (SKIP_CI_CHECK=1 to override)" >&2; exit 1; }
fi

echo "Building API jar for $sha (tests already ran in CI)"
mkdir -p "$HOME/.cache/koraya-gradle"
# Host paths for Docker: as-is on Linux; Windows form under Git Bash, whose path rewriting is turned off for this call.
hostpath() { if command -v cygpath >/dev/null 2>&1; then cygpath -w "$1"; else printf '%s' "$1"; fi; }
MSYS_NO_PATHCONV=1 docker run --rm -u "$(id -u):$(id -g)" -v "$(hostpath "$root")":/src -v "$(hostpath "$HOME/.cache/koraya-gradle")":/gradle -e GRADLE_USER_HOME=/gradle -w /src \
  eclipse-temurin:21-jdk-alpine@sha256:c07bb82e004a166b5d3d63b84ad70e2e822f228505e2e0c0b8dfdc2890d22f13 \
  ./gradlew --no-daemon -q bootJar

cd "$here"
docker compose build --pull
docker compose up -d --wait --wait-timeout 300 caddy app web
# The Caddyfile is a bind mount: a changed route is only picked up on reload (zero downtime, no-op if unchanged).
MSYS_NO_PATHCONV=1 docker compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile
docker image prune -f >/dev/null
echo "Deployed $sha: https://$(grep '^KORAYA_HOST=' .env | cut -d= -f2)"
