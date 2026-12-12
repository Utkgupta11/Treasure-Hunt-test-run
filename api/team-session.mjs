import { createHmac, timingSafeEqual } from "node:crypto";
function readSession(req){
 const raw=String(req.headers.cookie||"").split(";").map(v=>v.trim()).find(v=>v.startsWith("foyay_team_session="));
 if(!raw||!process.env.SESSION_SECRET)return null;
 const parts=raw.slice("foyay_team_session=".length).split(".");
 if(!parts[0]||!parts[1])return null;
 const expected=createHmac("sha256",process.env.SESSION_SECRET).update(parts[0]).digest("base64url"),a=Buffer.from(parts[1]),b=Buffer.from(expected);
 if(a.length!==b.length||!timingSafeEqual(a,b))return null;
 try{const d=JSON.parse(Buffer.from(parts[0],"base64url").toString("utf8"));return d.team==="OC"&&Number.isFinite(d.exp)&&d.exp>Math.floor(Date.now()/1000)?d:null;}catch{return null;}
}
export default function handler(req,res){
 res.setHeader("Cache-Control","no-store");res.setHeader("Content-Type","application/json; charset=utf-8");
 if(req.method!=="GET"){res.setHeader("Allow","GET");return res.status(405).json({ok:false});}
 const s=readSession(req);if(!s)return res.status(401).json({ok:false});
 return res.status(200).json({ok:true,team:s.team,expiresAt:s.exp});
}