// Organiser progress: all 13 configured teams (even with no activity yet) plus troll and foyer statistics.
import { hunt } from "../lib/hunt.mjs";
import { organiserSession, baseHeaders } from "../lib/session.mjs";
import { getProgressRows, getTrollStats, getFoyerStats } from "../lib/progress-db.mjs";

export default async function handler(req, res) {
  baseHeaders(res);
  if (req.method !== "GET") { res.setHeader("Allow", "GET"); return res.status(405).json({ ok: false }); }
  if (!organiserSession(req)) return res.status(403).json({ ok: false, reason: "organiser_session_required" });
  try {
    const H = hunt();
    const [rows, trolls, foyer] = await Promise.all([getProgressRows(), getTrollStats(), getFoyerStats()]);
    const byTeam = new Map(rows.map((r) => [r.teamId, r]));
    const teams = H.teams.map((t) => {
      const r = byTeam.get(t.id), stages = r ? r.stages : [];
      const finalUnlocked = stages.includes(5);
      const unlockedClues = stages.filter((n) => n >= 1 && n <= 4);
      const foyerCompleted = (foyer.summary || []).some((v) => v.teamId === t.id && Number(v.visits) > 0);
      const currentStage = finalUnlocked ? 5 : Math.max(0, ...unlockedClues);
      return {
        teamId: t.id, teamName: t.name,
        unlockedCount: unlockedClues.length,
        unlockedClues,
        finalUnlocked,
        foyerCompleted,
        currentStage,
        status: foyerCompleted ? "Completed" : finalUnlocked ? "Final QR complete" : (currentStage ? "In progress" : "Not started"), // foyerCompleted = server-verified foyer arrival only
        lastActivityAt: r ? (r.lastUnlockAt || r.lastActivityAt) : null
      };
    });
    const recent = (trolls.recent || []).map((x) => ({ ...x, clueNumber: x.stage && x.stage <= 4 ? x.stage : null, pagePath: x.stage === 5 ? "Final QR" : null }));
    return res.status(200).json({ ok: true, mode: "final", teams, trolls: { summary: trolls.summary, recent }, foyer });
  } catch (error) {
    console.error("Progress query failed:", error?.message || "database error");
    return res.status(503).json({ ok: false, reason: "progress_store_unavailable" });
  }
}
