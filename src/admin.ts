import { type Api, type Bot, InlineKeyboard } from "grammy";
import { BOOKING_STATUS, bookingText, esc, money, orderStatus, orderText, parseMoney } from "./format";
import {
  type AdminState, type Booking, type BookingStatus, nextBookingStatuses, nextOrderStatuses, type Order, type OrderStatus,
  type SettingKey, type Store,
  VERIFY_ORDERS,
} from "./store";
import { DAY, dayStart, fmtDateTime, parseHHMM } from "./time";
import { B, type Ctx, HTML, mainKeyboard, notify, show } from "./ui";

export const ORDER_ACTION: Record<OrderStatus, string> = {
  new: "", accepted: "✅ Qabul qilish", cooking: "👨‍🍳 Tayyorlash", delivering: "🛵 Yo'lga chiqdi", ready: "🛍 Tayyor",
  done: "🏁 Yakunlash", rejected: "❌ Rad etish", cancelled: "🚫 Bekor qilish",
};
export const BOOKING_ACTION: Record<BookingStatus, string> = {
  new: "", confirmed: "✅ Tasdiqlash", rejected: "❌ Rad etish", done: "🏁 Keldi", no_show: "👻 Kelmadi", cancelled: "🚫 Bekor qilish",
};

export function orderAdminKeyboard(o: Order) {
  const kb = new InlineKeyboard();
  for (const s of nextOrderStatuses(o)) kb.text(ORDER_ACTION[s], `a:os:${o.id}:${s}`);
  return kb.row().text("📋 Buyurtmalar", "a:orders");
}
export function bookingAdminKeyboard(b: Booking) {
  const kb = new InlineKeyboard();
  for (const s of nextBookingStatuses(b.status)) kb.text(BOOKING_ACTION[s], s === "confirmed" ? `a:bc:${b.id}` : `a:bs:${b.id}:${s}`);
  return kb.row().text("📋 Bronlar", "a:bookings");
}

type Kind = "text" | "money" | "time" | "minutes";
export const SETTINGS: [SettingKey, string, Kind][] = [
  ["name", "Nomi", "text"], ["phone", "Telefon", "text"], ["address", "Manzil", "text"],
  ["open_time", "Ochilish", "time"], ["close_time", "Yopilish", "time"],
  ["delivery_fee", "Yetkazish narxi", "money"], ["free_from", "Bepul yetkazish (summadan)", "money"],
  ["min_order", "Eng kam buyurtma", "money"], ["booking_minutes", "Bron davomiyligi (daqiqa)", "minutes"], ["card", "Karta raqami", "text"],
];

/** Sozlama qiymatini tekshirib, saqlanadigan ko'rinishga keltiradi; noto'g'ri bo'lsa null. */
export function parseSetting(key: string, text: string): string | null {
  const kind = SETTINGS.find(([k]) => k === key)?.[2];
  switch (kind) {
    case "text": return text.length <= 200 ? text : null;
    case "money": return parseMoney(text)?.toString() ?? null;
    case "time": return parseHHMM(text);
    case "minutes": return /^\d{2,3}$/.test(text) && Number(text) >= 30 && Number(text) <= 600 ? String(Number(text)) : null;
    default: return null;
  }
}

const contactLine = (store: Store) => {
  const phone = store.settings().phone;
  return phone ? `\nSavollar uchun: ${esc(phone)}` : "";
};
const justVerified = (store: Store, o: Order) => {
  const u = o.status === "done" && store.customer(o.user_id);
  return !!u && u.done === VERIFY_ORDERS && !!u.verified;
};
/** Mijozga buyurtma holati haqida xabar. */
export const notifyOrder = (api: Api, store: Store, o: Order) =>
  notify(api, o.user_id, `Buyurtma №${o.id}: <b>${orderStatus(o)}</b>${o.status === "rejected" || o.status === "cancelled" ? contactLine(store) : ""}${o.status === "done" ? "\nIlovadagi «Buyurtma» bo'limida baholab qo'ysangiz, xursand bo'lamiz." : ""}${justVerified(store, o) ? `\n\n✅ Bu ${VERIFY_ORDERS}-buyurtmangiz: siz endi tasdiqlangan mijozsiz, ismingiz yonida galochka turadi.` : ""}`);
