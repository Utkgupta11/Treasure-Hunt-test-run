// Organiser-only QR placement list for the print page.
import { hunt } from "../lib/hunt.mjs";
import { organiserSession, baseHeaders } from "../lib/session.mjs";

export default function handler(req, res) {
  baseHeaders(res);
  if (req.method !== "GET") { res.setHeader("Allow", "GET"); return res.status(405).json({ ok: false }); }
  if (!organiserSession(req)) return res.status(403).json({ ok: false, reason: "organiser_session_required" });
  try {
    const qrs = [];
    hunt().teams.forEach((t, i) => t.stages.filter((s) => s.token).forEach((s) => qrs.push({ team: t.name, teamNo: i + 1, qr: s.n, location: s.location, path: "/q/" + s.token })));
    return res.status(200).json({ ok: true, qrs });
  } catch (error) {
    console.error("QR list failed:", error?.message || "error");
    return res.status(503).json({ ok: false, reason: "configuration_required" });
  }
}
