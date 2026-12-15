// Vercel-compatible password unlock endpoint.
// Clue content remains encrypted here and is only returned after successful decryption.
import { scryptSync, createDecipheriv, createHmac, timingSafeEqual } from "node:crypto";
import { recordUnlock, recordTrollVisit, hasTeamCompletedClue } from "../lib/progress-db.mjs";

const COOKIE = "foyay_team_session";
const ORG_COOKIE = "foyay_organiser_session";
function readCookie(req,name) {
 const raw=String(req.headers.cookie||"").split(";").map(v=>v.trim()).find(v=>v.startsWith(name+"="));
 if(!raw||!process.env.SESSION_SECRET)return null;
 const token=raw.slice(name.length+1),parts=token.split(".");
 if(!parts[0]||!parts[1])return null;
 const expected=createHmac("sha256",process.env.SESSION_SECRET).update(parts[0]).digest("base64url");
 const a=Buffer.from(parts[1]),b=Buffer.from(expected);
 if(a.length!==b.length||!timingSafeEqual(a,b))return null;
 try{const d=JSON.parse(Buffer.from(parts[0],"base64url").toString("utf8"));if(!Number.isFinite(d.exp)||d.exp<=Math.floor(Date.now()/1000))return null;return d;}catch{return null;}
}
function readTeamSession(req) {
 const team=readCookie(req,COOKIE);
 return team&&team.team==="OC"?team:null;
}
function readOrganiserSession(req) {
 const org=readCookie(req,ORG_COOKIE);
 return org&&org.role==="organiser"?org:null;
}
function decryptClue(id,password) {
 const entry=DATA[id];
 if(!entry)return null;
 try {
  const key=scryptSync(password,Buffer.from(entry.s,"base64"),32,{N:16384,r:8,p:1});
  const raw=Buffer.from(entry.c,"base64");
  const decipher=createDecipheriv("aes-256-gcm",key,Buffer.from(entry.i,"base64"));
  decipher.setAuthTag(raw.subarray(raw.length-16));
  return JSON.parse(Buffer.concat([decipher.update(raw.subarray(0,raw.length-16)),decipher.final()]).toString());
 } catch { return null; }
}


const DATA = {
 "ze4y38du5m6z": {
  "s": "b9DBkYycLhv6CXOUdCGKxA==",
  "i": "if98+0hbKkk99Rih",
  "c": "/bQLhbROtUcyJ6fHspRdDqqSVQjfEgFNGzh7cTWI6+UtE/Vg67WhL91AOQboSoMcrxjMk2APT3I11hwoDU9hBj3nSklWeda6svv7PPRV13B87SrGm/l0hY2CHF/5ApuihffEpWeV9xIg7GSfRFpR9kqQ/YI7oavl0t5Dlkc9N4T7MB3Os+ASO3F/zUlFzxDRTlopWSr3mdahwAvybOaG4VAtu/CyX6UpXIKgEsoBUwno+S4QVWYUu7AVbqaSv1a7"
 },
 "9zrngwehcnug": {
  "s": "kIBKDQqZjmb8Og3oAHU2OA==",
  "i": "oCinn0Yd0rSktJZC",
  "c": "k4km3wSx+yvays08uIvXvG0si6OW00Uf+CZ8Jehe2DB0FHXh4ks1w5IuFTAOpLILz99UJ98c/7b946w8jMu3EJbI1z0ZfcQNyUrYuFrggtM4LF1he+jM1LQrW/z9f7pJqSh7fZqarGDY3A5drRgU6s0/eflZXm7x2mxkRAZTgoUREQQkjBvSEWLsx4CjTEm5DVRbug5hbqpc2beVbYaAL9vrRnN0MpARvS2w18XSR1ZQ1EUhqWO2+78xXT6L4GtxctWuoOWwRZVQYwbUHtJyvEaZn5iXTL8="
 },
 "nwuypkewxvnd": {
  "s": "xtzM/iaDjsg+7CaF70i/ng==",
  "i": "uuXtPVt0pC9EmJdI",
  "c": "GQX+iV9RW6SrFD8SSUgqNNtOtWS+nTPYOoKOD/wbY0d4yLlEVbLtLFgzgUTxfkP0uDoWNuVQ1XlvH3HkZmKJGJKqVK/ui0DWioWOvyiNpZOmbFsSf2sLiIvLx+J/021oCnh1de14fotDZ3WDxChtjbwJG250sL16UpL/YmfQ/1v5c5YXjwAirR2uXhCVua+3hCjPw6TPsUpp1TnNqUBKFS53SE2OAp6BQJGfM87kkxJnBTTHeKy8NAkXRnmc3NJSgPYhcYJeiW/sOf7mj55byhRxnAgmvFkCiM3BTwFsY/BJ1+lq34Awl5NkX+uuOLOQFc3xKCpu/OgBiwF570zDt0+h48X8aAgWcIG5cye9a/qP4w=="
 },
 "vasx7y9u3772": {
  "s": "30vO7hC6nC5VDC0w5fFz6Q==",
  "i": "Awhi0trenceAyk+O",
  "c": "0HKDzyAtYuxj7MvxrJdlI42Joh3+j99ZAt5kg3MBNH51Q+ECPimaG633Tw0LurVMAlgCimlgUxSVYDHMxeqf9qJcwiKr+nXmm3w2lAvRhdTrPTSwuVNau5uiX+xyLcD5e6QF2S2Xj+9+MndTiQhYSsxulrz8QJz691Xi/2T9oK9IQiDYErTrr87e1c5arUZzTT1NqtIt6sO1LVoO74D8bdyklMqIOEBW7QxX3BnBg95ZQj7aZds3q+Kdi/4AVVEsgOOZra8plIRoZlA4tAcj/mNfc/IP/tUIYlq3dxaTA9ilmDXqPQ=="
 }
};

