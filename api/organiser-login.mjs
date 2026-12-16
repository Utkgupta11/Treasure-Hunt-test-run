import { recordTrollVisit } from "../lib/progress-db.mjs";
import { sameSecret } from "../lib/hunt.mjs";
import { issueToken, cookie, clearCookie, ORGANISER_COOKIE, TEAM_COOKIE, ORGANISER_MAX_AGE, baseHeaders, clientIp, makeLimiter, sleep } from "../lib/session.mjs";

const limited = makeLimiter(8);

export default async function handler(req, res) {
  baseHeaders(res);
  if (req.method !== "POST") { res.setHeader("Allow", "POST"); return res.status(405).json({ ok: false }); }
  const expected = String(process.env.ORGANISER_ACCESS_CODE || "").trim(); // configured value trimmed once; typed input never is
  if (!expected || !process.env.SESSION_SECRET) return res.status(503).json({ ok: false });
  if (limited(clientIp(req))) return res.status(429).json({ ok: false });
  if (!sameSecret(String((req.body && req.body.password) ?? ""), expected)) {
    try { await recordTrollVisit("ORGANISERS", "Organising Committee", "incorrect_organiser_password", null, 0); }
    catch (error) { console.error("Troll logging failed:", error?.message || "database error"); }
    await sleep(650);
    return res.status(401).json({ ok: false });
  }
  res.setHeader("Set-Cookie", [cookie(ORGANISER_COOKIE, issueToken({ role: "organiser" }, ORGANISER_MAX_AGE)), clearCookie(TEAM_COOKIE)]);
  return res.status(200).json({ ok: true, expiresIn: ORGANISER_MAX_AGE, sessionOnly: true });
}
