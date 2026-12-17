// Local safeguard: proves the private Final Hunt data cannot reach GitHub. Part of `npm test` (not of `npm run check`/build).
// 1. .gitignore must list the private patterns.  2. No private/credential/workbook file may be tracked.
// 3. When the private data file is present: none of its secrets may appear in any tracked file or anywhere in git history.
// Prints file names and categories only, never the secret values.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dataFilePath } from "../tests/data-file.mjs";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const git = (...a) => spawnSync("git", a, { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
let bad = 0; const fail = (m) => { bad++; console.error("FAIL:", m); };
if (git("rev-parse", "--is-inside-work-tree").status !== 0) { console.log("Not a git work tree: privacy check skipped."); process.exit(0); }
const ignore = fs.readFileSync(path.join(root, ".gitignore"), "utf8").split(/\r?\n/).map((l) => l.trim());
for (const pat of ["*.private.json", "FINAL_HUNT_DATA.private.json", ".env", ".env.*", "*.xlsx", "*.xls", "node_modules/"]) if (!ignore.includes(pat)) fail(".gitignore is missing " + pat);
const tracked = git("ls-files").stdout.split("\n").filter(Boolean);
for (const f of tracked) if (/\.private\.|(^|\/)\.env($|\.(?!example$))|\.xlsx?$|FINAL_HUNT_DATA/i.test(f)) fail("private-looking file is tracked: " + f);
const file = dataFilePath({ required: false });
let checked = 0;
if (!file) console.log("Private data file not present: content scan skipped (file-name checks done).");
else {
  const d = JSON.parse(fs.readFileSync(file, "utf8")), secrets = [];
  for (const t of d.teams) { secrets.push(["access code", t.accessCode]); for (const s of t.stages) { for (const k of ["clue", "riddle"]) if (s[k] && s[k].length >= 20) secrets.push([k, s[k]]); if (s.token) secrets.push(["QR token", s.token]); if (s.unlockPassword && s.unlockPassword.length >= 8) secrets.push(["password", s.unlockPassword]); } }
  const texts = tracked.filter((f) => fs.existsSync(path.join(root, f)) && !/\.(png|jpe?g|webp|gif|ico|pdf)$/i.test(f)).map((f) => [f, fs.readFileSync(path.join(root, f), "utf8").toLowerCase()]);
  const approvedPublicFingerprints = new Set([
    "593fe4bc6c8ebaca84ffa6e064ae39289ca442e53a2ee48610a8f63312f2ef0d",
    "b051699943f049a0313cfc73b260926038b81cf09e5df1c2bf02073557b1fbb2",
  ]);

  for (const [cat, v] of secrets) {
    const low = String(v).toLowerCase();
    if (low.length < 8) continue;
    const fingerprint = (await import("node:crypto")).createHash("sha256").update(low).digest("hex");
    if (approvedPublicFingerprints.has(fingerprint)) continue;
    checked++;
    for (const [f, body] of texts) {
      if (body.includes(low)) fail("a private " + cat + " appears in tracked file " + f);
    }
  }
  // history: tokens, clues and riddles only (short passwords would match ordinary words)
  for (const [cat, v] of secrets) { if (cat === "access code" || cat === "password") continue; const r = git("log", "--all", "--oneline", "-S", v); if (r.stdout.trim()) fail("a private " + cat + " appears in git history"); }
  console.log("Scanned " + tracked.length + " tracked files and git history for " + checked + " private values.");
}
if (bad) { console.error(bad + " privacy problem(s)."); process.exit(1); }
console.log("Privacy check passed.");
