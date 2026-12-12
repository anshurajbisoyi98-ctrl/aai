# Runbook

> Synthetic data only. Every staff screen shows the draft banner until `CLINICAL_SIGNOFF=true`.

## 1. First-time setup (development)

Requirements: Node ≥ 24, pnpm, PostgreSQL 16+ (Docker or Homebrew).

```bash
pnpm install
```

Database, with Docker:

```bash
pnpm db:up
```

Database, without Docker (macOS Homebrew):

```bash
brew install postgresql@17 && brew services start postgresql@17
```

```bash
psql -d postgres -c "CREATE ROLE hosp LOGIN PASSWORD 'hosp_dev_only' CREATEDB;" && createdb -O hosp hosp && createdb -O hosp hosp_test
```

Then:

```bash
cp apps/api/.env.example apps/api/.env
```

```bash
pnpm --filter @hosp/api run db:generate && pnpm --filter @hosp/api exec prisma migrate deploy && pnpm seed
```

## 2. Run

```bash
pnpm dev:api
```

```bash
pnpm dev:web
```

Open http://localhost:5173. Pair the browser with a seeded device: get the ID with
`psql -d hosp -c 'select id, label from "Device"'`; the dev secrets are in `seed/data.ts`
(e.g. `dev-secret-sonc-counter-1`). Unlock with a seeded staff code and PIN (e.g. clerk `C101` / `1111`).
Admin and IT accounts (`A601`, `I701`, `S801`) use password login (`DEV_PASSWORD` in `seed/data.ts`).

## 3. Check

```bash
pnpm lint && pnpm typecheck && pnpm test
```

`pnpm test` resets `hosp_test` itself (drops the schema and re-applies the committed migrations). Never point `TEST_DATABASE_URL` at a database whose name lacks "test"; the helpers refuse to run.

### End-to-end tests (tap budgets)

Needs a database called `hosp_e2e` (created once) and Playwright's Chromium:

```bash
createdb -O hosp hosp_e2e
```

```bash
pnpm --filter @hosp/web exec playwright install chromium
```

```bash
pnpm e2e
```

`pnpm e2e` resets and seeds `hosp_e2e`, then starts its own API (port 4300) and web (port 5300).

## 4. Reset synthetic data

Run this yourself (Prisma blocks it for AI agents):

```bash
pnpm db:reset
```

This drops the dev database schema, re-applies the migrations and reloads the seed. Audit rows can't be deleted any other way: the database rejects UPDATE, DELETE and TRUNCATE on `AuditLog` and `VisitEvent`.

## 5. Simulated clock (demos and tests)

With `SIM_CLOCK=true` (never in production; the server refuses to start that way), a SYSADMIN with a password session can:

- `GET /admin/clock`: the current simulated time and offset
- `POST /admin/clock/advance {"minutes": 30}`: move forward and fire any escalations now due

## 6. Health

`GET /health` (public, no personal data) checks the database, the escalation worker heartbeat (≤ 3 ticks old, at least 30 s) and the socket server. It returns `200 {"status":"ok"}` or `503 {"status":"degraded"}`.

**Pilot requirement (not yet built):** an outside monitor, on a different machine, polls `/health`. If it fails for 2 minutes, it sends an SMS to IT_ON_CALL. The alert path must not depend on this server.

## 7. Backups

Daily, from cron on the server; then copy the `.enc` file off the server:

```bash
DATABASE_URL=... BACKUP_PASSPHRASE_FILE=/etc/hta/backup.key scripts/backup.sh /var/backups/hta
```

Monthly restore test, into an empty database whose name contains `restore`; record the result here:

```bash
TARGET_DATABASE_URL=postgresql://.../hta_restore_test BACKUP_PASSPHRASE_FILE=/etc/hta/backup.key scripts/restore.sh /var/backups/hta/hta-YYYYMMDDTHHMMSSZ.dump.enc
```

| Date       | Backup file | Restored OK | Audit rows | By  |
| ---------- | ----------- | ----------- | ---------- | --- |
| (none yet) |             |             |            |     |

## 8. Device registration (production path)

An IT or SYSADMIN user with a password session calls `POST /admin/devices` with label, location, department and a token-number block that doesn't overlap any other device. The reply shows the device secret **once**. Enter the ID and secret on the device's setup screen. To retire a device, call `POST /admin/devices/:id/deactivate`; this also ends its open sessions.

## 9. Counter downtime (M1)

If the counter screen can't reach the server, the clerk:

1. Presses **Print blank form** (works from any screen that loaded once; keep a printed stack at each counter).
2. Writes the next number from the counter's token block on the patient's OPD card, and fills one row of the counter log (time, token, UHID or phone, year of birth, sex, looks unwell, consent).
3. Sends anyone who looks unwell to the triage nurse as normal: paper never delays care.
4. When the network returns, back-enters each row through the Issue token screen and staples the log to the day's register.

Token blocks come from the device's registration, so paper numbers never collide with another counter. Check them on the admin device list.

## 10. Public queue board (M2)

Open `http://<server>/board/<departmentId>` on the waiting-hall screen (no login; get the ID with `psql -d hosp -c 'select id, code from "Department"'`). Run the browser in kiosk mode. If the network drops, the board keeps the last update and shows "Connection lost"; staff call tokens aloud until it returns.

## 11. Triage downtime (M2)

Nurses press **Print blank form** on the triage screen for the downtime triage form (same fields, NEWS2 chart on the right). Any red flag or NEWS2 ≥ 7: RED, tell the triage lead in person at once. Enter each form on the triage card when the screen is back; the clocks then start from that time, so write the real time on the form.

## 12. Not yet written (needed before any pilot)

- Spoken queue calls (need native-speaker clips)
- Back-entry of downtime triage forms with their real times
- Back-entry that keeps the paper token number (today, back-entry issues a new number)
- Kiosk-mode browser with silent printing (M1)
- NTP clock sync check, log retention, error-spike alerts
