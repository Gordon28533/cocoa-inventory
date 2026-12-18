#!/bin/bash
# PostgreSQL backup for the inventory system.
#
# Usage:  DATABASE_URL=postgresql://user:pass@host:5432/db ./scripts/backup.sh
#
# Writes a compressed, restorable dump to $BACKUP_DIR and deletes dumps older
# than $RETENTION_DAYS. Restore steps: docs/backup-and-restore.md
set -euo pipefail

: "${DATABASE_URL:?Set DATABASE_URL to your Postgres connection string (the same one the API uses)}"

BACKUP_DIR="${BACKUP_DIR:-./backups}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"

command -v pg_dump >/dev/null || { echo "pg_dump not found. Install the PostgreSQL client tools (match your server's major version)." >&2; exit 1; }

mkdir -p "$BACKUP_DIR"
STAMP=$(date +%Y%m%d_%H%M%S)
OUT="$BACKUP_DIR/inventory_$STAMP.dump"
TMP="$OUT.partial"

echo "Dumping database..."
# Custom format (-Fc) is compressed and lets pg_restore restore selectively.
pg_dump --format=custom --no-owner --no-privileges --dbname="$DATABASE_URL" --file="$TMP"

# Fail loudly on an empty or unreadable dump instead of keeping a bad "backup".
if ! pg_restore --list "$TMP" >/dev/null; then
  rm -f "$TMP"
  echo "Backup verification failed: dump is not readable by pg_restore." >&2
  exit 1
fi
mv "$TMP" "$OUT"

echo "Removing dumps older than $RETENTION_DAYS days..."
find "$BACKUP_DIR" -name 'inventory_*.dump' -mtime +"$RETENTION_DAYS" -delete

echo "Backup OK: $OUT ($(du -h "$OUT" | cut -f1))"
echo "Reminder: copy it somewhere OFF this machine (see docs/backup-and-restore.md)."
