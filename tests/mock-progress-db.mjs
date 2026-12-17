export const db={teams:new Map(),unlocks:[],trolls:[],foyer:[],epoch:1};
export async function getSessionEpoch(){return db.epoch;}
export async function registerTeam(id,name){db.teams.set(id,name);}
export async function recordUnlock(t,name,stage,epoch){if(epoch!==db.epoch)return false;db.teams.set(t,name);if(!db.unlocks.some(u=>u.t===t&&u.s===stage))db.unlocks.push({t,s:stage,at:new Date()});return true;}
export async function getUnlockedStages(t){return db.unlocks.filter(u=>u.t===t).map(u=>u.s).sort();}
export async function recordTrollVisit(t,name,type,stage=null,dedupe=0){if(dedupe>0&&db.trolls.some(x=>x.t===t&&x.type===type&&Date.now()-x.at<dedupe*1000))return;db.trolls.push({t,name,type,stage,at:Date.now()});}
export async function recordFoyerVisit(t,name,dedupe=300,epoch){if(epoch!==db.epoch)return false;if(!db.foyer.some(x=>x.t===t&&Date.now()-x.at<dedupe*1000))db.foyer.push({t,name,at:Date.now()});return true;}
export async function resetFinalHuntData(){db.teams.clear();db.unlocks.length=0;db.trolls.length=0;db.foyer.length=0;db.epoch++;return {reset:true};}
export async function getProgressRows(){return [...db.teams.keys()].map(id=>({teamId:id,lastActivityAt:null,lastUnlockAt:null,stages:db.unlocks.filter(u=>u.t===id).map(u=>u.s)}));}
export async function getTrollStats(){const m=new Map();for(const x of db.trolls){const k=x.t+"|"+x.type;m.set(k,{teamId:x.t,teamName:x.name,trollType:x.type,visits:(m.get(k)?.visits||0)+1});}return {summary:[...m.values()],recent:db.trolls.map((x,i)=>({id:i,teamId:x.t,teamName:x.name,trollType:x.type,stage:x.stage,visitedAt:new Date(x.at)}))};}
export async function getFoyerStats(){const m=new Map();for(const x of db.foyer){const e=m.get(x.t)||{teamId:x.t,teamName:x.name,visits:0,lastVisitedAt:null};e.visits++;e.lastVisitedAt=new Date(x.at);m.set(x.t,e);}return {summary:[...m.values()],recent:db.foyer.map((x,i)=>({id:i,teamId:x.t,teamName:x.name,visitedAt:new Date(x.at)}))};}
