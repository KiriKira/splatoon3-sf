export { Room } from "./room";
export { Stats } from "./stats";
import { statsStub } from "./stats";

const CODE_RE = /^[A-Z2-9]{4,6}$/;
const CODE_ABC = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

function newCode(len = 4) {
  const b = new Uint8Array(len);
  crypto.getRandomValues(b);
  return [...b].map((x) => CODE_ABC[x % CODE_ABC.length]).join("");
}

const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

export default {
  async fetch(req, env, ctx): Promise<Response> {
    const url = new URL(req.url);
    const parts = url.pathname.split("/").filter(Boolean); // ["api", "rooms", code?, action?]

    if (parts[0] !== "api") return env.ASSETS.fetch(req);

    if (parts[1] === "rooms" && parts.length === 2 && req.method === "POST") {
      const body = await req.json<{ token?: string }>().catch(() => ({}) as { token?: string });
      const token = String(body.token ?? "");
      if (token.length < 16 || token.length > 64) return json({ error: "bad token" }, 400);
      for (let i = 0; i < 6; i++) {
        const code = newCode(i < 4 ? 4 : 5);
        const stub = env.ROOM.get(env.ROOM.idFromName(code));
        const res = await stub.fetch("https://room/init", {
          method: "POST",
          body: JSON.stringify({ code, token }),
        });
        if (res.ok) {
          ctx.waitUntil(statsStub(env).recordRoom().catch(() => {}));
          return json({ code });
        }
      }
      return json({ error: "busy" }, 503);
    }

    // Client error reports (see src/client/lib/compat.ts) end up in Workers Logs.
    if (parts[1] === "log" && parts.length === 2 && req.method === "POST") {
      const text = (await req.text().catch(() => "")).slice(0, 4000);
      console.log(JSON.stringify({ clientError: text, country: (req as { cf?: { country?: string } }).cf?.country ?? null }));
      return new Response(null, { status: 204 });
    }

    if (parts[1] === "stats" && parts.length === 2 && req.method === "GET") {
      try {
        // Edge cache for a minute so homepage visits don't each wake the stats object.
        const local = ["localhost", "127.0.0.1"].includes(url.hostname);
        const key = new Request(new URL("/api/stats", req.url).toString());
        const cache = (caches as unknown as { default: Cache }).default;
        const hit = local ? null : await cache.match(key);
        if (hit) return hit;
        const s = await statsStub(env).summary();
        const res = Response.json(s, { headers: { "Cache-Control": "public, max-age=60" } });
        if (!local) ctx.waitUntil(cache.put(key, res.clone()));
        return res;
      } catch {
        return json({ error: "unavailable" }, 503);
      }
    }

    if (parts[1] === "rooms" && parts.length === 4) {
      const code = parts[2].toUpperCase();
      if (!CODE_RE.test(code)) return json({ error: "notfound" }, 404);
      const stub = env.ROOM.get(env.ROOM.idFromName(code));
      const inner = new URL(req.url);
      inner.pathname = `/${parts[3]}`;
      const res = await stub.fetch(new Request(inner, req));
      return res;
    }

    return json({ error: "not found" }, 404);
  },
} satisfies ExportedHandler<Env>;
