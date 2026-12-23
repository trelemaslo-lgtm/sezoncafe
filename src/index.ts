import type { Update } from "grammy/types";
import { cleanToken, type Env, webhookSecret } from "./cafe";

export { Cafe } from "./cafe";

const page = (text: string, status = 200) =>
  new Response(`<!doctype html><html lang="uz"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Sezon cafe bot</title><body style="font:18px/1.5 system-ui;max-width:32rem;margin:3rem auto;padding:0 1rem">${text}`,
    { status, headers: { "content-type": "text/html; charset=utf-8" } });

const PROBLEM = {
  format: "❌ BOT_TOKEN tokenga o'xshamaydi. U raqamlar, ikki nuqta va uzun harf-raqam qatoridan iborat bo'lishi kerak: <code>123456789:AA...</code>",
  rejected: "❌ Telegram bu tokenni qabul qilmadi. @BotFather'dan tokenni qayta nusxalab, BOT_TOKEN qiymatini yangilang.",
  network: "❌ Telegram'ga ulanib bo'lmadi. Birozdan keyin qayta urinib ko'ring.",
};

export default {
  async fetch(req, env): Promise<Response> {
    const url = new URL(req.url);
    const cafe = env.CAFE.get(env.CAFE.idFromName("main"));

    if (url.pathname === "/webhook" && req.method === "POST") {
      const token = cleanToken(env.BOT_TOKEN);
      if (!token || req.headers.get("x-telegram-bot-api-secret-token") !== (await webhookSecret(token)))
        return new Response("forbidden", { status: 403 });
      // Xatoda ham 200: aks holda Telegram bir xil xabarni qayta-qayta yuboraveradi.
      try { await cafe.handle((await req.json()) as Update); } catch (e) { console.error("webhook", e); }
      return new Response("ok");
    }
    if (url.pathname === "/setup" && req.method === "GET") {
      if (!env.BOT_TOKEN) return page("BOT_TOKEN hali kiritilmagan.", 503);
      try {
        const r = await cafe.setup(url.origin);
        if ("problem" in r) return page(PROBLEM[r.problem], 502);
        const { username, hasOwner } = r;
        return page(`✅ Bot ulandi: <a href="https://t.me/${username}">@${username}</a>${hasOwner ? "" : "<p>Endi egalik havolasini oching."}`);
      } catch (e) {
        console.error("setup", e);
        return page("❌ Kutilmagan xatolik. Birozdan keyin qayta urinib ko'ring.", 502);
      }
    }
    return url.pathname === "/" ? page("Sezon cafe bot ishlayapti.") : new Response("not found", { status: 404 });
  },
} satisfies ExportedHandler<Env>;
