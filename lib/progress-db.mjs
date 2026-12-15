import { neon } from "@neondatabase/serverless";
let sqlClient;
let schemaReady;
function sql(){
 const url=process.env.POSTGRES_URL||process.env.DATABASE_URL_UNPOOLED||process.env.DATABASE_URL;
 if(!url)throw new Error("PostgreSQL connection string is missing");
 if(!sqlClient)sqlClient=neon(url);
 return sqlClient;
}
async function ensureSchema(){
 if(!schemaReady){
  schemaReady=(async()=>{
   const q=sql();
   await q`CREATE TABLE IF NOT EXISTS hunt_teams (team_id TEXT PRIMARY KEY,team_name TEXT NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),last_activity_at TIMESTAMPTZ)`;
   await q`CREATE TABLE IF NOT EXISTS hunt_unlocks (team_id TEXT NOT NULL REFERENCES hunt_teams(team_id) ON DELETE CASCADE,clue_id TEXT NOT NULL,clue_number INTEGER NOT NULL,unlocked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),PRIMARY KEY(team_id,clue_id))`;
   await q`CREATE INDEX IF NOT EXISTS hunt_unlocks_team_time_idx ON hunt_unlocks(team_id,unlocked_at)`;
   await q`CREATE TABLE IF NOT EXISTS hunt_troll_visits (id BIGSERIAL PRIMARY KEY,team_id TEXT NOT NULL,team_name TEXT,troll_type TEXT NOT NULL,page_path TEXT,clue_number INTEGER,visited_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`;
   await q`ALTER TABLE hunt_troll_visits ADD COLUMN IF NOT EXISTS team_name TEXT`;
   await q`CREATE INDEX IF NOT EXISTS hunt_troll_visits_team_time_idx ON hunt_troll_visits(team_id,visited_at DESC)`;
   await q`CREATE INDEX IF NOT EXISTS hunt_troll_visits_type_idx ON hunt_troll_visits(troll_type,visited_at DESC)`;
   await q`CREATE TABLE IF NOT EXISTS hunt_foyer_visits (id BIGSERIAL PRIMARY KEY,team_id TEXT NOT NULL,team_name TEXT NOT NULL,visited_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`;
   await q`CREATE INDEX IF NOT EXISTS hunt_foyer_visits_team_time_idx ON hunt_foyer_visits(team_id,visited_at DESC)`;
  })();
 }
 try{await schemaReady;}catch(error){schemaReady=null;throw error;}
}
export async function registerTeam(teamId,teamName){
 await ensureSchema();
 await sql()`INSERT INTO hunt_teams(team_id,team_name,last_activity_at) VALUES (${teamId},${teamName},NOW()) ON CONFLICT(team_id) DO UPDATE SET team_name=EXCLUDED.team_name,last_activity_at=NOW()`;
}
export async function recordUnlock(teamId,clueId,clueNumber){
 await ensureSchema();
 const q=sql();
 await q`INSERT INTO hunt_teams(team_id,team_name,last_activity_at) VALUES (${teamId},${teamId==="OC"?"Team OC":teamId},NOW()) ON CONFLICT(team_id) DO UPDATE SET last_activity_at=NOW()`;
 await q`INSERT INTO hunt_unlocks(team_id,clue_id,clue_number) VALUES (${teamId},${clueId},${clueNumber}) ON CONFLICT(team_id,clue_id) DO NOTHING`;
 await q`UPDATE hunt_teams SET last_activity_at=NOW() WHERE team_id=${teamId}`;
}
export async function getTeamProgress(){
 await ensureSchema();
 return await sql()`SELECT t.team_id AS "teamId",t.team_name AS "teamName",COUNT(u.clue_id)::int AS "unlockedCount",MAX(u.unlocked_at) AS "lastActivityAt",COALESCE(ARRAY_AGG(u.clue_number ORDER BY u.clue_number) FILTER (WHERE u.clue_number IS NOT NULL),ARRAY[]::integer[]) AS "unlockedClues",t.last_activity_at AS "sessionActivityAt" FROM hunt_teams t LEFT JOIN hunt_unlocks u ON u.team_id=t.team_id WHERE t.team_id <> 'ORGANISERS' GROUP BY t.team_id,t.team_name,t.last_activity_at ORDER BY t.team_name`;
}
export async function recordTrollVisit(teamId,teamName,trollType,pagePath=null,clueNumber=null){
 await ensureSchema();
 const q=sql();
 await q`INSERT INTO hunt_troll_visits(team_id,team_name,troll_type,page_path,clue_number) VALUES (${teamId},${teamName},${trollType},${pagePath},${clueNumber})`;
}
export async function getTrollStats(){
 await ensureSchema();
 const q=sql();
 const summary=await q`SELECT v.team_id AS "teamId",COALESCE(v.team_name,t.team_name,v.team_id) AS "teamName",v.troll_type AS "trollType",COUNT(*)::int AS "visits" FROM hunt_troll_visits v LEFT JOIN hunt_teams t ON t.team_id=v.team_id GROUP BY v.team_id,v.team_name,t.team_name,v.troll_type ORDER BY "teamName",v.troll_type`;
 const recent=await q`SELECT v.id,v.team_id AS "teamId",COALESCE(v.team_name,t.team_name,v.team_id) AS "teamName",v.troll_type AS "trollType",v.page_path AS "pagePath",v.clue_number AS "clueNumber",v.visited_at AS "visitedAt" FROM hunt_troll_visits v LEFT JOIN hunt_teams t ON t.team_id=v.team_id ORDER BY v.visited_at DESC LIMIT 100`;
 return {summary,recent};
}


export async function getTeamClueCompletion(teamId){
 await ensureSchema();
 const rows=await sql()`SELECT COUNT(DISTINCT clue_number)::int AS "completedCount" FROM hunt_unlocks WHERE team_id=${teamId} AND clue_number BETWEEN 1 AND 4`;
 return Number(rows[0]?.completedCount||0);
}
export async function recordFoyerVisit(teamId,teamName){
 await ensureSchema();
 await sql()`INSERT INTO hunt_foyer_visits(team_id,team_name) VALUES (${teamId},${teamName})`;
}
export async function getFoyerStats(){
 await ensureSchema();
 const q=sql();
 const summary=await q`SELECT team_id AS "teamId",team_name AS "teamName",COUNT(*)::int AS "visits",MAX(visited_at) AS "lastVisitedAt" FROM hunt_foyer_visits GROUP BY team_id,team_name ORDER BY team_name`;
 const recent=await q`SELECT id,team_id AS "teamId",team_name AS "teamName",visited_at AS "visitedAt" FROM hunt_foyer_visits ORDER BY visited_at DESC LIMIT 100`;
 return {summary,recent};
}

export async function resetTestData(){
 await ensureSchema();
 const q=sql();
 await q`DELETE FROM hunt_unlocks`;
 await q`DELETE FROM hunt_troll_visits`;
 await q`DELETE FROM hunt_foyer_visits`;
 await q`DELETE FROM hunt_teams WHERE team_id <> 'OC'`;
 await q`INSERT INTO hunt_teams(team_id,team_name,last_activity_at) VALUES ('OC','Team OC',NOW()) ON CONFLICT(team_id) DO UPDATE SET team_name='Team OC',last_activity_at=NOW()`;
 return {ok:true};
}

export async function hasTeamCompletedClue(teamId,clueNumber){
 await ensureSchema();
 const rows=await sql()`SELECT EXISTS(SELECT 1 FROM hunt_unlocks WHERE team_id=${teamId} AND clue_number=${clueNumber}) AS "completed"`;
 return rows[0]?.completed===true;
}
