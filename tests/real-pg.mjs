// REAL-PostgreSQL integration test (uses lib/progress-db.mjs unmodified, with a node-postgres shim for the Neon driver).
import fs from "node:fs"; import pg from "pg";
const URL = process.env.POSTGRES_URL;
import { dataFilePath } from "./data-file.mjs";
const DATA = JSON.parse(fs.readFileSync(dataFilePath(), "utf8"));
process.env.FINAL_HUNT_DATA = JSON.stringify(DATA); process.env.SESSION_SECRET = "real-pg-test-secret"; process.env.ORGANISER_ACCESS_CODE = "Org Pass 9";
const admin = new pg.Pool({ connectionString: URL, max: 4 });
const Q = async (t, v) => (await admin.query(t, v)).rows;
let pass = 0, fail = 0; const failures = [];
const ok = (c, m) => { c ? pass++ : (fail++, failures.push(m), console.log("FAIL:", m)); };
const section = (s) => console.log("\n== " + s);

// ---- clean slate: drop only final_* tables; create a stand-in "Test Run" table that must survive everything
await admin.query("DROP TABLE IF EXISTS final_unlocks, final_troll_visits, final_foyer_visits, final_teams, final_hunt_meta, hunt_progress CASCADE");
await admin.query("CREATE TABLE hunt_progress (team text, stage int)"); await admin.query("INSERT INTO hunt_progress VALUES ('testrun',3)");

// ---- 1. concurrent cold-start schema initialisation (several independent module instances = several serverless instances)
section("1. Concurrent schema initialisation on an EMPTY database");
const insts = await Promise.all(Array.from({ length: 8 }, (_, i) => import("../lib/progress-db.mjs?inst=" + i)));
const settled = await Promise.allSettled(insts.map((m) => m.getSessionEpoch()));
const cold = settled.filter((s) => s.status === "rejected");
console.log(`   ${settled.length - cold.length}/${settled.length} cold-start instances initialised without error` + (cold.length ? ` | first error: ${cold[0].reason?.message}` : ""));
const retry = await Promise.allSettled(insts.map((m) => m.getSessionEpoch()));
ok(retry.every((s) => s.status === "fulfilled"), "after cold-start storm, every instance succeeds on retry (self-heals)");
const tabs = (await Q("SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_name LIKE 'final_%' ORDER BY 1")).map((r) => r.table_name);
ok(JSON.stringify(tabs) === JSON.stringify(["final_foyer_visits", "final_hunt_meta", "final_teams", "final_troll_visits", "final_unlocks"]), "all 5 final_* tables exist: " + tabs.join(","));
ok(Number((await Q("SELECT session_epoch e FROM final_hunt_meta"))[0].e) === 1, "epoch starts at 1");
globalThis.__coldStormFailures = cold.length;

// ---- API harness (same shape as tests/run.mjs)
const mods = {}; for (const n of ["team-login", "team-session", "terminal", "foyer-status", "organiser-login", "progress", "unlock", "organiser-qr", "reset-final-hunt"]) mods[n] = (await import(`../api/${n}.mjs`)).default;
const sess = await import("../lib/session.mjs"); const { hunt } = await import("../lib/hunt.mjs"); const H = hunt();
let ipn = 100;
async function call(name, { method = "POST", body, cookies = {}, ip } = {}) {
  const headers = { "x-forwarded-for": ip || ("10.9." + (ipn++ % 250) + "." + (ipn % 250)) };
  const c = Object.entries(cookies).map(([k, v]) => k + "=" + v).join("; "); if (c) headers.cookie = c;
  const out = { status: 0, json: null, set: [] };
  const res = { setHeader(k, v) { if (k.toLowerCase() === "set-cookie") out.set = [].concat(v); }, status(s) { out.status = s; return this; }, json(b) { out.json = b; return this; } };
  await mods[name]({ method, headers, body }, res); return out;
}
const grab = (r, n) => { const s = r.set.find((x) => x.startsWith(n + "=")); return s ? s.slice(n.length + 1).split(";")[0] : null; };
const org = await call("organiser-login", { body: { password: "org pass 9" } }); ok(org.status === 200, "organiser login"); const O = { foyay_organiser_session: grab(org, "foyay_organiser_session") };

