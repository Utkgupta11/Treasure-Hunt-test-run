// FINAL HUNT data loader. All team data (access codes, passwords, clues, mystery words, QR tokens) lives ONLY in the
// private FINAL_HUNT_DATA environment variable (JSON, or base64 JSON). It is never committed and never sent to browsers.
import { timingSafeEqual } from "node:crypto";

let cache = null;
const nonEmpty = (v) => typeof v === "string" && v.trim().length > 0;

function parse() {
  const raw = String(process.env.FINAL_HUNT_DATA || "").trim();
  if (!raw) throw new Error("FINAL_HUNT_DATA is not set");
  return JSON.parse(raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8"));
}

export function hunt() {
  if (cache) return cache;
  const d = parse();
  if (!d || !Array.isArray(d.teams) || !d.teams.length) throw new Error("no teams configured");
  const teamsById = new Map(), tokens = new Map(), codes = new Set();
  for (const t of d.teams) {
    if (!nonEmpty(t.id) || !nonEmpty(t.name) || !nonEmpty(t.accessCode)) throw new Error("team is missing id, name or access code");
    if (teamsById.has(t.id)) throw new Error("duplicate team id");
    if (codes.has(t.accessCode.toLowerCase())) throw new Error("duplicate access code");
    codes.add(t.accessCode.toLowerCase());
    if (!Array.isArray(t.stages) || t.stages.length !== 5) throw new Error("team must have exactly 5 stages: " + t.id);
    const stages = t.stages.map((s, i) => {
      if (s.n !== i + 1) throw new Error("stage numbering");
      if (i < 4 && (!nonEmpty(s.clue) || !nonEmpty(s.riddle) || !nonEmpty(s.mysteryWord))) throw new Error("stage content missing: " + t.id + " #" + s.n);
      if (i >= 1) {
        if (!nonEmpty(s.unlockPassword) || !nonEmpty(s.location) || !nonEmpty(s.token) || s.token.length < 16) throw new Error("stage unlock data missing: " + t.id + " #" + s.n);
        if (tokens.has(s.token)) throw new Error("duplicate QR token");
      }
      return { ...s, mysteryWord: typeof s.mysteryWord === "string" ? s.mysteryWord.trim() : undefined }; // trim for display only
    });
    const team = { id: t.id, name: t.name, accessCode: t.accessCode, stages };
    teamsById.set(team.id, team);
    for (const s of stages) if (s.token) tokens.set(s.token, { team, stage: s.n });
  }
  cache = { teams: [...teamsById.values()], teamsById, tokens };
  return cache;
}
// Credentials are case-insensitive; spaces and all other characters stay significant (never trimmed).
export const normalize = (s) => String(s ?? "").toLowerCase();
export function sameSecret(supplied, expected) {
  const a = Buffer.from(normalize(supplied)), b = Buffer.from(normalize(expected));
  return a.length > 0 && a.length === b.length && timingSafeEqual(a, b);
}
// Compares against EVERY team (no early exit) so timing does not reveal which code was close.
export function findTeamByCode(supplied) {
  let found = null;
  for (const t of hunt().teams) if (sameSecret(supplied, t.accessCode) && !found) found = t;
  return found;
}
export const FOYER_MESSAGE = { announcement: "REPORT TO THE FOYER", instruction: "Please proceed immediately" };
