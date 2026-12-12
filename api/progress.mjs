import { createHmac, timingSafeEqual } from "node:crypto";
import { getTeamProgress, getTrollStats, getFoyerStats } from "../lib/progress-db.mjs";
function readOrganiser(req){
 const raw=String(req.headers.cookie||"").split(";").map(v=>v.trim()).find(v=>v.startsWith("foyay_organiser_session="));
 if(!raw||!process.env.SESSION_SECRET)return false;
 const parts=raw.slice("foyay_organiser_session=".length).split(".");
 if(!parts[0]||!parts[1])return false;
 const expected=createHmac("sha256",process.env.SESSION_SECRET).update(parts[0]).digest("base64url");
 const a=Buffer.from(parts[1]),b=Buffer.from(expected);
 if(a.length!==b.length||!timingSafeEqual(a,b))return false;
 try{const d=JSON.parse(Buffer.from(parts[0],"base64url").toString("utf8"));return d.role==="organiser"&&Number.isFinite(d.exp)&&d.exp>Math.floor(Date.now()/1000);}catch{return false;}
}
export default async function handler(req,res){
 res.setHeader("Cache-Control","no-store");res.setHeader("Content-Type","application/json; charset=utf-8");res.setHeader("X-Content-Type-Options","nosniff");
 if(req.method!=="GET"){res.setHeader("Allow","GET");return res.status(405).json({ok:false});}
 if(!readOrganiser(req))return res.status(403).json({ok:false,reason:"organiser_session_required"});
 try{const [teams,trolls,foyer]=await Promise.all([getTeamProgress(),getTrollStats(),getFoyerStats()]);return res.status(200).json({ok:true,teams,trolls,foyer});}
 catch(error){console.error("Progress query failed:",error?.message||"database error");return res.status(503).json({ok:false,reason:"progress_store_unavailable"});}
}
