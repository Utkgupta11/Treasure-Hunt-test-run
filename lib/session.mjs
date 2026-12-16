import { createHmac, timingSafeEqual } from "node:crypto";
import { hunt } from "./hunt.mjs";
import { getSessionEpoch } from "./progress-db.mjs";

export const TEAM_COOKIE = "foyay_team_session";
export const ORGANISER_COOKIE = "foyay_organiser_session";
export const FOYER_COOKIE = "foyay_foyer_session";
export const TEAM_MAX_AGE = 5 * 60;        // team session: 5 minutes
export const FOYER_MAX_AGE = 20 * 60;      // foyer session: 20 minutes
export const ORGANISER_MAX_AGE = 60 * 60;  // organiser session: at most 1 hour

const nowSec = () => Math.floor(Date.now() / 1000);
const sign = (payload) => createHmac("sha256", process.env.SESSION_SECRET).update(payload).digest("base64url");
export function issueToken(data, maxAge) {
  const payload = Buffer.from(JSON.stringify({ ...data, exp: nowSec() + maxAge })).toString("base64url");
  return payload + "." + sign(payload);
}
export function readToken(req, name) {
  if (!process.env.SESSION_SECRET) return null;
  const raw = String(req.headers.cookie || "").split(";").map((v) => v.trim()).find((v) => v.startsWith(name + "="));
  if (!raw) return null;
  const parts = raw.slice(name.length + 1).split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  const a = Buffer.from(parts[1]), b = Buffer.from(sign(parts[0]));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const d = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
    return Number.isFinite(d.exp) && d.exp > nowSec() ? d : null;
  } catch { return null; }
}
const knownTeam = (id) => { try { return hunt().teamsById.get(id) || null; } catch { return null; } };
// A team session must NOT carry a scope or role: a renamed foyer/organiser cookie can never pass as one.
export async function teamSession(req) {
  const d = readToken(req, TEAM_COOKIE);
  if (!d || d.scope || d.role || !knownTeam(d.team)) return null;
  try { return Number(d.epoch) === await getSessionEpoch() ? d : null; } catch { return null; }
}
export async function foyerSession(req) {
  const d = readToken(req, FOYER_COOKIE);
  if (!d || d.scope !== "foyer" || !knownTeam(d.team)) return null;
  try { return Number(d.epoch) === await getSessionEpoch() ? d : null; } catch { return null; }
}
export function organiserSession(req) {
  const d = readToken(req, ORGANISER_COOKIE);
  return d && d.role === "organiser" ? d : null;
}
export function cookie(name, value, { path = "/", maxAge } = {}) {
  return name + "=" + value + "; Path=" + path + "; HttpOnly; Secure; SameSite=Lax" + (maxAge !== undefined ? "; Max-Age=" + maxAge : "");
}
export const clearCookie = (name, path = "/") => cookie(name, "", { path, maxAge: 0 });
export function clientIp(req) {
  const f = req.headers["x-forwarded-for"];
  return (Array.isArray(f) ? f[0] : String(f || "unknown").split(",")[0]).trim() || "unknown";
}
// Best-effort per-instance limiter. Also add a Vercel Firewall rate-limit rule for a global limit.
export function makeLimiter(limit, windowMs = 60000) {
  const hits = new Map();
  return (key) => {
    const now = Date.now(), recent = (hits.get(key) || []).filter((t) => now - t < windowMs);
    if (recent.length >= limit) { hits.set(key, recent); return true; }
    recent.push(now); hits.set(key, recent);
    if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => now - t < windowMs)) hits.delete(k);
    return false;
  };
}
export function baseHeaders(res) {
  res.setHeader("Cache-Control", "no-store, private");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("X-Content-Type-Options", "nosniff");
}
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
