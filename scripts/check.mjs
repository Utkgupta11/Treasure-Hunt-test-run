import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const files = [];
for (const dir of ['api', 'lib', 'tests', 'scripts']) {
  const walk = (p) => { for (const ent of fs.readdirSync(p, {withFileTypes:true})) { const f=path.join(p,ent.name); if(ent.isDirectory()) walk(f); else if(f.endsWith('.mjs')) files.push(f); } };
  walk(path.join(root,dir));
}
let failed = false;
for (const file of files) {
  const r = spawnSync(process.execPath, ['--check', file], {encoding:'utf8'});
  if (r.status !== 0) { failed = true; process.stderr.write(`${path.relative(root,file)}\n${r.stderr}`); }
}
// Also parse inline JavaScript in shipped HTML pages.
import os from 'node:os';
const htmlFiles = ['site/index.html','site/terminal.html','site/report-to-foyer.html','site/organiser.html','site/organiser-qr.html'];
let inlineCount = 0;
for (const rel of htmlFiles) {
  const html = fs.readFileSync(path.join(root, rel), 'utf8');
  const scripts = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)].map(m=>m[1]).filter(s=>s.trim());
  for (const script of scripts) {
    inlineCount++;
    const tmp = path.join(os.tmpdir(), `final-hunt-inline-${inlineCount}.mjs`);
    fs.writeFileSync(tmp, script);
    const r = spawnSync(process.execPath, ['--check', tmp], {encoding:'utf8'});
    fs.rmSync(tmp, {force:true});
    if (r.status !== 0) { failed = true; process.stderr.write(`${rel} inline script ${inlineCount}\n${r.stderr}`); }
  }
}
if (failed) process.exit(1);
console.log(`Syntax check passed for ${files.length} JavaScript modules and ${inlineCount} inline page scripts.`);
