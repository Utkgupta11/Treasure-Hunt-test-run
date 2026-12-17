// The single server-side gate for every terminal (QR 2 - QR 5) and the starting clue.
// Checks, in order: team session -> QR token exists -> token belongs to THIS team -> previous stage unlocked -> password.
// Nothing about any other team or any future stage is ever returned.
// Final-QR completion is only recorded here (stage 5 unlock). Foyer ARRIVAL is recorded by /api/foyer-status when the foyer page is actually served.
import { hunt, sameSecret, FOYER_MESSAGE } from "../lib/hunt.mjs";
import { teamSession, issueToken, cookie, FOYER_COOKIE, FOYER_MAX_AGE, baseHeaders, clientIp, makeLimiter, sleep } from "../lib/session.mjs";
import { recordUnlock, getUnlockedStages, recordTrollVisit } from "../lib/progress-db.mjs";

const ipLimited = makeLimiter(10);    // per IP + terminal
const teamLimited = makeLimiter(30);  // per team, across all terminals (stops brute force from many phones)
const label = (n) => (n === 5 ? "FINAL QR" : "CLUE 0" + n);
const content = (s) => ({ ok: true, stage: s.n, title: label(s.n), text: s.clue, rtitle: "Riddle: password for the next terminal", riddle: s.riddle, mysteryWord: s.mysteryWord });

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
    if (action === "resume") { // Restore only the latest stage this team has already unlocked.
      const have = await getUnlockedStages(team.id);
      const latest = Math.max(1, ...have.filter((n) => Number.isInteger(n) && n >= 1 && n <= 5));
      if (latest === 5) return res.status(200).json({ ok: true, stage: 5, title: label(5), final: true, unlocked: true, redirect: "/report-to-foyer.html" });
      return res.status(200).json({ ...content(team.stages[latest - 1]), finalComplete: have.includes(5) });
    }
    if (action === "start") { // stage 1: delivered straight after login
      const saved = await recordUnlock(team.id, team.name, 1, session.epoch);
      if (!saved) return res.status(401).json({ ok: false, reason: "team_session_expired" });
      // finalComplete lets a team that already finished the trail (and logged in again) find its way back to the foyer page.
      return res.status(200).json({ ...content(team.stages[0]), finalComplete: (await getUnlockedStages(team.id)).includes(5) });
    }
    if (action !== "probe" && action !== "unlock") return res.status(400).json({ ok: false });

    const token = String(body.token || "").slice(0, 80);
    const hit = H.tokens.get(token);
    if (!hit) return res.status(404).json({ ok: false, reason: "unknown_terminal" });

    // Team-specific QR ownership: validated from the token itself, never from anything the browser claims.
    if (hit.team.id !== team.id) {
      await log("wrong_team_qr", null, 20); // a refresh within 20 seconds is not counted again
      return res.status(403).json({ ok: false, reason: "wrong_team_qr" });
    }
    const n = hit.stage, stage = team.stages[n - 1];

    // Strict sequence: the previous stage must already be unlocked by this team.
    const have = await getUnlockedStages(team.id);
    if (!have.includes(n - 1)) {
      await log("out_of_order_terminal", n, 20);
      return res.status(403).json({ ok: false, reason: "previous_stage_required" });
    }
    if (action === "probe") {
      // Recovery: a stage this team has ALREADY unlocked is restored without asking for the password again.
      // Ownership and the previous-stage check above have already passed, and only this stage's own content is returned.
      if (have.includes(n)) {
        if (n === 5) return res.status(200).json({ ok: true, stage: 5, title: label(5), final: true, unlocked: true, redirect: "/report-to-foyer.html" });
        return res.status(200).json({ ...content(stage), unlocked: true });
      }
      return res.status(200).json({ ok: true, stage: n, title: label(n), final: n === 5 });
    }

    if (ipLimited(clientIp(req) + ":" + token) || teamLimited(team.id)) return res.status(429).json({ ok: false });
    if (!sameSecret(body.password, stage.unlockPassword)) {
      await log(n === 5 ? "wrong_final_passcode" : "wrong_clue_password", n, 0); // every genuine attempt counts
      await sleep(700);
      return res.status(401).json({ ok: false });
    }
    const saved = await recordUnlock(team.id, team.name, n, session.epoch);
    if (!saved) return res.status(401).json({ ok: false, reason: "team_session_expired" });
    if (n === 5) {
      res.setHeader("Set-Cookie", cookie(FOYER_COOKIE, issueToken({ team: team.id, scope: "foyer", epoch: session.epoch }, FOYER_MAX_AGE), { path: "/api/foyer-status", maxAge: FOYER_MAX_AGE }));
      return res.status(200).json({ ok: true, stage: 5, redirect: "/report-to-foyer.html", ...FOYER_MESSAGE });
    }
    return res.status(200).json(content(stage));
  } catch (error) {
    console.error("Terminal request failed:", error?.message || "error");
    return res.status(503).json({ ok: false, reason: "progress_store_unavailable" });
  }
}
