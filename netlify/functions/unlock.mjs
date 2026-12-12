// Server-side password check. Clue text exists here only as encrypted data; it is never sent to a visitor
// unless the correct password decrypts it on the server.
import { scryptSync, createDecipheriv } from "node:crypto";

const DATA = {
 "ze4y38du5m6z": {
  "s": "b9DBkYycLhv6CXOUdCGKxA==",
  "i": "if98+0hbKkk99Rih",
  "c": "/bQLhbROtUcyJ6fHspRdDqqSVQjfEgFNGzh7cTWI6+UtE/Vg67WhL91AOQboSoMcrxjMk2APT3I11hwoDU9hBj3nSklWeda6svv7PPRV13B87SrGm/l0hY2CHF/5ApuihffEpWeV9xIg7GSfRFpR9kqQ/YI7oavl0t5Dlkc9N4T7MB3Os+ASO3F/zUlFzxDRTlopWSr3mdahwAvybOaG4VAtu/CyX6UpXIKgEsoBUwno+S4QVWYUu7AVbqaSv1a7"
 },
 "9zrngwehcnug": {
  "s": "kIBKDQqZjmb8Og3oAHU2OA==",
  "i": "oCinn0Yd0rSktJZC",
  "c": "k4km3wSx+yvays08uIvXvG0si6OW00Uf+CZ8Jehe2DB0FHXh4ks1w5IuFTAOpLILz99UJ98c/7b946w8jMu3EJbI1z0ZfcQNyUrYuFrggtM4LF1he+jM1LQrW/z9f7pJqSh7fZqarGDY3A5drRgU6s0/eflZXm7x2mxkRAZTgoUREQQkjBvSEWLsx4CjTEm5DVRbug5hbqpc2beVbYaAL9vrRnN0MpARvS2w18XSR1ZQ1EUhqWO2+78xXT6L4GtxctWuoOWwRZVQYwbUHtJyvEaZn5iXTL8="
 },
 "nwuypkewxvnd": {
  "s": "xtzM/iaDjsg+7CaF70i/ng==",
  "i": "uuXtPVt0pC9EmJdI",
  "c": "GQX+iV9RW6SrFD8SSUgqNNtOtWS+nTPYOoKOD/wbY0d4yLlEVbLtLFgzgUTxfkP0uDoWNuVQ1XlvH3HkZmKJGJKqVK/ui0DWioWOvyiNpZOmbFsSf2sLiIvLx+J/021oCnh1de14fotDZ3WDxChtjbwJG250sL16UpL/YmfQ/1v5c5YXjwAirR2uXhCVua+3hCjPw6TPsUpp1TnNqUBKFS53SE2OAp6BQJGfM87kkxJnBTTHeKy8NAkXRnmc3NJSgPYhcYJeiW/sOf7mj55byhRxnAgmvFkCiM3BTwFsY/BJ1+lq34Awl5NkX+uuOLOQFc3xKCpu/OgBiwF570zDt0+h48X8aAgWcIG5cye9a/qP4w=="
 },
 "vasx7y9u3772": {
  "s": "30vO7hC6nC5VDC0w5fFz6Q==",
  "i": "Awhi0trenceAyk+O",
  "c": "0HKDzyAtYuxj7MvxrJdlI42Joh3+j99ZAt5kg3MBNH51Q+ECPimaG633Tw0LurVMAlgCimlgUxSVYDHMxeqf9qJcwiKr+nXmm3w2lAvRhdTrPTSwuVNau5uiX+xyLcD5e6QF2S2Xj+9+MndTiQhYSsxulrz8QJz691Xi/2T9oK9IQiDYErTrr87e1c5arUZzTT1NqtIt6sO1LVoO74D8bdyklMqIOEBW7QxX3BnBg95ZQj7aZds3q+Kdi/4AVVEsgOOZra8plIRoZlA4tAcj/mNfc/IP/tUIYlq3dxaTA9ilmDXqPQ=="
 }
};
const DUMMY = { s: "AAAAAAAAAAAAAAAAAAAAAA==", i: "AAAAAAAAAAAAAAAA", c: "A".repeat(43) + "=" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const reply = (status, obj) => new Response(JSON.stringify(obj), {
  status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

export default async (req) => {
  if (req.method !== "POST") return reply(405, { ok: false });
  let body;
  try { body = await req.json(); } catch { return reply(400, { ok: false }); }
  const id = String(body.id || "").slice(0, 40);
  const pw = String(body.password || "").trim().toLowerCase().slice(0, 200);
  const known = Object.prototype.hasOwnProperty.call(DATA, id);
  const e = known ? DATA[id] : DUMMY;
  let out = null;
  try {
    const key = scryptSync(pw, Buffer.from(e.s, "base64"), 32, { N: 16384, r: 8, p: 1 });
    const raw = Buffer.from(e.c, "base64");
    const d = createDecipheriv("aes-256-gcm", key, Buffer.from(e.i, "base64"));
    d.setAuthTag(raw.subarray(raw.length - 16));
    out = JSON.parse(Buffer.concat([d.update(raw.subarray(0, raw.length - 16)), d.final()]).toString());
  } catch { out = null; }
  if (!known || !out) { await sleep(700); return reply(401, { ok: false }); }
  return reply(200, { ok: true, ...out });
};

export const config = {
  path: "/api/unlock",
  method: "POST",
  rateLimit: { windowLimit: 10, windowSize: 60, aggregateBy: ["ip", "domain"] },
};