// ---- 2. all 13 teams, full run, real SQL
section("2. Full run, all 13 teams, real PostgreSQL");
const ck = {}, fck = {};
for (const [i, t] of DATA.teams.entries()) {
  const ip = "11.0.0." + (i + 1);
  let r = await call("team-login", { body: { code: t.accessCode.toUpperCase() }, ip }); ok(r.status === 200, t.name + " login");
  ck[t.id] = { foyay_team_session: grab(r, "foyay_team_session") };
  r = await call("terminal", { body: { action: "start" }, cookies: ck[t.id], ip }); ok(r.status === 200 && r.json.text === t.stages[0].clue, t.name + " clue 1");
  for (let n = 2; n <= 4; n++) {
    const s = t.stages[n - 1];
    r = await call("terminal", { body: { action: "unlock", token: s.token, password: s.unlockPassword.toUpperCase() }, cookies: ck[t.id], ip });
    ok(r.status === 200 && r.json.text === s.clue && r.json.mysteryWord === s.mysteryWord.trim(), t.name + " QR" + n);
  }
  r = await call("foyer-status", { method: "GET", cookies: ck[t.id], ip }); ok(r.status === 403, t.name + " foyer closed before final QR");
  r = await call("terminal", { body: { action: "unlock", token: t.stages[4].token, password: t.stages[4].unlockPassword }, cookies: ck[t.id], ip }); ok(r.status === 200 && r.json.redirect === "/report-to-foyer.html", t.name + " final QR");
  fck[t.id] = { foyay_foyer_session: grab(r, "foyay_foyer_session") };
  ok(Number((await Q("SELECT count(*) c FROM final_foyer_visits WHERE team_id=$1", [t.id]))[0].c) === 0, t.name + " final QR alone records no foyer arrival");
  r = await call("foyer-status", { method: "GET", cookies: fck[t.id], ip }); ok(r.status === 200 && r.json.announcement === "REPORT TO THE FOYER", t.name + " foyer open");
}
ok(Number((await Q("SELECT count(*) c FROM final_unlocks"))[0].c) === 13 * 5, "65 unlock rows (13 teams x stages 1-5)");
ok(Number((await Q("SELECT count(DISTINCT team_id) c FROM final_foyer_visits"))[0].c) === 13, "13 foyer visits");
let r = await call("progress", { method: "GET", cookies: O });
ok(r.status === 200 && r.json.teams.length === 13 && r.json.teams.every((t) => t.status === "Completed" && t.finalUnlocked && t.unlockedCount === 4), "organiser dashboard: 13 Completed (real aggregation query)");
ok(Array.isArray(r.json.foyer.summary) && r.json.foyer.summary.length === 13, "foyer stats query returns 13 rows");

// ---- 3. negatives + troll tracking via SQL dedupe
section("3. Troll tracking and dedupe (real SQL)");
const A = DATA.teams[0], B = DATA.teams[1];
await Q("DELETE FROM final_troll_visits");
for (let i = 0; i < 3; i++) await call("terminal", { body: { action: "probe", token: A.stages[1].token }, cookies: ck[B.id], ip: "12.0.0.1" });
ok(Number((await Q("SELECT count(*) c FROM final_troll_visits WHERE troll_type='wrong_team_qr' AND team_id=$1", [B.id]))[0].c) === 1, "3 rapid wrong-team scans -> 1 row (20s dedupe)");
await call("terminal", { body: { action: "unlock", token: A.stages[1].token, password: "wrong1" }, cookies: ck[A.id], ip: "12.0.0.2" });
await call("terminal", { body: { action: "unlock", token: A.stages[1].token, password: "wrong2" }, cookies: ck[A.id], ip: "12.0.0.2" });
ok(Number((await Q("SELECT count(*) c FROM final_troll_visits WHERE troll_type='wrong_clue_password' AND team_id=$1", [A.id]))[0].c) === 2, "each wrong password counted (no dedupe)");
await call("team-login", { body: { code: "not-a-code" }, ip: "12.0.0.3" });
ok(Number((await Q("SELECT count(*) c FROM final_troll_visits WHERE troll_type='wrong_team_code'"))[0].c) === 1, "wrong access code logged as UNIDENTIFIED");
r = await call("progress", { method: "GET", cookies: O }); ok(r.status === 200 && r.json.trolls.summary.length >= 3 && r.json.trolls.recent.length >= 4, "troll summary/recent queries work");

// ---- 4. concurrent progression
section("4. Concurrent progression (same team, many requests at once)");
await call("reset-final-hunt", { cookies: O, body: { confirmation: "RESET FINAL HUNT" } });
const T = DATA.teams[2]; r = await call("team-login", { body: { code: T.accessCode }, ip: "13.0.0.1" }); const ckT = { foyay_team_session: grab(r, "foyay_team_session") };
const starts = await Promise.all(Array.from({ length: 10 }, () => call("terminal", { body: { action: "start" }, cookies: ckT, ip: "13.0.1." + ipn++ % 200 })));
ok(starts.every((x) => x.status === 200), "10 parallel 'start' all succeed");
ok(Number((await Q("SELECT count(*) c FROM final_unlocks WHERE team_id=$1", [T.id]))[0].c) === 1, "10 parallel starts -> exactly 1 stage-1 row");
const par = await Promise.all(Array.from({ length: 10 }, (_, i) => call("terminal", { body: { action: "unlock", token: T.stages[1].token, password: T.stages[1].unlockPassword }, cookies: ckT, ip: "13.1.0." + (i + 1) })));
ok(par.every((x) => x.status === 200), "10 parallel correct unlocks of QR2 all succeed (idempotent)");
ok(Number((await Q("SELECT count(*) c FROM final_unlocks WHERE team_id=$1 AND stage=2", [T.id]))[0].c) === 1, "...exactly one stage-2 row");
const outOfOrder = await call("terminal", { body: { action: "unlock", token: T.stages[3].token, password: T.stages[3].unlockPassword }, cookies: ckT, ip: "13.2.0.1" });
ok(outOfOrder.status === 403, "QR4 still refused when QR3 not done (state read from real DB)");
// two devices of the same team progressing different stages simultaneously
r = await call("team-login", { body: { code: T.accessCode }, ip: "13.3.0.1" }); const ckT2 = { foyay_team_session: grab(r, "foyay_team_session") };
const dev = await Promise.all([call("terminal", { body: { action: "unlock", token: T.stages[2].token, password: T.stages[2].unlockPassword }, cookies: ckT, ip: "13.3.0.2" }), call("terminal", { body: { action: "unlock", token: T.stages[2].token, password: T.stages[2].unlockPassword }, cookies: ckT2, ip: "13.3.0.3" })]);
ok(dev.every((x) => x.status === 200), "two devices unlocking the same stage simultaneously both succeed");

