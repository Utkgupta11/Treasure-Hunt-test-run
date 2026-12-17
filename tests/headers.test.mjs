// Security headers and "no external resources" guard: the strict Content-Security-Policy only works if no page needs a third-party host.
import fs from "node:fs";
let ok = 0, bad = 0; const t = (c, m) => { c ? ok++ : (bad++, console.log("FAIL", m)); };
const cfg = JSON.parse(fs.readFileSync(new URL("../vercel.json", import.meta.url), "utf8"));
const all = Object.fromEntries(cfg.headers.find((h) => h.source === "/(.*)").headers.map((h) => [h.key, h.value]));
const csp = all["Content-Security-Policy"] || "";
for (const d of ["default-src 'self'", "object-src 'none'", "base-uri 'none'", "frame-ancestors 'none'", "connect-src 'self'", "form-action 'self'"]) t(csp.includes(d), "CSP contains " + d);
t(!/https?:\/\//.test(csp), "CSP names no external host");
for (const h of ["X-Content-Type-Options", "Referrer-Policy", "X-Frame-Options", "Strict-Transport-Security", "Permissions-Policy"]) t(!!all[h], "header present: " + h);
for (const f of ["index", "terminal", "report-to-foyer", "organiser", "organiser-qr"]) {
  const html = fs.readFileSync(new URL("../site/" + f + ".html", import.meta.url), "utf8");
  t(!/(?:src|href)\s*=\s*["']https?:\/\//i.test(html), f + ".html loads no external src/href");
  t(!/url\(\s*["']?https?:/i.test(html), f + ".html has no external CSS url()");
}
const qr = fs.readFileSync(new URL("../site/organiser-qr.html", import.meta.url), "utf8");
t(qr.includes("/vendor/qrcode-generator-2.0.4.js") && fs.existsSync(new URL("../site/vendor/qrcode-generator-2.0.4.js", import.meta.url)), "QR print station uses the bundled library");
console.log(ok + " passed, " + bad + " failed"); process.exit(bad ? 1 : 0);
