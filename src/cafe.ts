import { DurableObject } from "cloudflare:workers";
import { type Api, Bot, GrammyError, InlineKeyboard } from "grammy";
import type { Update } from "grammy/types";
import { adminHandlers, meet } from "./admin";
import { customerSays } from "./chat";
import { ApiError, createApi, verifyInitData } from "./api";
import { customerHandlers } from "./customer";
import { bookingText, esc, parsePhone } from "./format";
import { Store } from "./store";
import { B, type Ctx, HTML, mainKeyboard, notify } from "./ui";

type UserFromGetMe = Bot["botInfo"];

export interface Env {
  CAFE: DurableObjectNamespace<Cafe>;
  BOT_TOKEN: string;
  SETUP_CODE: string;
  /** Bot egasining Telegram raqamli ID'si (ixtiyoriy, SETUP_CODE havolasi o'rniga). */
  OWNER_ID?: string;
  /** Mini App manzili, masalan https://sezoncafe-bot.example.workers.dev/app/ */
  APP_URL: string;
}

export const cleanToken = (t: string | undefined) => (t ?? "").trim();

export async function webhookSecret(token: string): Promise<string> {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${token}:webhook`));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function createBot(token: string, setupCode: string, appUrl: string, store: Store, botInfo?: UserFromGetMe): Bot<Ctx> {
  const root = new Bot<Ctx>(token, { botInfo });
  root.catch((e) => { throw e.error; });

  root.use(async (ctx, next) => {
    if (!ctx.from || ctx.chat?.type !== "private") return;
    await meet(ctx.api, store, { id: ctx.from.id, name: [ctx.from.first_name, ctx.from.last_name].filter(Boolean).join(" ").slice(0, 60) || "Mijoz", username: ctx.from.username ?? null });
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
    // Pastdagi klaviaturadan ochilgan ilova initData olmaydi, shuning uchun tugma xabar ichida.
    if (!text || store.isAdmin(ctx.from!.id))
      await ctx.reply("Menyu, savat va bron bitta ilovada:", { reply_markup: new InlineKeyboard().webApp("📱 Ilovani ochish", appUrl) });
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
    // Stoldagi QR kod: ilova shu stol bilan ochiladi.
    const table = arg.startsWith("t_") ? store.tableByToken(arg.slice(2)) : undefined;
    if (table) {
      await ctx.reply(`🍽 <b>${esc(table.name)}</b>\n\nMenyuni oching va buyurtma bering, taomni stolingizga olib kelamiz.`,
        { ...HTML, reply_markup: new InlineKeyboard().webApp("📱 Menyuni ochish", `${appUrl}?table=${table.token}`) });
      return;
    }
    return start(ctx);
  });

  const customer = customerHandlers(root, store);
  const admin = adminHandlers(root, store);

  root.hears(B.cancel, (ctx) => { store.setState(ctx.from!.id, null); return start(ctx, "Bekor qilindi."); });

  root.on("message", async (ctx) => {
    const s = store.state(ctx.from.id);
    // Mini App'dagi «raqamni yuborish» kontaktni shu chatga yuboradi.
    const contact = ctx.message.contact;
    if (contact?.user_id === ctx.from.id) {
      const phone = parsePhone(contact.phone_number);
      if (phone) store.setPhone(ctx.from.id, phone);
      if (!s) return;
    }
    if (s?.k === "order") await customer.onOrder(ctx, s);
    else if (s?.k === "book") await customer.onBook(ctx, s);
    else if (s?.k === "adm" && store.isAdmin(ctx.from.id)) await admin.onInput(ctx, s);
    else if (ctx.message.text && !ctx.message.text.startsWith("/") && !store.isAdmin(ctx.from.id))
      // Mijoz bot chatiga shunchaki yozsa ham, xabari kafega yetadi.
      await ctx.reply(await customerSays(ctx.api, store, appUrl, ctx.from.id, ctx.message.text.slice(0, 1000), null)
        ? "✅ Xabaringiz kafega yuborildi. Javob shu yerga va ilovadagi «Chat» bo'limiga keladi." : "Juda ko'p xabar yozdingiz. Birozdan keyin davom eting.");
    else await start(ctx, "Quyidagi tugmalardan birini tanlang 👇");
  });
  return root;
}

/** Hali egasi yo'q bo'lsa, OWNER_ID ni egasi qiladi. */
export function seedOwner(store: Store, ownerId: string | undefined) {
  const id = Number(ownerId?.trim());
  if (!Number.isSafeInteger(id) || id <= 0 || store.hasOwner()) return;
  if (!store.user(id)) store.touchUser(id, "Bot egasi");
  store.claimOwner(id);
}

/** Eskirgan post va istoriyalarni o'chirish, bron eslatmalari va ommaviy xabarning navbatdagi bo'lagi. */
export async function runJobs(api: Api, store: Store) {
  store.purgePosts();
  store.purgeStories();
  for (const b of store.takeReminders()) await notify(api, b.user_id, `⏰ Eslatma: bugun broningiz bor.\n\n${bookingText(b, false)}`);
  const part = store.takeBroadcast(20);
  if (!part) return;
  const ok = await Promise.all(part.users.map((u) => notify(api, u, esc(part.text))));
  store.broadcastSent(part.id, ok.filter(Boolean).length);
}

/** Bitta restoran = bitta obyekt: ma'lumotlar bazasi va bot mantig'i shu yerda. */
export class Cafe extends DurableObject<Env> {
  store = new Store(this.ctx.storage);
  bot?: Bot<Ctx>;
  // Nusxalashda qo'shilib qolgan bo'sh joylar tokenni buzmasin.
  private token = cleanToken(this.env.BOT_TOKEN);

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    seedOwner(this.store, env.OWNER_ID);
  }

  private async ready(): Promise<Bot<Ctx>> {
    if (!this.bot) {
      const saved = await this.ctx.storage.get<{ token: string; me: UserFromGetMe }>("me");
      const hash = await webhookSecret(this.token);
      const bot = createBot(this.token, this.env.SETUP_CODE, this.env.APP_URL, this.store, saved?.token === hash ? saved.me : undefined);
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
    await this.schedule();
  }

  private async schedule() {
    const t = this.store.nextJob();
    if (t === null) return;
    const cur = await this.ctx.storage.getAlarm();
    if (cur === null || cur > t) await this.ctx.storage.setAlarm(t);
  }

  async alarm() {
    await runJobs((await this.ready()).api, this.store);
    await this.schedule();
  }

  /** Mini App so'rovi. Xato matni foydalanuvchiga ko'rsatiladi. */
  async api(initData: string, method: string, args: Record<string, unknown> | Uint8Array): Promise<{ status: number; body: string }> {
    const fail = (status: number, error: string) => ({ status, body: JSON.stringify({ error }) });
    const user = await verifyInitData(initData, this.token, Date.now());
    if (!user) return fail(401, "Seans tugadi. Ilovani yopib, botdan qayta oching.");
    try {
      const api = createApi(this.store, (await this.ready()).api, this.env.APP_URL);
      const data = args instanceof Uint8Array ? await api.upload(user.id, method, args) : await api.call(user, method, args);
      await this.schedule();
      return { status: 200, body: JSON.stringify({ data: data ?? null }) };
    } catch (e) {
      if (e instanceof ApiError) return fail(e.status, e.message);
      console.error("api failed", method, e);
      return fail(500, "Xatolik yuz berdi, qayta urinib ko'ring.");
    }
  }

  /** Taom, post yoki istoriya rasmini Telegram'dan oladi. Manzilda token bor, shuning uchun mijozga faqat baytlar beriladi. */
  async photo(kind: string, of: number): Promise<ArrayBuffer | null> {
    const id = (kind === "postphoto" ? this.store.post(of) : kind === "story" ? this.store.story(of) : this.store.item(of))?.photo;
    if (!id) return null;
    const f = await (await this.ready()).api.getFile(id);
    const r = await fetch(`https://api.telegram.org/file/bot${this.token}/${f.file_path}`);
    return r.ok ? r.arrayBuffer() : null;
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
    await bot.api.setChatMenuButton({ menu_button: { type: "web_app", text: "Ilova", web_app: { url: this.env.APP_URL } } });
    return { username: bot.botInfo.username ?? "", hasOwner: this.store.hasOwner() };
  }
}
