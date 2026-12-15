FO-YAY — ANASTOMOSIS 2026
TEST RUN PROJECT

CURRENT LIVE SITE
https://treasurehunttest.vercel.app

PROJECT STRUCTURE
- site/index.html — team authentication and event briefing
- site/clue-01.html through site/clue-04.html — clue terminals
- site/report-to-foyer.html — final test-run checkpoint
- site/organiser.html — organiser dashboard
- site/qr-codes.html — staff QR print station
- api/ — Vercel serverless endpoints
- lib/progress-db.mjs — Neon PostgreSQL persistence

DEPLOYMENT
This project is deployed on Vercel, not Netlify.
The Vercel project is named treasurehunttest.
The production output directory is site.
The api directory contains serverless functions and must remain at the repository root.
Deploy through the connected GitHub repository or Vercel CLI. Do not deploy the site folder as a static-only upload because the API routes and database-backed progress are required.

REQUIRED VERCEL ENVIRONMENT VARIABLE NAMES
- TEAM_OC_CODE
- ORGANISER_ACCESS_CODE
- SESSION_SECRET
- CLUE_1_PASSWORD
- CLUE_2_PASSWORD
- CLUE_3_PASSWORD
- CLUE_4_PASSWORD
- FOYER_ACCESS_CODE
- POSTGRES_URL (or DATABASE_URL_UNPOOLED / DATABASE_URL)

Keep every value secret. Never add passwords, access codes, session secrets, database URLs, clue text, QR tokens, or private event data to this repository, README files, screenshots, issues, or commit messages.

SECURITY AND FLOW
- Clue content is encrypted and decrypted server-side.
- Clue progression is enforced by the API; later clues require every preceding clue.
- Team and organiser sessions use signed, HttpOnly, Secure cookies.
- Progress, troll incidents, and foyer arrivals are stored in Neon PostgreSQL.
- The foyer endpoint checks completion server-side; a direct URL is not sufficient.
- The organiser dashboard and reset endpoint require an organiser session.
- Vercel environment variables are the source of truth for access credentials.

TEST CHECKLIST
1. Start from a clean test state using the organiser reset control.
2. Authenticate the team and open Clue 1.
3. Confirm that Clues 2, 3, and 4 cannot be opened out of order, even with a later clue password.
4. Confirm that correct passwords unlock the next clue and progress persists.
5. Test incorrect team access, clue passwords, organiser credentials, and foyer passcode.
6. Test session expiry and return-to-destination behaviour.
7. Confirm that foyer access remains blocked until all four clues are complete and the final passcode is accepted.
8. Test the QR print sheet and every QR code on a phone.
9. Test Safari audio after a user gesture; browser audio restrictions may require the on-screen replay control.
10. Check organiser progress, troll tracking, foyer arrivals, and reset.

IMPORTANT
This repository has previously contained sensitive clue passphrases in its Git history. Keep the repository private and rotate any credentials that were exposed before using them in a live event. Removing a secret from the latest README does not remove it from earlier commits.
