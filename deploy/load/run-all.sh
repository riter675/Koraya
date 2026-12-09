#!/usr/bin/env bash
# Runs the load profiles one after another against the isolated stack and samples container CPU/memory every 10 s.
# Outputs: deploy/load/results/<profile>.txt (k6 report), <profile>-summary.json (raw), docker-stats.csv.
# Usage: deploy/load/run-all.sh [profiles...]   (default: normal peak stress recovery soak)
set -uo pipefail
export MSYS_NO_PATHCONV=1
cd "$(dirname "$0")"
PROFILES=${*:-normal peak stress recovery soak}
compose() { docker compose -f docker-compose.load.yml "$@"; }
( while true; do
    docker stats --no-stream --format '{{.Name}},{{.CPUPerc}},{{.MemUsage}}' 2>/dev/null | grep koraya-load | sed "s/^/$(date -u +%H:%M:%S),/"
    sleep 10
  done ) >> results/docker-stats.csv &
SAMPLER=$!
trap 'kill $SAMPLER 2>/dev/null' EXIT
for p in $PROFILES; do
  echo "== $p started $(date -u +%H:%M:%S)" | tee -a results/docker-stats.csv
  compose run --rm -e PROFILE="$p" -e SOAK_DURATION="${SOAK_DURATION:-30m}" k6 run --quiet /scripts/workload.js > "results/$p.txt" 2>&1
  echo "== $p finished $(date -u +%H:%M:%S) exit=$?" | tee -a results/docker-stats.csv
  sleep 30   # let the system settle between profiles
done
