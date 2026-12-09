#!/usr/bin/env bash
# Released Flyway migrations are immutable: a changed checksum makes every deployed database refuse to start, and an
# edited migration would never run where the old version already ran. Only new files may be added, with a version
# above every existing one. Usage: scripts/ci/check-migrations.sh <base commit>
set -euo pipefail
DIR=src/main/resources/db/migration
BASE=${1:-}
if [ -z "$BASE" ] || [ "$BASE" = "0000000000000000000000000000000000000000" ] || ! git cat-file -e "$BASE^{commit}" 2>/dev/null; then
  echo "No base commit to compare with: immutability check skipped (naming checks still run)."
else
  changed=$(git diff --name-status --no-renames "$BASE" HEAD -- "$DIR" | awk '$1 != "A" {print}')
  if [ -n "$changed" ]; then
    echo "Released migrations were modified or deleted (add a new migration instead):" >&2
    echo "$changed" >&2
    exit 1
  fi
  max_base=$(git ls-tree --name-only "$BASE" "$DIR/" | sed -nE 's#.*/V([0-9]+)__.*\.sql$#\1#p' | sort -n | tail -1)
  for f in $(git diff --name-only --diff-filter=A "$BASE" HEAD -- "$DIR"); do
    v=$(basename "$f" | sed -nE 's/^V([0-9]+)__.*\.sql$/\1/p')
    if [ -n "$max_base" ] && [ -n "$v" ] && [ "$v" -le "$max_base" ]; then
      echo "$f: version $v is not above the latest released version $max_base" >&2; exit 1
    fi
  done
fi
bad=$(ls "$DIR" | grep -vE '^V[0-9]+__[a-z0-9_]+\.sql$' || true)
[ -z "$bad" ] || { echo "Migration file names must match V<n>__<lower_snake>.sql: $bad" >&2; exit 1; }
dups=$(ls "$DIR" | sed -E 's/^V([0-9]+)__.*/\1/' | sort | uniq -d)
[ -z "$dups" ] || { echo "Duplicate migration versions: $dups" >&2; exit 1; }
echo "Migrations OK: $(ls "$DIR" | wc -l | tr -d ' ') files, versions unique, released files unchanged."
