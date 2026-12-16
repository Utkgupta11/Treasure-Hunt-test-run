import { registerTeam, recordTrollVisit, getSessionEpoch } from "../lib/progress-db.mjs";
import { hunt, findTeamByCode } from "../lib/hunt.mjs";
import { issueToken, cookie, clearCookie, TEAM_COOKIE, ORGANISER_COOKIE, TEAM_MAX_AGE, baseHeaders, clientIp, makeLimiter, sleep } from "../lib/session.mjs";

const limited = makeLimiter(8);

export default async function handler(req, res) {
  baseHeaders(res);
  if (req.method !== "POST") { res.setHeader("Allow", "POST"); return res.status(405).json({ ok: false }); }
  try { hunt(); } catch (error) {
    console.error("Final hunt configuration invalid:", error?.message || "error");
    return res.status(503).json({ ok: false, reason: "configuration_required" });
  }
  if (!process.env.SESSION_SECRET) return res.status(503).json({ ok: false, reason: "configuration_required" });
  if (limited(clientIp(req))) return res.status(429).json({ ok: false });

  // Case-insensitive; spaces and all other characters are significant (never trimmed).
  const team = findTeamByCode(String((req.body && req.body.code) ?? ""));
  if (!team) {
    // A wrong code cannot be tied to a team, so it is recorded as "unidentified".
    try { await recordTrollVisit("UNIDENTIFIED", "Unidentified team code", "wrong_team_code", null, 0); }
    catch (error) { console.error("Troll logging failed:", error?.message || "database error"); }
    await sleep(650);
    // A rejected login must not leave a previous team's browser session active.
    res.setHeader("Set-Cookie", clearCookie(TEAM_COOKIE));
    return res.status(401).json({ ok: false });
  }
  let epoch;
  try { await registerTeam(team.id, team.name); epoch = await getSessionEpoch(); }
  catch (error) {
    console.error("Progress database unavailable:", error?.message || "database error");
    return res.status(503).json({ ok: false, reason: "progress_store_unavailable" });
  }
  res.setHeader("Set-Cookie", [
    cookie(TEAM_COOKIE, issueToken({ team: team.id, epoch }, TEAM_MAX_AGE), { maxAge: TEAM_MAX_AGE }),
    clearCookie(ORGANISER_COOKIE)
  ]);
  return res.status(200).json({ ok: true, team: team.id, teamName: team.name, expiresIn: TEAM_MAX_AGE });
}
