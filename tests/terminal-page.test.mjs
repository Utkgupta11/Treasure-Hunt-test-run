import fs from "node:fs";import vm from "node:vm";
const html=fs.readFileSync(new URL("../site/terminal.html", import.meta.url),"utf8");const script=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].pop()[1];
async function scenario(name,{path,routes,submit}){
 const els={};const initHidden=Object.fromEntries([...html.matchAll(/<[^>]*\sid="([^"]+)"[^>]*>/g)].map(m=>[m[1],/\shidden[\s>]/.test(m[0])]));const mk=id=>els[id]??={id,hidden:initHidden[id]||false,textContent:"",value:"pw",disabled:false,classList:{add(){},remove(){}},style:{},listeners:{},addEventListener(e,f){this.listeners[e]=f},focus(){},click(){}};
 const calls=[];let replaced=null;
 const ctx={document:{getElementById:mk,body:{style:{}}},window:{addEventListener(){}},location:{pathname:path,replace:u=>{replaced=u},reload:()=>{replaced="RELOAD"}},
  fetch:async(url,opt)=>{calls.push(url.replace("/api/","")+":"+(opt.body?JSON.parse(opt.body).action:""));const r=routes(url,opt.body?JSON.parse(opt.body):null);return {status:r[0],json:async()=>r[1]};},
  setTimeout:(f,ms)=>0,setInterval:()=>0,clearInterval(){},Date,encodeURIComponent,String,JSON,Math,console};
 ctx.window.AudioContext=undefined;vm.createContext(ctx);vm.runInContext(script,ctx);
 for(const id of Object.keys(initHidden))mk(id);
 await new Promise(r=>setImmediate(r));await new Promise(r=>setImmediate(r));
 if(submit){const ev={preventDefault(){}};await els.form.listeners.submit(ev);await new Promise(r=>setImmediate(r));}
 return {els,calls,replaced};
}
const tok="A".repeat(22);let ok=0,bad=0;const t=(c,m)=>{c?ok++:(bad++,console.log("FAIL",m))};
let r=await scenario("start",{path:"/terminal.html",routes:(u,b)=>u.endsWith("team-session")?[200,{teamName:"Team X"}]:[200,{stage:1,title:"CLUE 01",text:"hello",riddle:"r?",rtitle:"Riddle",mysteryWord:"WORD"}]});
t(r.els.title.textContent==="CLUE 01"&&r.els.word.textContent==="WORD"&&r.els.mw.hidden===false&&r.els.out.hidden===false&&r.els.gate.hidden===true,"start renders clue 1 with mystery word");
r=await scenario("probe",{path:"/q/"+tok,routes:(u,b)=>u.endsWith("team-session")?[200,{teamName:"Team X"}]:[200,{stage:3,title:"CLUE 03"}]});
t(r.els.gate.hidden===false&&r.els.title.textContent==="CLUE 03"&&r.els.out.hidden===true,"probe shows password gate only");
r=await scenario("final",{path:"/q/"+tok,routes:(u,b)=>u.endsWith("team-session")?[200,{teamName:"T"}]:[200,{stage:5,title:"FINAL QR",final:true}]});
t(r.els.pwLabel.textContent==="Final passcode","final terminal labelled");
r=await scenario("wrongteam",{path:"/q/"+tok,routes:(u)=>u.endsWith("team-session")?[200,{teamName:"T"}]:[403,{reason:"wrong_team_qr"}]});
t(r.els.troll.hidden===false&&r.els.warn.textContent==="WRONG TERMINAL"&&r.els.out.hidden===true,"wrong-team QR shows troll and no clue");
r=await scenario("order",{path:"/q/"+tok,routes:(u)=>u.endsWith("team-session")?[200,{teamName:"T"}]:[403,{reason:"previous_stage_required"}]});
t(r.els.warn.textContent==="TERMINAL LOCKED","out-of-order shows locked troll");
r=await scenario("nosession",{path:"/q/"+tok,routes:(u)=>[401,{}]});
t(r.replaced==="/?next="+encodeURIComponent("/q/"+tok),"no session -> login with next");
r=await scenario("offline",{path:"/q/"+tok,routes:(u)=>{throw new Error("x")}});
t(r.els.retry.hidden===false&&r.replaced===null,"network error shows retry, never logs out");
r=await scenario("wrongpw",{path:"/q/"+tok,submit:true,routes:(u,b)=>u.endsWith("team-session")?[200,{teamName:"T"}]:(b.action==="probe"?[200,{stage:2,title:"CLUE 02"}]:[401,{ok:false}])});
t(r.els.troll.hidden===false&&r.els.warn.textContent==="ACCESS DENIED","wrong password -> troll");
r=await scenario("rightpw",{path:"/q/"+tok,submit:true,routes:(u,b)=>u.endsWith("team-session")?[200,{teamName:"T"}]:(b.action==="probe"?[200,{stage:2,title:"CLUE 02"}]:[200,{stage:2,title:"CLUE 02",text:"go on",riddle:"q",mysteryWord:"W2"}])});
t(r.els.out.hidden===false&&r.els.word.textContent==="W2"&&r.els.gate.hidden===true,"right password renders clue + word");
r=await scenario("finalok",{path:"/q/"+tok,submit:true,routes:(u,b)=>u.endsWith("team-session")?[200,{teamName:"T"}]:(b.action==="probe"?[200,{stage:5,final:true,title:"FINAL QR"}]:[200,{stage:5,redirect:"/report-to-foyer.html"}])});
t(r.replaced==="/report-to-foyer.html","final passcode redirects to foyer page");
r=await scenario("unlockedprobe",{path:"/q/"+tok,routes:(u,b)=>u.endsWith("team-session")?[200,{teamName:"T"}]:[200,{stage:3,title:"CLUE 03",text:"again",riddle:"r3",mysteryWord:"W3",unlocked:true}]});
t(r.els.out.hidden===false&&r.els.gate.hidden===true&&r.els.word.textContent==="W3"&&r.els.txt.textContent==="again","already-unlocked QR is restored without the password gate");
r=await scenario("unlockedfinal",{path:"/q/"+tok,routes:(u,b)=>u.endsWith("team-session")?[200,{teamName:"T"}]:[200,{stage:5,final:true,unlocked:true,redirect:"/report-to-foyer.html"}]});
t(r.replaced==="/report-to-foyer.html"&&r.els.gate.hidden===true,"completed final QR sends the team to the foyer page");
r=await scenario("startfinal",{path:"/terminal.html",routes:(u,b)=>u.endsWith("team-session")?[200,{teamName:"T"}]:[200,{stage:1,title:"CLUE 01",text:"hi",riddle:"r",mysteryWord:"W",finalComplete:true}]});
t(r.els.fin.hidden===false,"finished team sees the report-to-foyer link on the start page");
r=await scenario("startnotfinal",{path:"/terminal.html",routes:(u,b)=>u.endsWith("team-session")?[200,{teamName:"T"}]:[200,{stage:1,title:"CLUE 01",text:"hi",riddle:"r",mysteryWord:"W"}]});
t(r.els.fin.hidden===true,"unfinished team does not see the foyer link");
console.log(ok+" passed, "+bad+" failed");
process.exit(bad?1:0);
