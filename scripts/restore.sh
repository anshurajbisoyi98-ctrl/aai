#!/usr/bin/env bash
# Restore an encrypted backup into an EMPTY database (monthly restore test, 12.1).
#   TARGET_DATABASE_URL=postgresql://.../hta_restore_test BACKUP_PASSPHRASE_FILE=... scripts/restore.sh backups/hta-....dump.enc
set -euo pipefail
: "${TARGET_DATABASE_URL:?TARGET_DATABASE_URL is required}"
: "${BACKUP_PASSPHRASE_FILE:?BACKUP_PASSPHRASE_FILE is required}"
FILE="${1:?backup file required}"
case "$TARGET_DATABASE_URL" in
  *restore*|*test*) ;;
  *) echo "Refusing: target database name must contain 'restore' or 'test'." >&2; exit 1 ;;
esac
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass "file:$BACKUP_PASSPHRASE_FILE" -in "$FILE" \
  | pg_restore --no-owner --exit-on-error --dbname "$TARGET_DATABASE_URL"
psql "$TARGET_DATABASE_URL" -tAc 'SELECT count(*) FROM "AuditLog"' | xargs echo "restored audit rows:"
