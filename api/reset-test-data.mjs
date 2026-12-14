import { createHmac, timingSafeEqual } from "node:crypto";
import { resetTestData } from "../lib/progress-db.mjs";
function authorised(req){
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
 if(req.method!=="POST"){res.setHeader("Allow","POST");return res.status(405).json({ok:false});}
 if(!authorised(req))return res.status(403).json({ok:false,reason:"organiser_session_required"});
 try{await resetTestData();return res.status(200).json({ok:true});}
 catch(error){console.error("Test data reset failed:",error?.message||"database error");return res.status(503).json({ok:false,reason:"progress_store_unavailable"});}
}