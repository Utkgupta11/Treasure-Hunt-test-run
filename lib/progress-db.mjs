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
 return await sql()`SELECT t.team_id AS "teamId",t.team_name AS "teamName",COUNT(u.clue_id)::int AS "unlockedCount",MAX(u.unlocked_at) AS "lastActivityAt",COALESCE(ARRAY_AGG(u.clue_number ORDER BY u.clue_number) FILTER (WHERE u.clue_number IS NOT NULL),ARRAY[]::integer[]) AS "unlockedClues",t.last_activity_at AS "sessionActivityAt" FROM hunt_teams t LEFT JOIN hunt_unlocks u ON u.team_id=t.team_id GROUP BY t.team_id,t.team_name,t.last_activity_at ORDER BY t.team_name`;
}
