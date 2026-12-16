import { clearCookie, ORGANISER_COOKIE, baseHeaders } from "../lib/session.mjs";
export default async function handler(req, res) {
  baseHeaders(res);
  if (req.method !== "POST") { res.setHeader("Allow", "POST"); return res.status(405).json({ ok: false }); }
  res.setHeader("Set-Cookie", clearCookie(ORGANISER_COOKIE));
  return res.status(200).json({ ok: true });
}
