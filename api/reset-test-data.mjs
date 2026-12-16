// The final hunt has no test-data reset. (Test-run data lives in other tables and is never touched here.)
import { baseHeaders } from "../lib/session.mjs";
export default function handler(req, res) { baseHeaders(res); return res.status(409).json({ ok: false, reason: "reset_disabled_in_final_mode" }); }
