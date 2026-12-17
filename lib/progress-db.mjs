// FINAL HUNT progress store. Uses its own final_* tables, so test-run data in hunt_* tables is never touched or mixed.
import { neon } from "@neondatabase/serverless";
let sqlClient, schemaReady;
function sql(){
 const url=process.env.ANASTOMOSIS_FINAL_HUNT_POSTGRES_URL||process.env.POSTGRES_URL||process.env.DATABASE_URL_UNPOOLED||process.env.DATABASE_URL;
 if(!url)throw new Error("PostgreSQL connection string is missing");
 if(!sqlClient)sqlClient=neon(url);
 return sqlClient;
}
async function ensureSchema(){
 if(!schemaReady){
  schemaReady=(async()=>{
   const q=sql();
   // One transaction guarded by an advisory lock: simultaneous cold-start instances queue instead of racing on CREATE TABLE.
   await q.transaction([
    q`SELECT pg_advisory_xact_lock(724026001)`,
    q`CREATE TABLE IF NOT EXISTS final_hunt_meta (id SMALLINT PRIMARY KEY CHECK (id=1),session_epoch BIGINT NOT NULL DEFAULT 1)`,
    q`INSERT INTO final_hunt_meta(id,session_epoch) VALUES (1,1) ON CONFLICT (id) DO NOTHING`,
    q`CREATE TABLE IF NOT EXISTS final_teams (team_id TEXT PRIMARY KEY,team_name TEXT NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),last_activity_at TIMESTAMPTZ)`,
    q`CREATE TABLE IF NOT EXISTS final_unlocks (team_id TEXT NOT NULL REFERENCES final_teams(team_id) ON DELETE CASCADE,stage INTEGER NOT NULL,unlocked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),PRIMARY KEY(team_id,stage))`,
    q`CREATE TABLE IF NOT EXISTS final_troll_visits (id BIGSERIAL PRIMARY KEY,team_id TEXT NOT NULL,team_name TEXT,troll_type TEXT NOT NULL,stage INTEGER,visited_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`,
    q`CREATE INDEX IF NOT EXISTS final_troll_team_type_idx ON final_troll_visits(team_id,troll_type,visited_at DESC)`,
    q`CREATE TABLE IF NOT EXISTS final_foyer_visits (id BIGSERIAL PRIMARY KEY,team_id TEXT NOT NULL,team_name TEXT NOT NULL,visited_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`,
    q`CREATE INDEX IF NOT EXISTS final_foyer_team_idx ON final_foyer_visits(team_id,visited_at DESC)`
   ]);
  })();
 }
 try{await schemaReady;}catch(error){schemaReady=null;throw error;}
}
export async function registerTeam(teamId,teamName){
 await ensureSchema();
 await sql()`INSERT INTO final_teams(team_id,team_name,last_activity_at) VALUES (${teamId},${teamName},NOW()) ON CONFLICT(team_id) DO UPDATE SET team_name=EXCLUDED.team_name,last_activity_at=NOW()`;
}
export async function getSessionEpoch(){
 await ensureSchema();
 const rows=await sql()`SELECT session_epoch AS epoch FROM final_hunt_meta WHERE id=1`;
 return Number(rows[0]?.epoch ?? 1);
}
export async function recordUnlock(teamId,teamName,stage,expectedEpoch){
 await ensureSchema();
 const rows=await sql()`WITH valid_epoch AS (SELECT 1 FROM final_hunt_meta WHERE id=1 AND session_epoch=${expectedEpoch} FOR SHARE), team AS (INSERT INTO final_teams(team_id,team_name,last_activity_at) SELECT ${teamId},${teamName},NOW() FROM valid_epoch ON CONFLICT(team_id) DO UPDATE SET team_name=EXCLUDED.team_name,last_activity_at=NOW() RETURNING team_id), unlocked AS (INSERT INTO final_unlocks(team_id,stage) SELECT team_id,${stage} FROM team ON CONFLICT(team_id,stage) DO NOTHING RETURNING team_id) SELECT team_id FROM team`;
 return rows.length>0;
}
export async function getUnlockedStages(teamId){
 await ensureSchema();
 const rows=await sql()`SELECT stage AS "n" FROM final_unlocks WHERE team_id=${teamId} ORDER BY stage`;
 return rows.map(r=>Number(r.n));
}
// dedupeSeconds > 0: skip when the same team already logged the same troll type in that window (refreshes are not new events).
export async function recordTrollVisit(teamId,teamName,trollType,stage=null,dedupeSeconds=0){
 await ensureSchema();
 const q=sql();
 if(dedupeSeconds>0){
  await q`INSERT INTO final_troll_visits(team_id,team_name,troll_type,stage) SELECT ${teamId}::text,${teamName}::text,${trollType}::text,${stage}::int WHERE NOT EXISTS (SELECT 1 FROM final_troll_visits WHERE team_id=${teamId}::text AND troll_type=${trollType}::text AND visited_at > NOW() - (${dedupeSeconds}::int * INTERVAL '1 second'))`;
  return;
 }
 await q`INSERT INTO final_troll_visits(team_id,team_name,troll_type,stage) VALUES (${teamId},${teamName},${trollType},${stage})`;
}
// Verified foyer ARRIVAL. Called only when the foyer page has been served to a team that holds a valid foyer session
// (never at final-QR completion). Returns true when the session epoch is still current (a row is written unless one exists
// inside the dedupe window) and false when a reset has invalidated the session.
export async function recordFoyerVisit(teamId,teamName,dedupeSeconds=300,expectedEpoch){
 await ensureSchema();
 const rows=await sql()`WITH valid_epoch AS (SELECT 1 FROM final_hunt_meta WHERE id=1 AND session_epoch=${expectedEpoch} FOR SHARE), inserted AS (INSERT INTO final_foyer_visits(team_id,team_name) SELECT ${teamId}::text,${teamName}::text FROM valid_epoch WHERE NOT EXISTS (SELECT 1 FROM final_foyer_visits WHERE team_id=${teamId}::text AND visited_at > NOW() - (${dedupeSeconds}::int * INTERVAL '1 second')) RETURNING team_id) SELECT 1 AS valid FROM valid_epoch`;
 return rows.length>0; // false: the session epoch was changed by a reset, so nothing was written
}
export async function getProgressRows(){
 await ensureSchema();
 return await sql()`SELECT t.team_id AS "teamId",t.last_activity_at AS "lastActivityAt",COALESCE(ARRAY_AGG(u.stage ORDER BY u.stage) FILTER (WHERE u.stage IS NOT NULL),ARRAY[]::integer[]) AS "stages",MAX(u.unlocked_at) AS "lastUnlockAt" FROM final_teams t LEFT JOIN final_unlocks u ON u.team_id=t.team_id GROUP BY t.team_id,t.last_activity_at`;
}
export async function getTrollStats(){
 await ensureSchema();
 const q=sql();
 const summary=await q`SELECT team_id AS "teamId",COALESCE(MAX(team_name),team_id) AS "teamName",troll_type AS "trollType",COUNT(*)::int AS "visits" FROM final_troll_visits GROUP BY team_id,troll_type ORDER BY "teamName",troll_type`;
 const recent=await q`SELECT id,team_id AS "teamId",COALESCE(team_name,team_id) AS "teamName",troll_type AS "trollType",stage,visited_at AS "visitedAt" FROM final_troll_visits ORDER BY visited_at DESC LIMIT 100`;
 return {summary,recent};
}
export async function getFoyerStats(){
 await ensureSchema();
 const q=sql();
 const summary=await q`SELECT team_id AS "teamId",MAX(team_name) AS "teamName",COUNT(*)::int AS "visits",MAX(visited_at) AS "lastVisitedAt" FROM final_foyer_visits GROUP BY team_id ORDER BY "teamName"`;
 const recent=await q`SELECT id,team_id AS "teamId",team_name AS "teamName",visited_at AS "visitedAt" FROM final_foyer_visits ORDER BY visited_at DESC LIMIT 100`;
 return {summary,recent};
}
export async function resetFinalHuntData(){
 await ensureSchema();
 const q=sql();
 await q.transaction([
  // Lock and advance the epoch first. In-flight team writes either finish before this lock
  // (and are then deleted) or observe the new epoch and are rejected.
  q`UPDATE final_hunt_meta SET session_epoch=session_epoch+1 WHERE id=1`,
  q`DELETE FROM final_foyer_visits`,
  q`DELETE FROM final_troll_visits`,
  q`DELETE FROM final_teams`
 ]);
 return {reset:true};
}
