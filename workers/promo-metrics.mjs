// Independent DJ PROMO aggregate counters. No audio binding, identities or cookies.
const origins = new Set(["https://itchylemon.com","https://www.itchylemon.com"]);
const tracks = new Set(["amsterdam","blasted","inmyveins","wideopen"]);
const events = new Set(["visit","play","download_click","pack_click"]);
const channels = new Set(["gmail","other","qa"]);
const audiences = new Set(["dj","agency","other"]);
const update = "INSERT INTO promo_metrics(day,event,track,channel,audience,count) VALUES(?,?,?,?,?,1) ON CONFLICT(day,event,track,channel,audience) DO UPDATE SET count=count+1 WHERE count<1000";
export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin");
    const headers = {"Cache-Control":"no-store","Vary":"Origin","X-Content-Type-Options":"nosniff"};
    const respond = status => new Response(null,{status,headers});
    if (!origins.has(origin)) return respond(403);
    headers["Access-Control-Allow-Origin"] = origin;
    if (request.method !== "POST") return respond(405);
    const url = new URL(request.url);
    // Cloudflare may expose an empty POST as a body stream; do not read or store it.
    if (url.search || (request.headers.has("Content-Length") && request.headers.get("Content-Length") !== "0")) return respond(400);
    const parts = url.pathname.split("/");
    if (parts.length !== 6 || parts[1] !== "event") return respond(404);
    const [, , event, track, channel, audience] = parts;
    if (!events.has(event) || !channels.has(channel) || !audiences.has(audience)) return respond(400);
    if (["play","download_click"].includes(event) ? !tracks.has(track) : track !== "none") return respond(400);
    if (channel !== "gmail" && audience !== "other") return respond(400);
    // Browser origin is a filter, not authentication. Counts are approximate and capped per bucket.
    try {
      const day = new Date().toISOString().slice(0,10);
      await env.METRICS.prepare(update).bind(day,event,track,channel,audience).run();
      return respond(204);
    } catch { return respond(503); }
  }
};
