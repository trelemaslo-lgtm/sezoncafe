import { DurableObject } from "cloudflare:workers";
import { Bot, GrammyError } from "grammy";
import type { Update } from "grammy/types";
import { adminHandlers } from "./admin";
import { customerHandlers } from "./customer";
import { esc } from "./format";
import { Store } from "./store";
import { B, type Ctx, HTML, mainKeyboard } from "./ui";

type UserFromGetMe = Bot["botInfo"];

export interface Env {
  CAFE: DurableObjectNamespace<Cafe>;
  BOT_TOKEN: string;
  SETUP_CODE: string;
}

export const cleanToken = (t: string | undefined) => (t ?? "").trim();

export async function webhookSecret(token: string): Promise<string> {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${token}:webhook`));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function createBot(token: string, setupCode: string, store: Store, botInfo?: UserFromGetMe): Bot<Ctx> {
  const root = new Bot<Ctx>(token, { botInfo });
  root.catch((e) => { throw e.error; });

  root.use(async (ctx, next) => {
    if (!ctx.from || ctx.chat?.type !== "private") return;
    store.touchUser(ctx.from.id, [ctx.from.first_name, ctx.from.last_name].filter(Boolean).join(" ").slice(0, 60) || "Mijoz");
    try {
      await next();
    } catch (e) {
      console.error("update failed", ctx.update.update_id, e);
      ctx.toast ??= "Xatolik yuz berdi, qayta urinib ko'ring";
      if (ctx.message) await ctx.reply("Xatolik yuz berdi, qayta urinib ko'ring.").catch(() => {});
    } finally {
      if (ctx.callbackQuery) await ctx.answerCallbackQuery(ctx.toast ? { text: ctx.toast.slice(0, 200) } : undefined).catch(() => {});
    }
  });

  // Buyruq yoki asosiy menyu tugmasi har qanday boshlangan jarayonni to'xtatadi.
  const NAV = new Set<string>([B.menu, B.cart, B.book, B.mine, B.contact, B.admin]);
  root.on("message:text", (ctx, next) => {
    if (NAV.has(ctx.msg.text) || ctx.msg.text.startsWith("/")) store.setState(ctx.from.id, null);
    return next();
  });

  const start = async (ctx: Ctx, text?: string) => {
    await ctx.reply(text ?? `Assalomu alaykum! <b>${esc(store.settings().name)}</b> botiga xush kelibsiz.\n\nTaom buyurtma qiling yoki joy bron qiling 👇`,
      { ...HTML, reply_markup: mainKeyboard(store, ctx.from!.id) });
  };
  root.command("start", async (ctx) => {
    const arg = String(ctx.match ?? "");
    if (arg.startsWith("own_")) {
      const ok = !!setupCode && arg === `own_${setupCode}` && store.claimOwner(ctx.from!.id);
      return start(ctx, ok ? "👑 Siz endi bot egasisiz. Boshlash uchun «🛠 Admin» tugmasini bosing." : undefined);
    }
    if (arg.startsWith("inv_")) {
      const role = store.useInvite(ctx.from!.id, arg.slice(4));
      return start(ctx, role ? "✅ Siz endi adminsiz. «🛠 Admin» tugmasini bosing." : "Bu taklif havolasi eskirgan yoki ishlatilgan.");
    }
    return start(ctx);
  });

  const customer = customerHandlers(root, store);
  const admin = adminHandlers(root, store);

  root.hears(B.cancel, (ctx) => { store.setState(ctx.from!.id, null); return start(ctx, "Bekor qilindi."); });

  root.on("message", async (ctx) => {
    const s = store.state(ctx.from.id);
    if (s?.k === "order") await customer.onOrder(ctx, s);
    else if (s?.k === "book") await customer.onBook(ctx, s);
    else if (s?.k === "adm" && store.isAdmin(ctx.from.id)) await admin.onInput(ctx, s);
    else await start(ctx, "Quyidagi tugmalardan birini tanlang 👇");
  });
  return root;
}

/** Bitta restoran = bitta obyekt: ma'lumotlar bazasi va bot mantig'i shu yerda. */
export class Cafe extends DurableObject<Env> {
  store = new Store(this.ctx.storage);
  bot?: Bot<Ctx>;
  // Nusxalashda qo'shilib qolgan bo'sh joylar tokenni buzmasin.
  private token = cleanToken(this.env.BOT_TOKEN);

  private async ready(): Promise<Bot<Ctx>> {
    if (!this.bot) {
      const saved = await this.ctx.storage.get<{ token: string; me: UserFromGetMe }>("me");
      const hash = await webhookSecret(this.token);
      const bot = createBot(this.token, this.env.SETUP_CODE, this.store, saved?.token === hash ? saved.me : undefined);
      if (!bot.isInited()) {
        await bot.init();
        await this.ctx.storage.put("me", { token: hash, me: bot.botInfo });
      }
      this.bot ??= bot;
    }
    return this.bot;
  }

  async handle(update: Update) {
    await (await this.ready()).handleUpdate(update);
  }

  /** Telegram'ga webhook manzilini bildiradi. Qayta chaqirish xavfsiz. */
  async setup(origin: string): Promise<{ username: string; hasOwner: boolean } | { problem: "format" | "rejected" | "network" }> {
    if (!/^\d+:[\w-]{30,}$/.test(this.token)) return { problem: "format" };
    let bot: Bot<Ctx>;
    try {
      bot = await this.ready();
    } catch (e) {
      // Token hech qachon logga yozilmaydi, faqat Telegram javobi.
      const rejected = e instanceof GrammyError;
      console.error("getMe failed:", rejected ? `${e.error_code} ${e.description}` : e instanceof Error ? e.name : "unknown");
      return { problem: rejected ? "rejected" : "network" };
    }
    await bot.api.setWebhook(`${origin}/webhook`, {
      secret_token: await webhookSecret(this.token), allowed_updates: ["message", "callback_query"],
    });
    await bot.api.setMyCommands([{ command: "start", description: "Bosh menyu" }]);
    return { username: bot.botInfo.username ?? "", hasOwner: this.store.hasOwner() };
  }
}
