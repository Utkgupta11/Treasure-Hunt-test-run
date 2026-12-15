import { createHmac, timingSafeEqual } from "node:crypto";
import { getTeamClueCompletion, recordFoyerVisit, recordTrollVisit } from "../lib/progress-db.mjs";
const FOYER_MAX_AGE=20*60;
const attempts=new Map();
function isRateLimited(key){
 const now=Date.now();
 const recent=(attempts.get(key)||[]).filter(time=>now-time<60_000);
 if(recent.length>=60){attempts.set(key,recent);return true;}
 recent.push(now);attempts.set(key,recent);return false;
}
function readSignedCookie(req,name){
 const raw=String(req.headers.cookie||"").split(";").map(v=>v.trim()).find(v=>v.startsWith(name+"="));
 if(!raw||!process.env.SESSION_SECRET)return null;
 const parts=raw.slice(name.length+1).split(".");
 if(!parts[0]||!parts[1])return null;
 const expected=createHmac("sha256",process.env.SESSION_SECRET).update(parts[0]).digest("base64url");
 const a=Buffer.from(parts[1]),b=Buffer.from(expected);
 if(a.length!==b.length||!timingSafeEqual(a,b))return null;
 try{const d=JSON.parse(Buffer.from(parts[0],"base64url").toString("utf8"));return Number.isFinite(d.exp)&&d.exp>Math.floor(Date.now()/1000)?d:null;}catch{return null;}
}
function issueFoyerCookie(team){
 const payload=Buffer.from(JSON.stringify({team,scope:"foyer",exp:Math.floor(Date.now()/1000)+FOYER_MAX_AGE})).toString("base64url");
 const signature=createHmac("sha256",process.env.SESSION_SECRET).update(payload).digest("base64url");
 return "foyay_foyer_session="+payload+"."+signature+"; Path=/api/foyer-access; HttpOnly; Secure; SameSite=Lax; Max-Age="+FOYER_MAX_AGE;
}
function response(res){return res.status(200).json({ok:true,team:"OC",completed:4,foyerExpiresIn:FOYER_MAX_AGE,announcement:"REPORT TO THE FOYER",instruction:"Please proceed immediately"});}
export default async function handler(req,res){
 res.setHeader("Cache-Control","no-store, private");res.setHeader("Content-Type","application/json; charset=utf-8");res.setHeader("X-Content-Type-Options","nosniff");res.setHeader("Vary","Cookie");
 if(!["GET","POST"].includes(req.method)){res.setHeader("Allow","GET, POST");return res.status(405).json({ok:false});}
 const team=readSignedCookie(req,"foyay_team_session"),foyer=readSignedCookie(req,"foyay_foyer_session");
 const identity=team&&team.team==="OC"?team:foyer&&foyer.team==="OC"&&foyer.scope==="foyer"?foyer:null;
 if(!identity)return res.status(401).json({ok:false,reason:"team_session_required"});
 const forwarded=req.headers["x-forwarded-for"];
 const ip=(Array.isArray(forwarded)?forwarded[0]:String(forwarded||"unknown").split(",")[0]).trim();
 if(req.method==="POST"&&isRateLimited(ip||"unknown"))return res.status(429).json({ok:false,reason:"too_many_attempts"});
 try{
  const completed=await getTeamClueCompletion("OC");
  if(completed<4){
   if(req.method==="POST")try{await recordTrollVisit("OC","Team OC","premature_foyer_access","/report-to-foyer.html",null);}catch{}
   return res.status(403).json({ok:false,reason:"four_clues_required",completed,total:4});
  }
  if(foyer&&foyer.team==="OC"&&foyer.scope==="foyer")return response(res);
  if(req.method==="GET")return res.status(200).json({ok:true,needsPasscode:true,completed:4});
  const supplied=String((req.body&&req.body.password)??"").slice(0,200).toLowerCase();
  if(typeof process.env.FOYER_ACCESS_CODE!=="string"||!process.env.FOYER_ACCESS_CODE.length)return res.status(503).json({ok:false,reason:"foyer_access_code_not_configured"});
  const expected=String(process.env.FOYER_ACCESS_CODE).toLowerCase();
  const a=Buffer.from(supplied),b=Buffer.from(expected);
  if(!a.length||a.length!==b.length||!timingSafeEqual(a,b)){
   try{await recordTrollVisit("OC","Team OC","wrong_foyer_passcode","/report-to-foyer.html",5);}catch{}
   await new Promise(r=>setTimeout(r,650));
   return res.status(401).json({ok:false,troll:true});
  }
  await recordFoyerVisit("OC","Team OC");
  res.setHeader("Set-Cookie",issueFoyerCookie("OC"));
  return response(res);
 }catch(error){console.error("Foyer access check failed:",error?.message||"database error");return res.status(503).json({ok:false,reason:"progress_store_unavailable"});}
}