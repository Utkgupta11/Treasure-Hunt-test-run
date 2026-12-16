import fs from "node:fs";
const dataFile=process.env.FINAL_DATA_FILE;
const rawData = dataFile ? fs.readFileSync(dataFile,"utf8") : process.env.FINAL_HUNT_DATA;
if(!rawData){console.error("Provide private hunt data through FINAL_DATA_FILE or FINAL_HUNT_DATA (never commit the file).");process.exit(2);}
const DATA=JSON.parse(rawData.trim().startsWith("{") ? rawData : Buffer.from(rawData.trim(),"base64").toString("utf8"));
process.env.FINAL_HUNT_DATA=JSON.stringify(DATA);process.env.SESSION_SECRET="test-secret";process.env.ORGANISER_ACCESS_CODE="Org Pass 9";
const {db}=await import("./mock-progress-db.mjs");const {hunt}=await import("../lib/hunt.mjs");
const mods={};for(const n of ["team-login","team-session","terminal","foyer-status","organiser-login","progress","unlock","organiser-qr","reset-test-data","reset-final-hunt"])mods[n]=(await import(`../api/${n}.mjs`)).default;
let pass=0,fail=0;const ok=(c,m)=>{c?pass++:(fail++,console.log("FAIL:",m));};
let ipn=0;
async function call(name,{method="POST",body,cookies={},ip="9.9.9.9"}={}){
 const headers={"x-forwarded-for":ip};const c=Object.entries(cookies).map(([k,v])=>k+"="+v).join("; ");if(c)headers.cookie=c;
 const out={status:0,json:null,set:[]};const res={setHeader(k,v){if(k.toLowerCase()==="set-cookie")out.set=[].concat(v);},status(s){out.status=s;return this;},json(b){out.json=b;return this;}};
 await mods[name]({method,headers,body},res);return out;}
const grab=(r,n)=>{const s=r.set.find(x=>x.startsWith(n+"="));return s?s.slice(n.length+1).split(";")[0]:null;};
const trolls=(t,team)=>db.trolls.filter(x=>x.type===t&&(!team||x.t===team)).length;
const H=hunt();
ok(H.teams.length===13,"13 teams loaded");ok(H.tokens.size===52,"52 QR tokens");
ok(H.teams.every(t=>t.stages.every(s=>s.mysteryWord===undefined||s.mysteryWord===s.mysteryWord.trim())),"mystery words trimmed");
const raw=DATA.teams.flatMap(t=>t.stages.map(s=>s.mysteryWord).filter(Boolean));ok(raw.some(w=>w!==w.trim())===false,"source words already trimmed in private file (trim happens on load too)");

