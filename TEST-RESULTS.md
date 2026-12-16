# Final Hunt local verification results

Run against the corrected private data file on 16 December 2026.

| Check | Result |
|---|---:|
| JavaScript module syntax | 20 modules passed |
| Inline page-script syntax | 5 scripts passed |
| Server-side mock-database checks | 236 passed, 0 failed |
| Terminal page behaviour checks | 10 passed, 0 failed |
| QR workbook/private-data consistency | 52 of 52 team QR assignments matched |

The server tests exercise all 13 teams' full progression, password case-insensitivity, significant spaces, wrong-team QR rejection, out-of-order rejection, final foyer gating, organiser access and confirmed reset/session invalidation.

**Important limitation:** the server suite uses the supplied mock progress database. It does not verify the Neon/PostgreSQL driver, real SQL schema creation, transaction behaviour, Vercel deployment, environment variables, printed QR scans, or physical-device browser/audio behaviour. Those checks remain mandatory before production.

## Addendum — real PostgreSQL engine run (16 December 2026, Claude)

Executed against a local PostgreSQL via `tests/real-pg.mjs` (node-postgres shim replacing the Neon HTTP driver; SQL unmodified except the fix below).

| Check | Result |
|---|---:|
| Real-SQL integration checks (13 teams full run, troll dedupe, concurrency, reset race, epoch invalidation, persistence) | 135 passed, 0 failed |
| Original suite after patch (236 server + 10 page + syntax) | all passing |

**Defect found and fixed:** 8 simultaneous cold-start instances on an empty database -> 7 failed with `pg_type_typname_nsp_index` unique violation (concurrent `CREATE TABLE IF NOT EXISTS`). Self-healed on retry, but could 503 first requests. Schema initialisation now runs in one transaction behind `pg_advisory_xact_lock`; the same storm then produced 0 errors.

Still NOT verified: the actual `@neondatabase/serverless` driver, Neon pooling, Vercel runtime, real devices.
