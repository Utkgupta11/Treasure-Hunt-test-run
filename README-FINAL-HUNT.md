# Anastomosis 2026 — Final Hunt

This is a separate Final Hunt application. It must be deployed to its own Vercel project and connected to its own PostgreSQL database. It must never share Test Run sessions, environment variables, progress tables or reset operations.

## What is included

- `site/index.html` — team access-code entry and Final Hunt briefing.
- `site/terminal.html` — shared terminal page for Clue 1 and team-specific QR 2–5.
- `site/report-to-foyer.html` — foyer announcement, available only after QR 5.
- `site/organiser.html` — Final Hunt organiser dashboard, adapted to the Test Run's amber medical-terminal style.
- `site/organiser-qr.html` — organiser-authenticated QR print station (1 common QR + 52 team QR codes).
- `api/` — team login, session, progression, foyer, organiser, QR and reset APIs.
- `lib/hunt.mjs` — private team-data loader and validation.
- `lib/session.mjs` — signed, scoped sessions. Team and foyer sessions carry a database session epoch so an organiser reset invalidates old sessions.
- `lib/progress-db.mjs` — Final Hunt-specific PostgreSQL tables (`final_*`).
- `tests/` — mock-database server tests and terminal page tests.

## Private team data

The private JSON is intentionally not included in this code ZIP. Set its complete JSON content as the sensitive Vercel environment variable `FINAL_HUNT_DATA`. Never commit the private JSON or expose it in frontend files.

The corrected private data file supplied separately contains formatting-only fixes:
- Team Code Brown, Clue 2: convert the literal `_x000B_` marker to a normal line break.
- Team Triage Trackers, Clue 4: insert a line break between the two consecutive clue passages.

No clue wording, credentials, QR tokens or team assignments were otherwise changed.

## Environment variables

Configure these in the separate Final Hunt Vercel project:

- `FINAL_HUNT_DATA` — full private JSON content; mark Sensitive.
- `SESSION_SECRET` — a new, long random secret, different from the Test Run.
- `ORGANISER_ACCESS_CODE` — Final Hunt organiser password.
- `POSTGRES_URL` — connection string for the separate Final Hunt PostgreSQL database.

See `.env.example` for variable names only. Do not put real secrets in Git.

## Install and local checks

Requires Node.js 20 or newer.

```bash
npm install
# Put the private data file in the repository root (it is git-ignored), or point FINAL_DATA_FILE at it:
cp /path/to/FINAL_HUNT_DATA.private.json ./FINAL_HUNT_DATA.private.json
npm test      # syntax + headers + server + page + privacy checks
# or: FINAL_DATA_FILE=/absolute/path/to/FINAL_HUNT_DATA.private.json npm test
```

`npm test` finishes with a privacy check: it fails if the private file name patterns are not git-ignored, if any private/credential/workbook file is tracked, or if any access code, password, QR token, clue or riddle from the private file appears in a tracked file or in git history. `npm run build` (used by Vercel) never needs the private file.

The test suite uses a mock progress database. It verifies application logic but does not replace a real PostgreSQL integration test.

## Reset behaviour

The organiser dashboard includes an explicit-confirmation reset. It clears Final Hunt progress, troll records and foyer visits while preserving team configuration. The reset increments a database session epoch, invalidating existing team and foyer sessions. The organiser session remains valid.

Do not use reset after the live hunt begins. Perform the final reset only after the organiser has completed rehearsal and explicitly authorises it.

## Deployment

Deploy this project separately from the Test Run. Use a preview deployment first. Before promoting to production:

1. Configure all sensitive environment variables and the separate PostgreSQL database.
2. Confirm the database tables initialise successfully.
3. Test login, every QR transition, wrong-team QR, wrong passwords, session expiry, reset and organiser dashboard against real PostgreSQL.
4. Validate the common QR and all 52 team QR destinations against the placement workbook.
5. Add a Vercel Firewall rate-limit rule for `POST /api/team-login` and `POST /api/terminal`; the in-code limiter is per serverless instance.
6. Complete a phone-based rehearsal before printing/placing the final QR sheets.

## Remaining external verification

- Real PostgreSQL transaction and session-epoch reset behaviour has not been exercised in this sandbox.
- Vercel environment variables, project configuration and production deployment have not been set up here.
- Troll image assets were not included in the original ZIP. See `ASSETS-REQUIRED.md`.
- Safari and mobile audio still require real-device testing.