const DUMMY = { s: "AAAAAAAAAAAAAAAAAAAAAA==", i: "AAAAAAAAAAAAAAAA", c: "A".repeat(43) + "=" };
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Best-effort per-instance throttle. For globally shared rate limiting, configure
// Vercel Firewall rate limiting for POST /api/unlock as an additional layer.
const attempts = new Map();
function isRateLimited(key) {
  const now = Date.now();
  const recent = (attempts.get(key) || []).filter((time) => now - time < 60_000);
  if (recent.length >= 60) {
    attempts.set(key, recent);
    return true;
  }
  recent.push(now);
  attempts.set(key, recent);
  return false;
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("X-Content-Type-Options", "nosniff");

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ ok: false });
  }

  const body = req.body && typeof req.body === "object" ? req.body : {};
  if (body.action === "organiser-list") {
    if (!readOrganiserSession(req)) return res.status(403).json({ok:false,reason:"organiser_session_required"});
    const passwords = {"ze4y38du5m6z":process.env.CLUE_1_PASSWORD,"9zrngwehcnug":process.env.CLUE_2_PASSWORD,"nwuypkewxvnd":process.env.CLUE_3_PASSWORD,"vasx7y9u3772":process.env.CLUE_4_PASSWORD};
    if(Object.values(passwords).some(v=>typeof v!=="string"||!v.length))return res.status(503).json({ok:false,reason:"clue_password_configuration_required"});
    const clues = Object.entries(passwords).map(([id,password],index)=>({id,number:index+1,password,...(decryptClue(id,password.toLowerCase())||{})}));
    if (clues.some(c=>!c.title && !c.text)) return res.status(500).json({ok:false,reason:"clue_decryption_failed"});
    return res.status(200).json({ok:true,clues});
  }
  if (!readTeamSession(req)) return res.status(403).json({ ok: false, reason: "team_session_required" });

  // Clue 1 is the starting clue: the team access code is its only gate.
  // The riddle displayed with Clue 1 supplies the password for Clue 2.
  if (body.action === "initial-clue") {
    if (String(body.id || "") !== "ze4y38du5m6z") return res.status(400).json({ok:false});
    const firstClue = decryptClue("ze4y38du5m6z", String(process.env.CLUE_1_PASSWORD||"").toLowerCase());
    if (!firstClue) return res.status(500).json({ok:false,reason:"clue_decryption_failed"});
    try { await recordUnlock("OC", "ze4y38du5m6z", 1); }
    catch (error) {
      console.error("Progress persistence failed:", error?.message || "database error");
      return res.status(503).json({ok:false,reason:"progress_store_unavailable"});
    }
    return res.status(200).json({ok:true,...firstClue});
  }

  const forwarded = req.headers["x-forwarded-for"];
  const ip = (Array.isArray(forwarded) ? forwarded[0] : String(forwarded || "unknown").split(",")[0]).trim();
  if (isRateLimited(ip || "unknown")) {
    return res.status(429).json({ ok: false });
  }

  const id = String(body.id || "").slice(0, 40);
  const clueNumber = Object.keys(DATA).indexOf(id) + 1;
  if (clueNumber < 2 || clueNumber > 4) return res.status(400).json({ok:false});
  // Enforce every earlier clue individually. A count alone is unsafe: an old or
  // out-of-order unlock for a later clue must never satisfy a missing earlier stage.
  let missingClue = 0;
  for (let requiredClue = 1; requiredClue < clueNumber; requiredClue++) {
    if (!(await hasTeamCompletedClue("OC", requiredClue))) {
      missingClue = requiredClue;
      break;
    }
  }
  if (missingClue) {
    try { await recordTrollVisit("OC","Team OC","out_of_order_clue_access","/clue-0"+clueNumber+".html",clueNumber); } catch {}
    return res.status(403).json({ok:false,reason:"previous_clue_required",requiredClue:missingClue,requestedClue:clueNumber});
  }
  const pw = String(body.password ?? "").toLowerCase().slice(0, 200);
  const known = Object.prototype.hasOwnProperty.call(DATA, id);
  const entry = known ? DATA[id] : DUMMY;
  let out = null;

  try {
    const key = scryptSync(pw, Buffer.from(entry.s, "base64"), 32, { N: 16384, r: 8, p: 1 });
    const raw = Buffer.from(entry.c, "base64");
    const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(entry.i, "base64"));
    decipher.setAuthTag(raw.subarray(raw.length - 16));
    out = JSON.parse(Buffer.concat([
      decipher.update(raw.subarray(0, raw.length - 16)),
      decipher.final()
    ]).toString());
  } catch {
    out = null;
  }

  if (!known || !out) {
    try {
      const pagePath = clueNumber > 0 ? "/clue-0" + clueNumber + ".html" : null;
      await recordTrollVisit("OC", "Team OC", "wrong_clue_password", pagePath, clueNumber > 0 ? clueNumber : null);
    } catch (error) { console.error("Troll visit logging failed:", error?.message || "database error"); }
    await sleep(700);
    return res.status(401).json({ ok: false });
  }

  try {
    await recordUnlock("OC", id, clueNumber);
  } catch (error) {
    console.error("Progress persistence failed:", error?.message || "database error");
    return res.status(503).json({ ok: false, reason: "progress_store_unavailable" });
  }

  return res.status(200).json({ ok: true, ...out });
}
