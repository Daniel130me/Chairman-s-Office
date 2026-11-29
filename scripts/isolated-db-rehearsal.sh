#!/usr/bin/env bash
# Full isolated database rehearsal: backup, verified restore, migration twice,
# reconciliation and before/after comparison.
#
# Requires DATABASE_URL for a Neon branch whose database comment contains
# "isolated-preview" (see scripts/isolated-db-rehearsal.mjs). Refuses to run
# otherwise, so it can never touch production. Needs pg_dump/pg_restore/psql
# matching the server major version. Output contains no secrets.
set -euo pipefail
: "${DATABASE_URL:?DATABASE_URL is required}"
OUT="${REHEARSAL_OUT:-/tmp/rehearsal}"
RESTORE_DB="${RESTORE_DB:-restore_verify}"
mkdir -p "$OUT"
# Use the direct (non-pooled) endpoint: pg_dump/pg_restore set session state
# that a transaction-mode pooler could leak into other clients.
DATABASE_URL="${DATABASE_URL/-pooler./.}"
export DATABASE_URL
cd "$(dirname "$0")/.."

echo "== commit $(git rev-parse HEAD 2>/dev/null || echo unknown)"
node scripts/isolated-db-rehearsal.mjs guard

# Build a URL for the disposable restore database on the same branch.
RESTORE_URL="$(node -e 'const u=new URL(process.env.DATABASE_URL);u.pathname="/"+process.argv[1];console.log(u.href)' "$RESTORE_DB")"

echo "== 1. baseline fingerprint and reconciliation"
node scripts/isolated-db-rehearsal.mjs fingerprint > "$OUT/pre.json"
node scripts/reconcile-worlds.mjs | tee "$OUT/reconcile-pre.txt"

echo "== 2. logical backup"
pg_dump --format=custom --no-owner --no-privileges --dbname="$DATABASE_URL" --file="$OUT/backup.dump"
ls -l "$OUT/backup.dump" | awk '{print "backup bytes:",$5}'
pg_restore --list "$OUT/backup.dump" | grep -c ' TABLE ' | sed 's/^/backup table entries: /'

echo "== 3. restore into disposable database $RESTORE_DB"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -qc "DROP DATABASE IF EXISTS $RESTORE_DB WITH (FORCE)" -c "CREATE DATABASE $RESTORE_DB"
pg_restore --no-owner --no-privileges --exit-on-error --dbname="$RESTORE_URL" "$OUT/backup.dump"
DATABASE_URL="$RESTORE_URL" node scripts/isolated-db-rehearsal.mjs fingerprint > "$OUT/restored.json"
node scripts/isolated-db-rehearsal.mjs compare "$OUT/pre.json" "$OUT/restored.json"
DATABASE_URL="$RESTORE_URL" node scripts/reconcile-worlds.mjs | tee "$OUT/reconcile-restored.txt"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -qc "DROP DATABASE $RESTORE_DB WITH (FORCE)"

echo "== 4. complete migration entrypoint, twice"
printf 'DATABASE_URL=%s\n' "$DATABASE_URL" > .env.local
trap 'rm -f .env.local' EXIT
npm run --silent db:migrate
node scripts/isolated-db-rehearsal.mjs fingerprint > "$OUT/post1.json"
npm run --silent db:migrate
node scripts/isolated-db-rehearsal.mjs fingerprint > "$OUT/post2.json"

echo "== 5. compare balances and counts"
echo "-- first migration vs baseline (new tables allowed):"
node scripts/isolated-db-rehearsal.mjs compare "$OUT/pre.json" "$OUT/post1.json" --allow-new-tables
echo "-- second migration vs first (must be identical):"
node scripts/isolated-db-rehearsal.mjs compare "$OUT/post1.json" "$OUT/post2.json"

echo "== 6. reconciliation after migration"
node scripts/reconcile-worlds.mjs | tee "$OUT/reconcile-post.txt"
echo "== rehearsal complete"
