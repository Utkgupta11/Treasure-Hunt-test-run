// The foyer message is shown ONLY with a 20-minute foyer session, which is issued solely after the final QR passcode.
// Finishing four clues alone never opens it.
// This endpoint is also where foyer ARRIVAL is verified and recorded: it is called by the foyer page itself, so an arrival
// is logged only when the page is actually being served to a team that holds (or legitimately recovers) a foyer session.
import { hunt, FOYER_MESSAGE } from "../lib/hunt.mjs";
import { teamSession, foyerSession, issueToken, cookie, FOYER_COOKIE, FOYER_MAX_AGE, baseHeaders } from "../lib/session.mjs";
import { recordTrollVisit, recordFoyerVisit, getUnlockedStages } from "../lib/progress-db.mjs";

const nowSec = () => Math.floor(Date.now() / 1000);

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
    const foyer = await foyerSession(req);
    if (foyer) {
      const team = H.teamsById.get(foyer.team);
      // 5-minute dedupe: a refresh is not a second arrival. false means a reset invalidated this session.
      if (!(await recordFoyerVisit(team.id, team.name, 300, foyer.epoch))) return res.status(401).json({ ok: false, reason: "team_session_required" });
      return res.status(200).json({ ok: true, ...FOYER_MESSAGE, foyerExpiresAt: foyer.exp });
    }
    const session = await teamSession(req);
    if (!session) return res.status(401).json({ ok: false, reason: "team_session_required" });
    const team = H.teamsById.get(session.team);
    // Recovery: the foyer cookie is gone (expired, cleared, different browser) but the server still holds this team's completed
    // final QR. Issue a fresh foyer session instead of the premature-foyer troll. A team that has NOT unlocked stage 5 never gets here.
    if ((await getUnlockedStages(team.id)).includes(5)) {
      if (!(await recordFoyerVisit(team.id, team.name, 300, session.epoch))) return res.status(401).json({ ok: false, reason: "team_session_required" });
      res.setHeader("Set-Cookie", cookie(FOYER_COOKIE, issueToken({ team: team.id, scope: "foyer", epoch: session.epoch }, FOYER_MAX_AGE), { path: "/api/foyer-status", maxAge: FOYER_MAX_AGE }));
      return res.status(200).json({ ok: true, ...FOYER_MESSAGE, foyerExpiresAt: nowSec() + FOYER_MAX_AGE, recovered: true });
    }
    try { await recordTrollVisit(team.id, team.name, "premature_foyer_access", null, 60); } // refreshes are not counted again
    catch (error) { console.error("Troll logging failed:", error?.message || "database error"); }
    return res.status(403).json({ ok: false, reason: "final_qr_required" });
  } catch (error) {
    console.error("Foyer status failed:", error?.message || "error");
    return res.status(503).json({ ok: false, reason: "progress_store_unavailable" });
  }
}
