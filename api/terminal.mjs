// The single server-side gate for every terminal (QR 2 - QR 5) and the starting clue.
import { hunt, sameSecret, FOYER_MESSAGE } from "../lib/hunt.mjs";
import { teamSession, issueToken, cookie, FOYER_COOKIE, FOYER_MAX_AGE, baseHeaders, clientIp, makeLimiter, sleep } from "../lib/session.mjs";
import { recordUnlock, getUnlockedStages, recordTrollVisit } from "../lib/progress-db.mjs";

const ipLimited = makeLimiter(10);
const teamLimited = makeLimiter(30);
const label = (n) => (n === 5 ? "FINAL QR" : "CLUE 0" + n);
const content = (s) => ({ ok: true, stage: s.n, title: label(s.n), text: s.clue, rtitle: "Riddle: password for the next terminal", riddle: s.riddle, mysteryWord: s.mysteryWord });
const foyerCookie = (team, epoch) => cookie(FOYER_COOKIE, issueToken({ team, scope: "foyer", epoch }, FOYER_MAX_AGE), { path: "/api/foyer-status", maxAge: FOYER_MAX_AGE });

export default async function handler(req, res) {
  baseHeaders(res);
  if (req.method !== "POST") { res.setHeader("Allow", "POST"); return res.status(405).json({ ok: false }); }
  let H;
  try { H = hunt(); } catch (error) {
    console.error("Final hunt configuration invalid:", error?.message || "error");
    return res.status(503).json({ ok: false, reason: "configuration_required" });
  }
  const session = await teamSession(req);
  if (!session) return res.status(403).json({ ok: false, reason: "team_session_required" });
  const team = H.teamsById.get(session.team);
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const action = String(body.action || "");
  const log = async (type, stage, dedupe) => {
    try { await recordTrollVisit(team.id, team.name, type, stage, dedupe); }
    catch (error) { console.error("Troll logging failed:", error?.message || "database error"); }
  };

  try {
    if (action === "start") {
      const have = await getUnlockedStages(team.id);
      const last = Math.max(1, ...have.filter((n) => n >= 1 && n <= 4));
      if (!have.includes(1)) {
        const saved = await recordUnlock(team.id, team.name, 1, session.epoch);
        if (!saved) return res.status(401).json({ ok: false, reason: "team_session_expired" });
      }
      return res.status(200).json(content(team.stages[last - 1]));
    }
    if (action !== "probe" && action !== "unlock") return res.status(400).json({ ok: false });

    const token = String(body.token || "").slice(0, 80);
    const hit = H.tokens.get(token);
    if (!hit) return res.status(404).json({ ok: false, reason: "unknown_terminal" });

    if (hit.team.id !== team.id) {
      await log("wrong_team_qr", null, 20);
      return res.status(403).json({ ok: false, reason: "wrong_team_qr" });
    }
    const n = hit.stage, stage = team.stages[n - 1];
    const have = await getUnlockedStages(team.id);
    if (!have.includes(n - 1)) {
      await log("out_of_order_terminal", n, 20);
      return res.status(403).json({ ok: false, reason: "previous_stage_required" });
    }
    if (action === "probe") {
      if (have.includes(n)) {
        if (n === 5) {
          res.setHeader("Set-Cookie", foyerCookie(team.id, session.epoch));
          return res.status(200).json({ ok: true, stage: 5, title: label(5), final: true, redirect: "/report-to-foyer.html" });
        }
        return res.status(200).json(content(stage));
      }
      return res.status(200).json({ ok: true, stage: n, title: label(n), final: n === 5 });
    }

    if (ipLimited(clientIp(req) + ":" + token) || teamLimited(team.id)) return res.status(429).json({ ok: false });
    if (!sameSecret(body.password, stage.unlockPassword)) {
      await log(n === 5 ? "wrong_final_passcode" : "wrong_clue_password", n, 0);
      await sleep(700);
      return res.status(401).json({ ok: false });
    }
    const saved = await recordUnlock(team.id, team.name, n, session.epoch);
    if (!saved) return res.status(401).json({ ok: false, reason: "team_session_expired" });
    if (n === 5) {
      res.setHeader("Set-Cookie", foyerCookie(team.id, session.epoch));
      return res.status(200).json({ ok: true, stage: 5, redirect: "/report-to-foyer.html", ...FOYER_MESSAGE });
    }
    return res.status(200).json(content(stage));
  } catch (error) {
    console.error("Terminal request failed:", error?.message || "error");
    return res.status(503).json({ ok: false, reason: "progress_store_unavailable" });
  }
}
