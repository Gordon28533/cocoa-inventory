# Backup and restore (PostgreSQL)

The app stores everything (users, items, requisitions, audit log) in Postgres, so a database dump is the backup.

## Take a backup

```bash
export DATABASE_URL='postgresql://user:pass@host:5432/dbname'   # same value the API uses
./scripts/backup.sh          # Windows: scripts\backup.bat
```

Output: `backups/inventory_<timestamp>.dump` (compressed custom format). The script checks the dump is readable before keeping it, and prunes dumps older than `RETENTION_DAYS` (default 14).

Needs `pg_dump` and `pg_restore` (PostgreSQL client tools). Use the same major version as the server, or newer.

## Restore

Restore into an **empty scratch database first** to prove the backup works, and only then into production.

```bash
createdb inventory_restore_test
pg_restore --no-owner --no-privileges --dbname=postgresql://user:pass@host:5432/inventory_restore_test backups/inventory_YYYYMMDD_HHMMSS.dump
psql postgresql://user:pass@host:5432/inventory_restore_test -c 'SELECT count(*) FROM users;'
```

To restore over production, point `--dbname` at the production database and add `--clean --if-exists`. This drops and recreates the tables, so stop the API first and keep a fresh dump of the current state before you do it.

## Where to keep backups

A backup on the same machine or provider account as the database is not enough. Copy each dump off-site (for example a private cloud bucket or another drive), and run the backup on a schedule (cron, or a Render cron job).

## Render hosting

If the database is Render Postgres, check your plan's retention before relying on it. Render's free Postgres instances expire after a limited period and do not include the backup guarantees of paid plans, so a scheduled `pg_dump` copied off-site is the safe option on the free tier. Confirm current terms at https://render.com/docs/postgresql-backups.

## Rehearsal

Do the restore test above once now, and again after any schema change. A backup you have never restored is a guess.