/** Mijozga bron holati haqida xabar (keldi/kelmadi haqida yozilmaydi). */
export async function notifyBooking(api: Api, store: Store, b: Booking) {
  if (b.status === "confirmed") await notify(api, b.user_id, `Broningiz tasdiqlandi, kutib qolamiz!\n\n${bookingText(b, false)}`);
  if (b.status === "rejected" || b.status === "cancelled")
    await notify(api, b.user_id, `Bron №${b.id} (${fmtDateTime(b.starts_at)}): <b>${BOOKING_STATUS[b.status]}</b>${contactLine(store)}`);
}

const welcomeAdmin = (api: Api, store: Store, id: number) =>
  api.sendMessage(id, "✅ Siz endi adminsiz. «🛠 Admin» tugmasini bosing yoki ilovadagi «Admin» bo'limini oching.", { reply_markup: mainKeyboard(store, id) }).catch((e) => console.error("welcome failed", id, String(e)));

/** Bot yoki ilovaga kirgan har bir odam: ism va username yangilanadi, username'iga berilgan adminlik ishga tushadi. */
export async function meet(api: Api, store: Store, u: { id: number; name: string; username?: string | null }) {
  store.touchUser(u.id, u.name, u.username);
  if (!store.useGrant(u.id)) return;
  await welcomeAdmin(api, store, u.id);
  for (const a of store.admins()) if (a.role === "owner") await notify(api, a.id, `✅ ${esc(u.name)} (@${esc(u.username ?? "")}) botga kirdi va admin bo'ldi.`);
}

/** "@ali", "ali" yoki "https://t.me/ali" -> "ali"; username bo'lmasa null. */
export function parseUsername(s: string): string | null {
  const m = /^(?:(?:https?:\/\/)?t\.me\/|@)?([a-z]\w{3,31})\/?$/i.exec(s.trim());
  return m && !/bot$/i.test(m[1]!) ? m[1]!.toLowerCase() : null;
}

/**
 * Username egasini admin qiladi. Bot username bo'yicha faqat o'ziga yozgan odamni taniydi (Telegram qoidasi),
 * qolganlar botga birinchi kirganda admin bo'ladi (waiting).
 */
export async function addAdmin(api: Api, store: Store, username: string): Promise<{ status: "added" | "already" | "waiting"; name: string }> {
  const u = store.userByUsername(username);
  if (u) {
    // Username shu orada boshqa odamga o'tgan bo'lishi mumkin, Telegram'dan hozirgisi so'raladi.
    const chat = await api.getChat(u.id).catch(() => null);
    if (chat?.username?.toLowerCase() === username) {
      if (store.isAdmin(u.id)) return { status: "already", name: u.name };
      store.makeAdmin(u.id);
      store.dropGrant(username);
      await welcomeAdmin(api, store, u.id);
      return { status: "added", name: u.name };
    }
    if (chat) store.touchUser(u.id, u.name, chat.username ?? null);
  }
  store.addGrant(username);
  return { status: "waiting", name: `@${username}` };
}