// ---- 5. reset + epoch invalidation + race
section("5. Reset, session-epoch invalidation, reset race");
r = await call("team-login", { body: { code: DATA.teams[3].accessCode }, ip: "14.0.0.1" }); const old = { foyay_team_session: grab(r, "foyay_team_session") };
await call("terminal", { body: { action: "start" }, cookies: old, ip: "14.0.0.1" });
const T4 = DATA.teams[3]; for (let n = 2; n <= 5; n++) r = await call("terminal", { body: { action: "unlock", token: T4.stages[n - 1].token, password: T4.stages[n - 1].unlockPassword }, cookies: old, ip: "14.0.0.1" });
const oldFoyer = { foyay_foyer_session: grab(r, "foyay_foyer_session") };
ok((await call("foyer-status", { method: "GET", cookies: oldFoyer })).status === 200, "pre-reset foyer session valid");
r = await call("reset-final-hunt", { cookies: O, body: { confirmation: "wrong" } }); ok(r.status === 400, "reset without confirmation refused");
ok(Number((await Q("SELECT count(*) c FROM final_unlocks"))[0].c) > 0, "...and nothing was deleted");
const racers = Array.from({ length: 40 }, (_, i) => call("terminal", { body: { action: "unlock", token: T4.stages[1 + (i % 4)].token, password: T4.stages[1 + (i % 4)].unlockPassword }, cookies: old, ip: "14.1.0." + (i + 1) }));
const resetP = (async () => { await new Promise((r) => setTimeout(r, 5)); return call("reset-final-hunt", { cookies: O, body: { confirmation: "RESET FINAL HUNT" } }); })();
const [rr] = await Promise.all([resetP, ...racers]);
ok(rr.status === 200, "reset succeeded while 40 stale-session writes were in flight");
const counts = await Q("SELECT (SELECT count(*) FROM final_unlocks) u,(SELECT count(*) FROM final_teams) t,(SELECT count(*) FROM final_foyer_visits) f,(SELECT count(*) FROM final_troll_visits) v,(SELECT session_epoch FROM final_hunt_meta) e");
ok(Number(counts[0].u) === 0 && Number(counts[0].t) === 0 && Number(counts[0].f) === 0, `after reset race: unlocks=${counts[0].u} teams=${counts[0].t} foyer=${counts[0].f} (no stale write survived)`);
ok(Number(counts[0].e) === 3, "epoch advanced by each confirmed reset (now " + counts[0].e + ")");
ok((await call("team-session", { method: "GET", cookies: old })).status === 401, "old team session rejected after reset");
ok((await call("foyer-status", { method: "GET", cookies: oldFoyer })).status === 401, "old foyer session rejected after reset");
ok((await call("terminal", { body: { action: "start" }, cookies: old })).status === 403, "old team session cannot write after reset");
ok((await call("progress", { method: "GET", cookies: O })).status === 200, "organiser session survives reset");
r = await call("team-login", { body: { code: T4.accessCode }, ip: "14.2.0.1" }); const fresh = { foyay_team_session: grab(r, "foyay_team_session") };
ok(r.status === 200 && (await call("terminal", { body: { action: "start" }, cookies: fresh, ip: "14.2.0.1" })).status === 200, "team can log in and start again after reset");
ok(Number((await Q("SELECT stage FROM hunt_progress"))[0].stage) === 3, "stand-in Test Run table (hunt_progress) untouched by init + reset");

// ---- 6. restart persistence
section("6. Persistence across a new 'instance'");
const fresh2 = await import("../lib/progress-db.mjs?inst=persist");
ok((await fresh2.getUnlockedStages(T4.id)).join() === "1", "new module instance reads same persisted progress from DB");

console.log(`\n${pass} passed, ${fail} failed` + (globalThis.__coldStormFailures ? ` | NOTE: ${globalThis.__coldStormFailures}/8 simultaneous cold-start schema inits errored once (self-healed on retry)` : ""));
await admin.end(); process.exit(fail ? 1 : 0);
