import type { Update } from "grammy/types";
import { type Env, webhookSecret } from "./cafe";

export { Cafe } from "./cafe";

const page = (text: string, status = 200) =>
  new Response(`<!doctype html><html lang="uz"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Sezon cafe bot</title><body style="font:18px/1.5 system-ui;max-width:32rem;margin:3rem auto;padding:0 1rem">${text}`,
    { status, headers: { "content-type": "text/html; charset=utf-8" } });

export default {
  async fetch(req, env): Promise<Response> {
    const url = new URL(req.url);
    const cafe = env.CAFE.get(env.CAFE.idFromName("main"));

    if (url.pathname === "/webhook" && req.method === "POST") {
      if (!env.BOT_TOKEN || req.headers.get("x-telegram-bot-api-secret-token") !== (await webhookSecret(env.BOT_TOKEN)))
        return new Response("forbidden", { status: 403 });
      // Xatoda ham 200: aks holda Telegram bir xil xabarni qayta-qayta yuboraveradi.
      try { await cafe.handle((await req.json()) as Update); } catch (e) { console.error("webhook", e); }
      return new Response("ok");
    }
    if (url.pathname === "/setup" && req.method === "GET") {
      if (!env.BOT_TOKEN) return page("BOT_TOKEN hali kiritilmagan.", 503);
      try {
        const { username, hasOwner } = await cafe.setup(url.origin);
        return page(`✅ Bot ulandi: <a href="https://t.me/${username}">@${username}</a>${hasOwner ? "" : "<p>Endi egalik havolasini oching."}`);
      } catch (e) {
        console.error("setup", e);
        return page("❌ Telegram'ga ulanib bo'lmadi. BOT_TOKEN to'g'riligini tekshiring.", 502);
      }
    }
    return url.pathname === "/" ? page("Sezon cafe bot ishlayapti.") : new Response("not found", { status: 404 });
  },
} satisfies ExportedHandler<Env>;