export function adminHandlers(bot: Bot<Ctx>, store: Store) {
  const api = bot.api;
  // Barcha "a:" tugmalari faqat adminlar uchun.
  const admin = bot.filter((ctx) => store.isAdmin(ctx.from?.id ?? 0));

  // --- Bosh sahifa ---
  const home = (ctx: Ctx) => {
    store.setState(ctx.from!.id, null);
    const s = store.settings();
    const kb = new InlineKeyboard()
      .text(`📋 Buyurtmalar (${store.activeOrders().length})`, "a:orders").text(`📅 Bronlar (${store.activeBookings().length})`, "a:bookings").row()
      .text("🍽 Menyu", "a:menu").text("🪑 Stollar", "a:tables").row()
      .text("📊 Hisobot", "a:stats").text("⚙️ Sozlamalar", "a:set").row()
      .text("👥 Adminlar", "a:admins").row()
      .text(`Buyurtma qabuli: ${s.orders_open === "1" ? "🟢 yoqilgan" : "🔴 o'chirilgan"}`, "a:toggle:orders_open").row()
      .text(`Bron qabuli: ${s.bookings_open === "1" ? "🟢 yoqilgan" : "🔴 o'chirilgan"}`, "a:toggle:bookings_open");
    return show(ctx, "🛠 <b>Admin boshqaruvi</b>", kb);
  };
  admin.hears(B.admin, home);
  admin.command("admin", home);
  admin.callbackQuery("a:home", home);
  admin.callbackQuery(/^a:toggle:(orders_open|bookings_open)$/, (ctx) => {
    const key = ctx.match[1] as SettingKey;
    store.setSetting(key, store.settings()[key] === "1" ? "0" : "1");
    return home(ctx);
  });

  // --- Buyurtmalar ---
  admin.callbackQuery("a:orders", (ctx) => {
    const kb = new InlineKeyboard();
    const list = store.activeOrders();
    for (const o of list) kb.text(`№${o.id} · ${orderStatus(o)} · ${money(o.total)}`, `a:o:${o.id}`).row();
    return show(ctx, list.length ? "📋 <b>Faol buyurtmalar</b>" : "📋 Faol buyurtma yo'q.", kb.text("🔄 Yangilash", "a:orders").text("⬅️ Admin", "a:home"));
  });
  const orderView = async (ctx: Ctx, id: number) => {
    const o = store.order(id);
    if (o) await show(ctx, orderText(o, true), orderAdminKeyboard(o));
  };
  admin.callbackQuery(/^a:o:(\d+)$/, (ctx) => orderView(ctx, Number(ctx.match[1])));
  admin.callbackQuery(/^a:os:(\d+):(\w+)$/, async (ctx) => {
    const id = Number(ctx.match[1]);
    const o = store.moveOrder(id, ctx.match[2] as OrderStatus);
    if (!o) ctx.toast = "Holat allaqachon o'zgargan";
    await orderView(ctx, id);
    if (o) await notifyOrder(api, store, o);
  });

  // --- Bronlar ---
  admin.callbackQuery("a:bookings", (ctx) => {
    const kb = new InlineKeyboard();
    const list = store.activeBookings();
    for (const b of list) kb.text(`${b.status === "new" ? "🆕" : "✅"} ${fmtDateTime(b.starts_at)} · ${b.guests} kishi · ${b.user_name}`, `a:b:${b.id}`).row();
    return show(ctx, list.length ? "📅 <b>Faol bronlar</b>" : "📅 Faol bron yo'q.", kb.text("🔄 Yangilash", "a:bookings").text("⬅️ Admin", "a:home"));
  });
  const bookingView = async (ctx: Ctx, id: number) => {
    const b = store.booking(id);
    if (b) await show(ctx, bookingText(b, true), bookingAdminKeyboard(b));
  };
  admin.callbackQuery(/^a:b:(\d+)$/, (ctx) => bookingView(ctx, Number(ctx.match[1])));
  // Tasdiqlashda admin bo'sh stolni tanlaydi.
  const pickTable = async (ctx: Ctx, id: number) => {
    const b = store.booking(id);
    if (!b) return;
    const kb = new InlineKeyboard();
    const free = store.freeTables(b);
    for (const t of free) kb.text(`🪑 ${t.name} (${t.seats} o'rin)`, `a:bt:${id}:${t.id}`).row();
    kb.text("Stolsiz tasdiqlash", `a:bt:${id}:0`).row().text("⬅️ Orqaga", `a:b:${id}`);
    await show(ctx, `${bookingText(b, true)}\n\n${free.length ? "Stolni tanlang:" : "⚠️ Bu vaqtga mos bo'sh stol yo'q."}`, kb);
  };
  admin.callbackQuery(/^a:bc:(\d+)$/, (ctx) => pickTable(ctx, Number(ctx.match[1])));
  admin.callbackQuery(/^a:bt:(\d+):(\d+)$/, async (ctx) => {
    const id = Number(ctx.match[1]);
    const b = store.confirmBooking(id, Number(ctx.match[2]) || null);
    if (b === "taken") { ctx.toast = "Bu stol band bo'lib qoldi, boshqasini tanlang"; return pickTable(ctx, id); }
    if (!b) ctx.toast = "Holat allaqachon o'zgargan";
    await bookingView(ctx, id);
    if (b) await notifyBooking(api, store, b);
  });
  admin.callbackQuery(/^a:bs:(\d+):(done|no_show|rejected|cancelled)$/, async (ctx) => {
    const id = Number(ctx.match[1]);
    const b = store.moveBooking(id, ctx.match[2] as "done" | "no_show" | "rejected" | "cancelled");
    if (!b) ctx.toast = "Holat allaqachon o'zgargan";
    await bookingView(ctx, id);
    if (b) await notifyBooking(api, store, b);
  });

  // --- Menyu ---
  const ask = async (ctx: Ctx, s: Omit<AdminState, "k">, prompt: string) => {
    store.setState(ctx.from!.id, { k: "adm", ...s });
    await ctx.reply(`${prompt}\n\nBekor qilish: /admin`, HTML);
  };
  const menuView = (ctx: Ctx) => {
    const kb = new InlineKeyboard();
    for (const c of store.categories(false)) kb.text(`${c.visible ? "" : "🙈 "}${c.name}`, `a:cat:${c.id}`).row();
    return show(ctx, "🍽 <b>Menyu bo'limlari</b>", kb.text("➕ Bo'lim qo'shish", "a:catadd").row().text("⬅️ Admin", "a:home"));
  };
  const catView = async (ctx: Ctx, id: number) => {
    const c = store.category(id);
    if (!c) return menuView(ctx);
    const kb = new InlineKeyboard();
    for (const i of store.items(id, false)) kb.text(`${i.available ? "" : "⛔️ "}${i.name} · ${money(i.price)}`, `a:item:${i.id}`).row();
    kb.text("➕ Taom qo'shish", `a:itemadd:${id}`).row()
      .text("✏️ Nomi", `a:catname:${id}`).text(c.visible ? "🙈 Yashirish" : "👁 Ko'rsatish", `a:cattoggle:${id}`).text("🗑 O'chirish", `a:catdel:${id}`).row()
      .text("⬅️ Bo'limlar", "a:menu");
    await show(ctx, `<b>${esc(c.name)}</b>${c.visible ? "" : " (yashirilgan)"}`, kb);
  };
  const itemView = async (ctx: Ctx, id: number) => {
    const i = store.item(id);
    if (!i) return menuView(ctx);
    const kb = new InlineKeyboard()
      .text("✏️ Nomi", `a:ie:${id}:name`).text("💰 Narxi", `a:ie:${id}:price`).row()
      .text("📝 Tavsifi", `a:ie:${id}:description`).text("🖼 Rasmi", `a:ie:${id}:photo`).row()
      .text(i.available ? "⛔️ Tugadi (stop)" : "✅ Sotuvga qaytarish", `a:itoggle:${id}`).text("🗑 O'chirish", `a:idel:${id}`).row()
      .text("⬅️ Orqaga", `a:cat:${i.category_id}`);
    await show(ctx, [
      `<b>${esc(i.name)}</b>`, money(i.price), i.available ? "✅ Sotuvda" : "⛔️ Stop-listda",
      `📝 ${i.description ? esc(i.description) : "tavsif yo'q"}`, `🖼 ${i.photo ? "rasm bor" : "rasm yo'q"}`,
    ].join("\n"), kb);
  };
  const confirmDelete = (ctx: Ctx, what: string, yes: string, no: string) =>
    show(ctx, `🗑 ${what} o'chirilsinmi? Buni qaytarib bo'lmaydi.`, new InlineKeyboard().text("Ha, o'chirish", yes).text("Yo'q", no));

  admin.callbackQuery("a:menu", menuView);
  admin.callbackQuery("a:catadd", (ctx) => ask(ctx, { field: "catadd" }, "Yangi bo'lim nomini yozing (masalan, Salatlar):"));
  admin.callbackQuery(/^a:cat:(\d+)$/, (ctx) => catView(ctx, Number(ctx.match[1])));
  admin.callbackQuery(/^a:catname:(\d+)$/, (ctx) => ask(ctx, { field: "catname", id: Number(ctx.match[1]) }, "Bo'limning yangi nomini yozing:"));
  admin.callbackQuery(/^a:cattoggle:(\d+)$/, (ctx) => { store.toggleCategory(Number(ctx.match[1])); return catView(ctx, Number(ctx.match[1])); });
  admin.callbackQuery(/^a:catdel:(\d+)$/, async (ctx) => {
    const c = store.category(Number(ctx.match[1]));
    if (c) await confirmDelete(ctx, `«${esc(c.name)}» bo'limi va undagi ${store.items(c.id, false).length} ta taom`, `a:catdel!:${c.id}`, `a:cat:${c.id}`);
  });
  admin.callbackQuery(/^a:catdel!:(\d+)$/, (ctx) => { store.deleteCategory(Number(ctx.match[1])); return menuView(ctx); });

  admin.callbackQuery(/^a:itemadd:(\d+)$/, (ctx) => ask(ctx, { field: "itemadd", id: Number(ctx.match[1]) }, "Taom nomini yozing:"));
  admin.callbackQuery(/^a:item:(\d+)$/, (ctx) => itemView(ctx, Number(ctx.match[1])));
  admin.callbackQuery(/^a:itoggle:(\d+)$/, (ctx) => { store.toggleItem(Number(ctx.match[1])); return itemView(ctx, Number(ctx.match[1])); });
  admin.callbackQuery(/^a:ie:(\d+):(name|price|description|photo)$/, (ctx) => {
    const prompts = {
      name: "Yangi nomini yozing:", price: "Yangi narxini yozing (masalan, 25000):",
      description: "Tavsifini yozing (o'chirish uchun «-»):", photo: "Taom rasmini yuboring (o'chirish uchun «-»):",
    };
    const f = ctx.match[2] as keyof typeof prompts;
    return ask(ctx, { field: `item.${f}`, id: Number(ctx.match[1]) }, prompts[f]);
  });
  admin.callbackQuery(/^a:idel:(\d+)$/, async (ctx) => {
    const i = store.item(Number(ctx.match[1]));
    if (i) await confirmDelete(ctx, `«${esc(i.name)}»`, `a:idel!:${i.id}`, `a:item:${i.id}`);
  });
  admin.callbackQuery(/^a:idel!:(\d+)$/, async (ctx) => {
    const i = store.item(Number(ctx.match[1]));
    if (!i) return menuView(ctx);
    store.deleteItem(i.id);
    return catView(ctx, i.category_id);
  });

  // --- Stollar ---
  const tablesView = (ctx: Ctx) => {
    const kb = new InlineKeyboard();
    const list = store.tables();
    for (const t of list) kb.text(`🗑 ${t.name} (${t.seats} o'rin)`, `a:tdel:${t.id}`).row();
    return show(ctx, `🪑 <b>Stollar</b>\n${list.length ? "O'chirish uchun stolni bosing." : "Hali stol qo'shilmagan."}`,
      kb.text("➕ Stol qo'shish", "a:tadd").row().text("⬅️ Admin", "a:home"));
  };
  admin.callbackQuery("a:tables", tablesView);
  admin.callbackQuery("a:tadd", (ctx) => ask(ctx, { field: "tableadd" }, "Stol nomi va o'rin sonini vergul bilan yozing (masalan, <code>Stol 1, 4</code>):"));
  admin.callbackQuery(/^a:tdel:(\d+)$/, async (ctx) => {
    const t = store.table(Number(ctx.match[1]));
    if (t) await confirmDelete(ctx, `«${esc(t.name)}»`, `a:tdel!:${t.id}`, "a:tables");
  });
  admin.callbackQuery(/^a:tdel!:(\d+)$/, (ctx) => {
    if (!store.deleteTable(Number(ctx.match[1]))) ctx.toast = "Bu stolda kelgusi bron bor, avval uni yoping";
    return tablesView(ctx);
  });

  // --- Sozlamalar ---
  const settingsView = (ctx: Ctx) => {
    const s = store.settings();
    const kb = new InlineKeyboard();
    const val = (k: SettingKey, kind: Kind) => (kind === "money" ? (k === "free_from" && s[k] === "0" ? "o'chirilgan" : money(Number(s[k]))) : s[k] || "—");
    SETTINGS.forEach(([k, label], i) => { if (i && i % 2 === 0) kb.row(); kb.text(`✏️ ${label}`, `a:se:${k}`); });
    return show(ctx, `⚙️ <b>Sozlamalar</b>\n\n${SETTINGS.map(([k, l, kind]) => `${l}: <b>${esc(val(k, kind))}</b>`).join("\n")}`,
      kb.row().text("⬅️ Admin", "a:home"));
  };
  admin.callbackQuery("a:set", settingsView);
  admin.callbackQuery(/^a:se:(\w+)$/, async (ctx) => {
    const def = SETTINGS.find(([k]) => k === ctx.match[1]);
    if (!def) return;
    const hint = { text: "", money: " (so'mda, 0 = yo'q)", time: " (masalan, 10:00)", minutes: " (30–600)" }[def[2]];
    await ask(ctx, { field: `set.${def[0]}` }, `${def[1]}: yangi qiymatni yozing${hint}:`);
  });

  // --- Hisobot ---
  admin.callbackQuery("a:stats", (ctx) => {
    const today = dayStart(store.clock());
    const block = (title: string, from: number) => {
      const s = store.stats(from);
      return `<b>${title}</b>\nBuyurtmalar: ${s.total} (yakunlangan ${s.done}, bekor/rad ${s.lost})\nTushum: ${money(s.revenue)}\nBronlar: ${s.bookings}`;
    };
    const top = store.stats(today - 29 * DAY).top;
    return show(ctx, ["📊 <b>Hisobot</b>", block("Bugun", today), block("7 kun", today - 6 * DAY), block("30 kun", today - 29 * DAY),
      top.length ? `<b>Eng ko'p sotilgan (30 kun)</b>\n${top.map((t, i) => `${i + 1}. ${esc(t.name)} — ${t.qty} ta`).join("\n")}` : "",
    ].filter(Boolean).join("\n\n"), new InlineKeyboard().text("🔄 Yangilash", "a:stats").text("⬅️ Admin", "a:home"));
  });

  // --- Adminlar (qo'shish va olib tashlash faqat egasi uchun) ---
  const adminsView = (ctx: Ctx) => {
    const kb = new InlineKeyboard();
    const owner = store.role(ctx.from!.id) === "owner";
    const list = store.admins();
    if (owner) {
      for (const a of list) if (a.role !== "owner") kb.text(`🗑 ${a.name}`, `a:adel:${a.id}`).row();
      for (const g of store.grants()) kb.text(`🗑 @${g.username} (kutilmoqda)`, `a:agr:${g.username}`).row();
      kb.text("➕ Username orqali qo'shish", "a:auser").row().text("🔗 Taklif havolasi", "a:ainv").row();
    }
    return show(ctx, `👥 <b>Adminlar</b>\n\n${list.map((a) => `${a.role === "owner" ? "👑" : "•"} ${esc(a.name)}${a.username ? ` (@${esc(a.username)})` : ""}`).join("\n")}`, kb.text("⬅️ Admin", "a:home"));
  };
  const owner = admin.filter((ctx) => store.role(ctx.from!.id) === "owner");
  admin.callbackQuery("a:admins", adminsView);
  owner.callbackQuery("a:auser", (ctx) => ask(ctx, { field: "adminadd" }, "Yangi adminning username'ini yozing, masalan @ali_valiyev:"));
  owner.callbackQuery(/^a:agr:(\w+)$/, (ctx) => { store.dropGrant(ctx.match[1]!); return adminsView(ctx); });
  owner.callbackQuery("a:ainv", async (ctx) => {
    await ctx.reply(`Bu havolani yangi adminga yuboring. U 24 soat ichida bir marta ishlaydi:\nhttps://t.me/${ctx.me.username}?start=inv_${store.createInvite("admin")}`);
  });
  owner.callbackQuery(/^a:adel:(\d+)$/, async (ctx) => {
    const a = store.admins().find((x) => x.id === Number(ctx.match[1]));
    if (a) await show(ctx, `«${esc(a.name)}» adminlikdan olinsinmi?`, new InlineKeyboard().text("Ha", `a:adel!:${a.id}`).text("Yo'q", "a:admins"));
  });
  owner.callbackQuery(/^a:adel!:(\d+)$/, (ctx) => { store.removeStaff(Number(ctx.match[1])); return adminsView(ctx); });

  // --- Admin yozgan matn yoki rasm ---
  async function onInput(ctx: Ctx, s: AdminState) {
    const user = ctx.from!.id;
    const text = ctx.message!.text?.trim() ?? "";
    const id = s.id ?? 0;
    const bad = (why: string) => ctx.reply(`${why}\n\nBekor qilish: /admin`);
    const name = text.replace(/\s+/g, " ");
    const done = () => store.setState(user, null);
    const badName = !name || name.length > 60;
    const NAME = "Nom 1–60 belgi bo'lsin, qaytadan yozing:";

    if (s.field.startsWith("set.")) {
      const key = s.field.slice(4);
      const v = text ? parseSetting(key, text) : null;
      if (v === null) return bad("Qiymat noto'g'ri, qaytadan yozing:");
      store.setSetting(key as SettingKey, v);
      done();
      return settingsView(ctx);
    }
    switch (s.field) {
      case "catadd": {
        if (badName) return bad(NAME);
        const c = store.addCategory(name);
        done();
        return catView(ctx, c.id);
      }
      case "catname":
        if (badName) return bad(NAME);
        store.renameCategory(id, name);
        done();
        return catView(ctx, id);
      case "itemadd":
        if (badName) return bad(NAME);
        return ask(ctx, { field: "itemprice", id, name }, `«${esc(name)}» narxini yozing (masalan, 25000):`);
      case "itemprice": {
        const price = parseMoney(text);
        if (!price) return bad("Narx noto'g'ri, faqat raqam yozing:");
        done();
        if (!store.category(id)) return menuView(ctx);
        return itemView(ctx, store.addItem(id, s.name!, price).id);
      }
      case "item.name":
        if (badName) return bad(NAME);
        store.updateItem(id, "name", name);
        break;
      case "item.price": {
        const price = parseMoney(text);
        if (!price) return bad("Narx noto'g'ri, faqat raqam yozing:");
        store.updateItem(id, "price", price);
        break;
      }
      case "item.description":
        if (!text || text.length > 700) return bad("Tavsif 1–700 belgi bo'lsin:");
        store.updateItem(id, "description", text === "-" ? "" : text);
        break;
      case "item.photo": {
        const photo = ctx.message!.photo?.at(-1)?.file_id;
        if (!photo && text !== "-") return bad("Rasm yuboring (fayl emas, rasm sifatida):");
        store.updateItem(id, "photo", photo ?? null);
        break;
      }
      case "adminadd": {
        if (store.role(user) !== "owner") break;
        const u = parseUsername(text);
        if (!u) return bad("Username noto'g'ri, qaytadan yozing, masalan @ali_valiyev:");
        const r = await addAdmin(api, store, u);
        done();
        await ctx.reply(r.status === "waiting" ? `Bot @${u} ni hali tanimaydi. U @${ctx.me.username} botini ochishi bilan admin bo'ladi, 7 kun ichida.`
          : r.status === "already" ? `${r.name} allaqachon admin.` : `✅ ${r.name} endi admin.`);
        return adminsView(ctx);
      }
      case "tableadd": {
        const m = /^(.{1,60}?)\s*,\s*(\d{1,3})$/.exec(name);
        if (!m || Number(m[2]) < 1) return bad("Namuna: Stol 1, 4");
        store.addTable(m[1]!, Number(m[2]));
        done();
        return tablesView(ctx);
      }
    }
    done();
    return itemView(ctx, id);
  }

  return { onInput, home, welcome: (ctx: Ctx, text: string) => ctx.reply(text, { ...HTML, reply_markup: mainKeyboard(store, ctx.from!.id) }) };
}
