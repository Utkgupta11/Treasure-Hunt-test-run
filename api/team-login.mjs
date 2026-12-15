import { createHmac, timingSafeEqual } from "node:crypto";
import { registerTeam, recordTrollVisit } from "../lib/progress-db.mjs";
const MAX_AGE=5*60;
const attempts=new Map();
function limited(key){const now=Date.now(),recent=(attempts.get(key)||[]).filter(t=>now-t<60000);if(recent.length>=60){attempts.set(key,recent);return true;}recent.push(now);attempts.set(key,recent);return false;}
export default async function handler(req,res){
 res.setHeader("Cache-Control","no-store");res.setHeader("Content-Type","application/json; charset=utf-8");res.setHeader("X-Content-Type-Options","nosniff");
 if(req.method!=="POST"){res.setHeader("Allow","POST");return res.status(405).json({ok:false});}
 if(!process.env.TEAM_OC_CODE||!process.env.SESSION_SECRET)return res.status(503).json({ok:false,reason:"configuration_required"});
 const f=req.headers["x-forwarded-for"],ip=(Array.isArray(f)?f[0]:String(f||"unknown").split(",")[0]).trim();
 if(limited(ip||"unknown"))return res.status(429).json({ok:false});
 const supplied=String((req.body&&req.body.code)??"").slice(0,200).toUpperCase(),expected=String(process.env.TEAM_OC_CODE).toUpperCase(),a=Buffer.from(supplied),b=Buffer.from(expected);
 if(!a.length||a.length!==b.length||!timingSafeEqual(a,b)){try{await recordTrollVisit("UNKNOWN","Unverified team","wrong_team_access_code","/",null);}catch(error){console.error("Troll visit logging failed:",error?.message||"database error");}await new Promise(r=>setTimeout(r,650));return res.status(401).json({ok:false,troll:true});}
 try {
  await registerTeam("OC", "Team OC");
 } catch (error) {
  console.error("Progress database unavailable:", error?.message || "database error");
  return res.status(503).json({ok:false,reason:"progress_store_unavailable"});
 }
 const payload=Buffer.from(JSON.stringify({team:"OC",exp:Math.floor(Date.now()/1000)+MAX_AGE})).toString("base64url");
 const signature=createHmac("sha256",process.env.SESSION_SECRET).update(payload).digest("base64url");
 res.setHeader("Set-Cookie",["foyay_team_session="+payload+"."+signature+"; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age="+MAX_AGE,"foyay_organiser_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0"]);
 return res.status(200).json({ok:true,team:"OC",expiresIn:MAX_AGE,redirect:"/clue-01.html"});
}