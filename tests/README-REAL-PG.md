# Real-PostgreSQL integration test (optional, needs a throwaway database)

Runs the unmodified `lib/progress-db.mjs` SQL against a real PostgreSQL engine using a node-postgres shim in place of the Neon HTTP driver.
It verifies SQL, transactions, concurrency, epoch invalidation and reset. It does NOT verify the Neon driver itself or Vercel.

    npm install && npm install --no-save pg
    # point the Neon package at the shim (local test copy only; never commit node_modules):
    rm -rf node_modules/@neondatabase/serverless && mkdir -p node_modules/@neondatabase/serverless && cp tests/pg-shim/* node_modules/@neondatabase/serverless/
    POSTGRES_URL=postgres://USER:PASS@localhost:5432/THROWAWAY_DB FINAL_DATA_FILE=/abs/path/FINAL_HUNT_DATA.corrected.private.json node tests/real-pg.mjs

WARNING: the test DROPs the final_* tables first. Use ONLY a disposable local database, never the Final Hunt database and never Test Run's.
