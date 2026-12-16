// The foyer message is shown only after the final QR is unlocked and this page is actually opened.
import { hunt, FOYER_MESSAGE } from "../lib/hunt.mjs";
import { teamSession, foyerSession, issueToken, cookie, FOYER_COOKIE, FOYER_MAX_AGE, baseHeaders } from "../lib/session.mjs";
import { getUnlockedStages, recordFoyerVisit, recordTrollVisit } from "../lib/progress-db.mjs";

const foyerCookie = (team, epoch) => cookie(FOYER_COOKIE, issueToken({ team, scope: "foyer", epoch }, FOYER_MAX_AGE), { path: "/api/foyer-status", maxAge: FOYER_MAX_AGE });

export default async function handler(req, res) {
  baseHeaders(res);
  res.setHeader("Vary", "Cookie");
  if (req.method !== "GET") { res.setHeader("Allow", "GET"); return res.status(405).json({ ok: false }); }
  let H;
  try { H = hunt(); } catch (error) {
    console.error("Final hunt configuration invalid:", error?.message || "error");
    return res.status(503).json({ ok: false, reason: "configuration_required" });
  }

  try {
    let foyer = await foyerSession(req);
    let teamId, epoch;
    if (foyer) {
      teamId = foyer.team;
      epoch = foyer.epoch;
    } else {
      const session = await teamSession(req);
      if (!session) return res.status(401).json({ ok: false, reason: "team_session_required" });
      const unlocked = await getUnlockedStages(session.team);
      if (!unlocked.includes(5)) {
        const team = H.teamsById.get(session.team);
        try { await recordTrollVisit(team.id, team.name, "premature_foyer_access", null, 60); }
        catch (error) { console.error("Troll logging failed:", error?.message || "database error"); }
        return res.status(403).json({ ok: false, reason: "final_qr_required" });
      }
      teamId = session.team;
      epoch = session.epoch;
      res.setHeader("Set-Cookie", foyerCookie(teamId, epoch));
    }

    const team = H.teamsById.get(teamId);
    if (!team) return res.status(401).json({ ok: false, reason: "team_session_required" });
    await recordFoyerVisit(team.id, team.name, 300, epoch);
    return res.status(200).json({ ok: true, ...FOYER_MESSAGE, foyerExpiresAt: Math.floor(Date.now() / 1000) + FOYER_MAX_AGE });
  } catch (error) {
    console.error("Foyer verification failed:", error?.message || "database error");
    return res.status(503).json({ ok: false, reason: "progress_store_unavailable" });
  }
}
