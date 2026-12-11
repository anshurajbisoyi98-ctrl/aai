#!/usr/bin/env bash
# Encrypted database backup (MASTER_PROMPT 12.1). Run daily from cron on the server, then
# copy the .enc file OFF the server (e.g. rsync to the hospital backup host).
#   DATABASE_URL=... BACKUP_PASSPHRASE_FILE=/etc/hta/backup.key scripts/backup.sh /var/backups/hta
set -euo pipefail
: "${DATABASE_URL:?DATABASE_URL is required}"
: "${BACKUP_PASSPHRASE_FILE:?BACKUP_PASSPHRASE_FILE is required (never pass the passphrase on the command line)}"
OUT_DIR="${1:-./backups}"
mkdir -p "$OUT_DIR"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
FILE="$OUT_DIR/hta-$STAMP.dump.enc"
pg_dump --format=custom --no-owner "$DATABASE_URL" \
  | openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass "file:$BACKUP_PASSPHRASE_FILE" -out "$FILE"
sha256sum "$FILE" 2>/dev/null > "$FILE.sha256" || shasum -a 256 "$FILE" > "$FILE.sha256"
echo "backup written: $FILE"
