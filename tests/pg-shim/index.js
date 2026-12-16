// Test shim: Neon-style lazy tagged-template client backed by node-postgres (real PostgreSQL engine).
import pg from "pg";
export function neon(url) {
  const pool = new pg.Pool({ connectionString: url, max: 20 });
  const text = (s) => s.reduce((a, x, i) => a + (i ? "$" + i : "") + x, "");
  const q = (strings, ...values) => {
    const t = text(strings);
    return { _t: t, _v: values, then(res, rej) { return pool.query(t, values).then((r) => r.rows).then(res, rej); } };
  };
  q.transaction = async (qs) => {
    const c = await pool.connect();
    try { await c.query("BEGIN"); const out = []; for (const x of qs) out.push((await c.query(x._t, x._v)).rows); await c.query("COMMIT"); return out; }
    catch (e) { await c.query("ROLLBACK"); throw e; } finally { c.release(); }
  };
  return q;
}
