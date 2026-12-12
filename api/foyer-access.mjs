import { createHmac, timingSafeEqual } from "node:crypto";
import { getTeamClueCompletion, recordFoyerVisit, recordTrollVisit } from "../lib/progress-db.mjs";
function readTeam(req){
 const raw=String(req.headers.cookie||"").split(";").map(v=>v.trim()).find(v=>v.startsWith("foyay_team_session="));
 if(!raw||!process.env.SESSION_SECRET)return null;
 const parts=raw.slice("foyay_team_session=".length).split(".");
 if(!parts[0]||!parts[1])return null;
 const expected=createHmac("sha256",process.env.SESSION_SECRET).update(parts[0]).digest("base64url");
 const a=Buffer.from(parts[1]),b=Buffer.from(expected);
 if(a.length!==b.length||!timingSafeEqual(a,b))return null;
 try{const d=JSON.parse(Buffer.from(parts[0],"base64url").toString("utf8"));return Number.isFinite(d.exp)&&d.exp>Math.floor(Date.now()/1000)&&typeof d.team==="string"?d:null;}catch{return null;}
}
export default async function handler(req,res){
 res.setHeader("Cache-Control","no-store, private");res.setHeader("Content-Type","application/json; charset=utf-8");res.setHeader("X-Content-Type-Options","nosniff");res.setHeader("Vary","Cookie");
 if(req.method!=="GET"){res.setHeader("Allow","GET");return res.status(405).json({ok:false});}
 const team=readTeam(req);if(!team)return res.status(401).json({ok:false,reason:"team_session_required"});
 if(team.team!=="OC")return res.status(403).json({ok:false,reason:"team_not_configured"});
 try{
  const completed=await getTeamClueCompletion(team.team);
  if(completed<4){
   try{await recordTrollVisit(team.team,"Team OC","premature_foyer_access","/report-to-foyer.html",null);}catch(error){console.error("Foyer troll logging failed:",error?.message||"database error");}
   return res.status(403).json({ok:false,reason:"four_clues_required",completed,total:4});
  }
  await recordFoyerVisit(team.team,"Team OC");
  return res.status(200).json({ok:true,team:"OC",completed:4,announcement:"REPORT TO THE FOYER",instruction:"Please proceed immediately"});
 }catch(error){console.error("Foyer access check failed:",error?.message||"database error");return res.status(503).json({ok:false,reason:"progress_store_unavailable"});}
}
