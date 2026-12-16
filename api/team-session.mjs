import { teamSession, baseHeaders } from "../lib/session.mjs";
import { hunt } from "../lib/hunt.mjs";

export default async function handler(req, res) {
  baseHeaders(res);
  if (req.method !== "GET") { res.setHeader("Allow", "GET"); return res.status(405).json({ ok: false }); }
  const s = await teamSession(req);
  if (!s) return res.status(401).json({ ok: false });
  return res.status(200).json({ ok: true, role: "team", team: s.team, teamName: hunt().teamsById.get(s.team).name, expiresAt: s.exp });
}
