@echo off
REM PostgreSQL backup for the inventory system (Windows).
REM Usage: set DATABASE_URL=postgresql://user:pass@host:5432/db  then run scripts\backup.bat
REM Needs pg_dump / pg_restore on PATH (PostgreSQL client tools).
setlocal

if "%DATABASE_URL%"=="" (
  echo Set DATABASE_URL to your Postgres connection string first.
  exit /b 1
)
if "%BACKUP_DIR%"=="" set BACKUP_DIR=%~dp0..\backups
if "%RETENTION_DAYS%"=="" set RETENTION_DAYS=14

if not exist "%BACKUP_DIR%" mkdir "%BACKUP_DIR%"

for /f %%a in ('powershell -NoProfile -Command "Get-Date -Format yyyyMMdd_HHmmss"') do set STAMP=%%a
set OUT=%BACKUP_DIR%\inventory_%STAMP%.dump

echo Dumping database...
pg_dump --format=custom --no-owner --no-privileges --dbname="%DATABASE_URL%" --file="%OUT%.partial"
if errorlevel 1 (
  del "%OUT%.partial" 2>nul
  echo Backup failed.
  exit /b 1
)
pg_restore --list "%OUT%.partial" >nul
if errorlevel 1 (
  del "%OUT%.partial" 2>nul
  echo Backup verification failed: dump is not readable by pg_restore.
  exit /b 1
)
move /y "%OUT%.partial" "%OUT%" >nul

forfiles /p "%BACKUP_DIR%" /m inventory_*.dump /d -%RETENTION_DAYS% /c "cmd /c del @path" 2>nul

echo Backup OK: %OUT%
echo Reminder: copy it somewhere OFF this machine (see docs\backup-and-restore.md).