const sessions={},foyerSessions={};
// ---------- every team: login (case-insensitive) and a clean full run
for(const [i,t] of DATA.teams.entries()){
 const ip="10.0.0."+(i+1);
 let r=await call("team-login",{body:{code:t.accessCode.toUpperCase()},ip});ok(r.status===200&&r.json.teamName===t.name,t.name+" login (upper-case)");
 const ck={foyay_team_session:grab(r,"foyay_team_session")};sessions[t.id]=ck;
 r=await call("team-session",{method:"GET",cookies:ck});ok(r.status===200&&r.json.team===t.id,t.name+" session");
 r=await call("terminal",{body:{action:"start"},cookies:ck,ip});ok(r.status===200&&r.json.text===t.stages[0].clue&&r.json.riddle===t.stages[0].riddle&&r.json.mysteryWord===t.stages[0].mysteryWord.trim(),t.name+" stage 1 content");
 for(let n=2;n<=4;n++){
  const s=t.stages[n-1];
  r=await call("terminal",{body:{action:"probe",token:s.token},cookies:ck,ip});ok(r.status===200&&r.json.stage===n,t.name+" probe QR"+n);
  r=await call("terminal",{body:{action:"unlock",token:s.token,password:s.unlockPassword.toUpperCase()},cookies:ck,ip});
  ok(r.status===200&&r.json.text===s.clue&&r.json.riddle===s.riddle&&r.json.mysteryWord===s.mysteryWord.trim(),t.name+" unlock QR"+n+" (case-insensitive)");
  r=await call("terminal",{body:{action:"probe",token:s.token},cookies:ck,ip});
  ok(r.status===200&&r.json.text===s.clue&&r.json.riddle===s.riddle&&r.json.mysteryWord===s.mysteryWord.trim(),t.name+" revisit unlocked QR"+n+" restores clue without password");
  const later=t.stages.slice(n).flatMap(x=>[x.clue,x.riddle,x.mysteryWord,x.unlockPassword,x.token,x.location]).filter(Boolean);
  const body=JSON.stringify(r.json);ok(!later.some(v=>v.length>3&&body.includes(v)),t.name+" QR"+n+" response leaks nothing from later stages");
 }
 const s5=t.stages[4];
 r=await call("foyer-status",{method:"GET",cookies:ck,ip});ok(r.status===403&&r.json.reason==="final_qr_required","four clues alone do NOT open foyer ("+t.name+")");
 r=await call("terminal",{body:{action:"unlock",token:s5.token,password:s5.unlockPassword},cookies:ck,ip});ok(r.status===200&&r.json.redirect==="/report-to-foyer.html","final QR opens foyer ("+t.name+")");
 const fc=grab(r,"foyay_foyer_session");foyerSessions[t.id]={foyay_foyer_session:fc};
 r=await call("terminal",{body:{action:"probe",token:s5.token},cookies:ck,ip});
 ok(r.status===200&&r.json.redirect==="/report-to-foyer.html"&&!!grab(r,"foyay_foyer_session"),"revisiting completed final QR restores foyer route and session ("+t.name+")");
 ok(db.foyer.length===i,"final QR alone does not record foyer arrival ("+t.name+")");
 r=await call("foyer-status",{method:"GET",cookies:ck,ip});ok(r.status===200&&r.json.announcement==="REPORT TO THE FOYER","opening foyer page records actual arrival ("+t.name+")");
 const recovered=grab(r,"foyay_foyer_session");ok(!!recovered,"foyer page issues foyer session after final QR ("+t.name+")");
 const again=await call("team-login",{body:{code:t.accessCode},ip});
 const freshTeam={foyay_team_session:grab(again,"foyay_team_session")};
 r=await call("foyer-status",{method:"GET",cookies:freshTeam,ip});
 ok(r.status===200&&!!grab(r,"foyay_foyer_session"),"completed team recovers foyer after re-authentication ("+t.name+")");
}
ok(db.foyer.length===13,"13 foyer visits recorded only after foyer page opens");
// ---------- negative cases on a fresh pair of teams
const A=DATA.teams[0],B=DATA.teams[1];
db.unlocks.length=0;db.trolls.length=0;
const ckA=sessions[A.id],ckB=sessions[B.id];
let r=await call("terminal",{body:{action:"probe",token:A.stages[1].token},cookies:ckA,ip:"2.2.2.2"});ok(r.status===403&&r.json.reason==="previous_stage_required","QR2 before starting is refused");ok(trolls("out_of_order_terminal",A.id)===1,"out-of-order logged");
await call("terminal",{body:{action:"start"},cookies:ckA,ip:"2.2.2.2"});
r=await call("terminal",{body:{action:"probe",token:A.stages[2].token},cookies:ckA,ip:"2.2.2.2"});ok(r.status===403,"skipping QR2 -> QR3 refused");
r=await call("terminal",{body:{action:"unlock",token:A.stages[2].token,password:A.stages[2].unlockPassword},cookies:ckA,ip:"2.2.2.2"});ok(r.status===403,"correct password for QR3 refused when QR2 not unlocked");
// wrong team QR
r=await call("terminal",{body:{action:"probe",token:A.stages[1].token},cookies:ckB,ip:"3.3.3.3"});ok(r.status===403&&r.json.reason==="wrong_team_qr","wrong-team QR refused");ok(!JSON.stringify(r.json).includes(A.stages[1].clue),"wrong-team response reveals nothing");ok(trolls("wrong_team_qr",B.id)===1,"wrong-team QR logged against the scanning team");
await call("terminal",{body:{action:"probe",token:A.stages[1].token},cookies:ckB,ip:"3.3.3.3"});ok(trolls("wrong_team_qr",B.id)===1,"refresh not double counted");
r=await call("terminal",{body:{action:"unlock",token:A.stages[1].token,password:A.stages[1].unlockPassword},cookies:ckB,ip:"3.3.3.3"});ok(r.status===403,"other team cannot unlock with the right password");
r=await call("terminal",{body:{action:"probe",token:"x".repeat(22)},cookies:ckA,ip:"2.2.2.2"});ok(r.status===404,"unknown token 404");
r=await call("terminal",{body:{action:"probe",token:A.stages[1].token},ip:"2.2.2.2"});ok(r.status===403&&r.json.reason==="team_session_required","no session refused");
// wrong password + trailing space + counts
r=await call("terminal",{body:{action:"unlock",token:A.stages[1].token,password:A.stages[1].unlockPassword+" "},cookies:ckA,ip:"2.2.2.2"});ok(r.status===401,"trailing space is not trimmed");
r=await call("terminal",{body:{action:"unlock",token:A.stages[1].token,password:"nope"},cookies:ckA,ip:"2.2.2.2"});ok(r.status===401&&trolls("wrong_clue_password",A.id)===2,"each wrong attempt counted");
// login failures
r=await call("team-login",{body:{code:A.accessCode+" "},ip:"4.4.4.4"});ok(r.status===401,"access code is space-sensitive");ok(trolls("wrong_team_code","UNIDENTIFIED")===1,"wrong team code logged as unidentified");
r=await call("team-login",{body:{code:""},ip:"4.4.4.4"});ok(r.status===401,"empty code refused");
// cookie scope
const foyerTok=(await import("../lib/session.mjs")).issueToken({team:A.id,scope:"foyer"},600);
r=await call("terminal",{body:{action:"start"},cookies:{foyay_team_session:foyerTok}});ok(r.status===403,"foyer cookie renamed as team cookie rejected (terminal)");
r=await call("team-session",{method:"GET",cookies:{foyay_team_session:foyerTok}});ok(r.status===401,"...and in team-session");
// rate limit: 10 per ip+token
let lim=0;for(let i=0;i<14;i++){const x=await call("terminal",{body:{action:"unlock",token:A.stages[1].token,password:"zz"+i},cookies:ckA,ip:"5.5.5.5"});if(x.status===429)lim++;}
ok(lim>0,"per-IP/terminal rate limit engages");
// ---------- organiser
r=await call("organiser-login",{body:{password:"bad"},ip:"6.6.6.6"});ok(r.status===401&&trolls("incorrect_organiser_password","ORGANISERS")===1,"organiser wrong password logged");
r=await call("organiser-login",{body:{password:"ORG PASS 9"},ip:"6.6.6.7"});ok(r.status===200,"organiser case-insensitive");
const O={foyay_organiser_session:grab(r,"foyay_organiser_session")};
r=await call("progress",{method:"GET",cookies:O});ok(r.status===200&&r.json.teams.length===13,"progress lists all 13 teams");
r=await call("progress",{method:"GET",cookies:ckA});ok(r.status===403,"team cannot read progress");
r=await call("unlock",{body:{action:"organiser-list"},cookies:O});ok(r.status===200&&r.json.teams.length===13&&r.json.teams[0].clues.length===5,"organiser reference (13 teams x 5 entries)");
r=await call("unlock",{body:{action:"organiser-list"},cookies:ckA});ok(r.status===403,"team cannot read reference");
r=await call("organiser-qr",{method:"GET",cookies:O});ok(r.status===200&&r.json.qrs.length===52,"52 QR placements for organisers");
r=await call("organiser-qr",{method:"GET",cookies:ckA});ok(r.status===403,"team cannot list QR tokens");
r=await call("reset-test-data",{cookies:O});ok(r.status===409,"legacy test reset disabled in final");
r=await call("reset-final-hunt",{cookies:O,body:{confirmation:"wrong"}});ok(r.status===400,"final reset requires explicit confirmation");
r=await call("reset-final-hunt",{cookies:O,body:{confirmation:"RESET FINAL HUNT"}});ok(r.status===200&&db.epoch===2&&db.unlocks.length===0,"confirmed final reset clears progress and increments session epoch");
r=await call("team-session",{method:"GET",cookies:ckA});ok(r.status===401,"final reset invalidates existing team sessions");
r=await call("foyer-status",{method:"GET",cookies:foyerSessions[A.id]});ok(r.status===401,"final reset invalidates existing foyer sessions");
// ---------- config validation (fresh module copies)
async function bad(mut,label){const d=JSON.parse(JSON.stringify(DATA));mut(d);process.env.FINAL_HUNT_DATA=JSON.stringify(d);const m=await import("../lib/hunt.mjs?x="+Math.random());let threw=false;try{m.hunt();}catch{threw=true;}ok(threw,"validation rejects: "+label);}
await bad(d=>{d.teams[0].stages[2].token=d.teams[1].stages[2].token;},"duplicate token");
await bad(d=>{d.teams[3].stages[1].mysteryWord="";},"missing mystery word");
await bad(d=>{d.teams[2].accessCode=d.teams[5].accessCode.toUpperCase();},"duplicate access code");
await bad(d=>{d.teams[0].stages[4].unlockPassword="";},"missing final passcode");
console.log(`\n${pass} passed, ${fail} failed`);process.exit(fail?1:0);
