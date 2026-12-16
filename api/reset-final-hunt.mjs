import { organiserSession, baseHeaders } from "../lib/session.mjs";
import { resetFinalHuntData } from "../lib/progress-db.mjs";

export default async function handler(req, res) {
  baseHeaders(res);
  if (req.method !== "POST") { res.setHeader("Allow", "POST"); return res.status(405).json({ ok: false }); }
  if (!organiserSession(req)) return res.status(403).json({ ok: false, reason: "organiser_session_required" });
  if (String(req.body?.confirmation || "") !== "RESET FINAL HUNT") return res.status(400).json({ ok: false, reason: "confirmation_required" });
  try {
    await resetFinalHuntData();
    return res.status(200).json({ ok: true, message: "Final Hunt progress, troll records and foyer visits have been reset. Existing team sessions have been invalidated." });
  } catch (error) {
    console.error("Final Hunt reset failed:", error?.message || "database error");
    return res.status(503).json({ ok: false, reason: "reset_failed" });
  }
}
