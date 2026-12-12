import { createHmac, timingSafeEqual } from "node:crypto";
function readCookie(req,name){
 const raw=String(req.headers.cookie||"").split(";").map(v=>v.trim()).find(v=>v.startsWith(name+"="));
 if(!raw||!process.env.SESSION_SECRET)return null;
 const parts=raw.slice(name.length+1).split(".");
 if(!parts[0]||!parts[1])return null;
 const expected=createHmac("sha256",process.env.SESSION_SECRET).update(parts[0]).digest("base64url"),a=Buffer.from(parts[1]),b=Buffer.from(expected);
 if(a.length!==b.length||!timingSafeEqual(a,b))return null;
 try{const d=JSON.parse(Buffer.from(parts[0],"base64url").toString("utf8"));return Number.isFinite(d.exp)&&d.exp>Math.floor(Date.now()/1000)?d:null;}catch{return null;}
}
export default function handler(req,res){
 res.setHeader("Cache-Control","no-store");res.setHeader("Content-Type","application/json; charset=utf-8");
 if(req.method!=="GET"){res.setHeader("Allow","GET");return res.status(405).json({ok:false});}
 const org=readCookie(req,"foyay_organiser_session");
 if(org&&org.role==="organiser")return res.status(200).json({ok:true,role:"organiser",expiresAt:org.exp});
 const team=readCookie(req,"foyay_team_session");
 if(team&&team.team==="OC")return res.status(200).json({ok:true,role:"team",team:team.team,expiresAt:team.exp});
 return res.status(401).json({ok:false});
}
