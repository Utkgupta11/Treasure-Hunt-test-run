// The foyer message is shown ONLY with a 20-minute foyer session, which is issued solely after the final QR passcode.
// Finishing four clues alone never opens it.
import { hunt, FOYER_MESSAGE } from "../lib/hunt.mjs";
import { teamSession, foyerSession, baseHeaders } from "../lib/session.mjs";
import { recordTrollVisit } from "../lib/progress-db.mjs";

export default async function handler(req, res) {
  baseHeaders(res);
  res.setHeader("Vary", "Cookie");
  if (req.method !== "GET") { res.setHeader("Allow", "GET"); return res.status(405).json({ ok: false }); }
  let H;
  try { H = hunt(); } catch (error) {
    console.error("Final hunt configuration invalid:", error?.message || "error");
    return res.status(503).json({ ok: false, reason: "configuration_required" });
  }
  const foyer = await foyerSession(req);
  if (foyer) return res.status(200).json({ ok: true, ...FOYER_MESSAGE, foyerExpiresAt: foyer.exp });
  const session = await teamSession(req);
  if (!session) return res.status(401).json({ ok: false, reason: "team_session_required" });
  const team = H.teamsById.get(session.team);
  try { await recordTrollVisit(team.id, team.name, "premature_foyer_access", null, 60); } // refreshes are not counted again
  catch (error) { console.error("Troll logging failed:", error?.message || "database error"); }
  return res.status(403).json({ ok: false, reason: "final_qr_required" });
}
