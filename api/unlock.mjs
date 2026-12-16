// In the final hunt, clue unlocking happens in /api/terminal. This endpoint only serves the organiser reference
// list (kept at this address so the existing organiser page keeps working). Everything is organiser-only.
import { hunt } from "../lib/hunt.mjs";
import { organiserSession, baseHeaders } from "../lib/session.mjs";

export default async function handler(req, res) {
  baseHeaders(res);
  if (req.method !== "POST") { res.setHeader("Allow", "POST"); return res.status(405).json({ ok: false }); }
  const body = req.body && typeof req.body === "object" ? req.body : {};
  if (body.action !== "organiser-list") return res.status(410).json({ ok: false, reason: "use_terminal_endpoint" });
  if (!organiserSession(req)) return res.status(403).json({ ok: false, reason: "organiser_session_required" });
  try {
    const teams = hunt().teams.map((t) => ({
      teamId: t.id, teamName: t.name, accessCode: t.accessCode,
      clues: t.stages.map((s) => s.n <= 4
        ? { number: s.n, title: "CLUE 0" + s.n, text: s.clue, rtitle: "Riddle", riddle: s.riddle, mysteryWord: s.mysteryWord, location: s.location || "Starting area (HIMSR)", password: s.n === 1 ? t.accessCode : s.unlockPassword }
        : { number: 5, title: "FINAL QR", text: "Report to the foyer", location: s.location, password: s.unlockPassword })
    }));
    return res.status(200).json({ ok: true, teams });
  } catch (error) {
    console.error("Reference load failed:", error?.message || "error");
    return res.status(503).json({ ok: false, reason: "configuration_required" });
  }
}
