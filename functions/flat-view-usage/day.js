const SITE = "https://flat-view.pages.dev";
const DAY = 86400000;
const LIMIT = 100;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

const UPSERT = `INSERT INTO weekly_browser_days (week, browser_hash, day_mask)
VALUES (?1, ?2, ?3)
ON CONFLICT (week, browser_hash) DO UPDATE SET day_mask = day_mask | excluded.day_mask
WHERE (day_mask & excluded.day_mask) = 0`;
const PRUNE = "DELETE FROM weekly_browser_days WHERE week < ?1";

const response = (status, headers = {}) =>
  new Response(null, { status, headers: { "Cache-Control": "no-store", ...headers } });

async function readSmall(req) {
  const reader = req.body?.getReader();
  if (!reader) throw new Error("body required");
  const data = new Uint8Array(LIMIT);
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return new TextDecoder("utf-8", { fatal: true }).decode(data.subarray(0, size));
      if (size + value.byteLength > LIMIT) {
        void reader.cancel().catch(() => {});
        throw new Error("body too large");
      }
      data.set(value, size);
      size += value.byteLength;
    }
  } finally { reader.releaseLock(); }
}

export async function onRequest({ request, env }) {
  if (request.method !== "POST") return response(405, { Allow: "POST" });
  if (new URL(request.url).origin !== SITE || request.headers.get("Origin") !== SITE ||
      (request.headers.has("Sec-Fetch-Site") && request.headers.get("Sec-Fetch-Site") !== "same-origin")) {
    return response(403);
  }
  if (request.headers.get("Sec-GPC") === "1" || request.headers.get("DNT") === "1") return response(204);
  if (request.headers.get("Content-Type") !== "application/json" ||
      Number(request.headers.get("Content-Length")) > LIMIT) return response(400);

  let body;
  try { body = JSON.parse(await readSmall(request)); } catch { return response(400); }
  if (typeof body?.id !== "string" || !UUID.test(body.id) || typeof body.week !== "string") return response(400);

  const jst = new Date(Date.now() + 9 * 3600000);
  const day = jst.getUTCDay();
  const start = Date.UTC(jst.getUTCFullYear(), jst.getUTCMonth(), jst.getUTCDate() - day);
  const week = new Date(start).toISOString().slice(0, 10);
  // Don't join records across weeks or attribute client-supplied dates.
  if (body.week !== week) return response(409);
  if (!env.FLAT_VIEW_USAGE) return response(503);

  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(week + ":" + body.id)));
  const hash = Array.from(digest, x => x.toString(16).padStart(2, "0")).join("");
  try {
    const db = env.FLAT_VIEW_USAGE;
    const cutoff = new Date(start - 14 * DAY).toISOString().slice(0, 10);
    await db.batch([db.prepare(UPSERT).bind(week, hash, 1 << day), db.prepare(PRUNE).bind(cutoff)]);
    return response(204);
  } catch {
    // A database error must not affect score viewing or leak request information.
    return response(503);
  }
}
