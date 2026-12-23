import { type Bot, InlineKeyboard, Keyboard } from "grammy";
import { orderAdminKeyboard, bookingAdminKeyboard } from "./admin";
import { bookingText, esc, linesText, money, orderText, parsePhone, PAY, receiptText } from "./format";
import type { BookState, OrderState, OrderType, Store } from "./store";
import { dayLabel, fmtDateTime, fmtTime } from "./time";
import { B, type Ctx, HTML, mainKeyboard, notifyAdmins, show } from "./ui";

export const MAX_GUESTS = 50;

/** Buyurtma berib bo'lmasa sababini qaytaradi. */
export const orderProblem = (store: Store, user: number, type: OrderType = "pickup"): string | null => {
  const s = store.settings();
  const block = store.orderBlock();
  if (block === "off") return "Hozircha buyurtma qabul qilmayapmiz. Birozdan keyin urinib ko'ring.";
  if (block === "closed") return `Hozir yopiqmiz. Ish vaqti: ${s.open_time}–${s.close_time}.`;
  const lines = store.cart(user);
  if (!lines.length) return "Savat bo'sh.";
  const min = type === "table" ? 0 : Number(s.min_order);
  const { sum } = store.totals(lines, "pickup");
  return sum < min ? `Eng kam buyurtma: ${money(min)}. Sizda: ${money(sum)}.` : null;
};

const withCancel = (k: Keyboard) => k.row().text(B.cancel).resized();

export function customerHandlers(bot: Bot<Ctx>, store: Store) {
  const api = bot.api;

  // --- Menyu ---
  const categoriesView = () => {
    const kb = new InlineKeyboard();
    store.categories(true).forEach((c, i) => { if (i && i % 2 === 0) kb.row(); kb.text(c.name, `c:cat:${c.id}`); });
    return kb;
  };
  const sendMenu = (ctx: Ctx) => {
    const kb = categoriesView();
    return show(ctx, kb.inline_keyboard.flat().length ? "🍽 <b>Menyu</b>\nBo'limni tanlang:" : "Menyu hozircha bo'sh. Tez orada to'ldiramiz!", kb);
  };
  bot.hears(B.menu, sendMenu);
  bot.callbackQuery("c:menu", sendMenu);

  bot.callbackQuery(/^c:cat:(\d+)$/, async (ctx) => {
    const cat = store.category(Number(ctx.match[1]));
    if (!cat?.visible) { ctx.toast = "Bu bo'lim hozir mavjud emas"; return sendMenu(ctx); }
    const kb = new InlineKeyboard();
    for (const i of store.items(cat.id, true)) kb.text(`${i.name} · ${money(i.price)}`, `c:item:${i.id}`).row();
    kb.text("⬅️ Bo'limlar", "c:menu").text(B.cart, "c:cart");
    await show(ctx, `<b>${esc(cat.name)}</b>\nTaomni tanlang:`, kb);
  });

  const itemKeyboard = (user: number, item: number, cat: number) => {
    const qty = store.cart(user).find((l) => l.item_id === item && !l.opts)?.qty ?? 0;
    const kb = new InlineKeyboard();
    if (qty) kb.text("➖", `c:sub:${item}`).text(`${qty} ta`, "c:noop").text("➕", `c:add:${item}`);
    else kb.text("🛒 Savatga qo'shish", `c:add:${item}`);
    return kb.row().text("⬅️ Orqaga", `c:cat:${cat}`).text(B.cart, "c:cart");
  };
  bot.callbackQuery(/^c:item:(\d+)$/, async (ctx) => {
    const i = store.orderable(Number(ctx.match[1]));
    if (!i) { ctx.toast = "Bu taom hozir mavjud emas"; return; }
    const text = [`<b>${esc(i.name)}</b>`, i.description && esc(i.description), store.partsText(i) && `Tarkibi: ${esc(store.partsText(i))}`, money(i.price),
      i.options !== "[]" && "Porsiya va qo'shimchalarni ilovada tanlaysiz."].filter(Boolean).join("\n\n");
    const kb = itemKeyboard(ctx.from.id, i.id, i.category_id);
    if (i.photo) await ctx.replyWithPhoto(i.photo, { caption: text, parse_mode: "HTML", reply_markup: kb });
    else await show(ctx, text, kb);
  });
  bot.callbackQuery(/^c:(add|sub):(\d+)$/, async (ctx) => {
    const id = Number(ctx.match[2]);
    const item = store.orderable(id);
    if (!item) { ctx.toast = "Bu taom hozir mavjud emas"; return; }
    const qty = store.changeCart(ctx.from.id, id, ctx.match[1] === "add" ? 1 : -1);
    ctx.toast = qty ? `Savatda: ${qty} ta` : "Savatdan olindi";
    await ctx.editMessageReplyMarkup({ reply_markup: itemKeyboard(ctx.from.id, id, item.category_id) }).catch(() => {});
  });
  bot.callbackQuery("c:noop", () => {});

  // --- Savat ---
  const sendCart = (ctx: Ctx) => {
    const lines = store.cart(ctx.from!.id);
    if (!lines.length) return show(ctx, "🛒 Savat bo'sh.", new InlineKeyboard().text(B.menu, "c:menu"));
    const kb = new InlineKeyboard();
    for (const l of lines) {
      const id = l.opts ? `${l.item_id}:${l.opts}` : l.item_id;
      kb.text("➖", `c:csub:${id}`).text(`${l.name} × ${l.qty}`, "c:noop").text("➕", `c:cadd:${id}`).row();
    }
    kb.text("🗑 Tozalash", "c:clear").text(B.menu, "c:menu").row().text("✅ Buyurtma berish", "c:checkout");
    return show(ctx, `🛒 <b>Savat</b>\n\n${linesText(lines)}\n\n<b>Taomlar: ${money(store.totals(lines, "pickup").sum)}</b>`, kb);
  };
  bot.hears(B.cart, sendCart);
  bot.callbackQuery("c:cart", sendCart);
  bot.callbackQuery(/^c:c(add|sub):(\d+)(?::([\d.]+))?$/, (ctx) => {
    store.changeCart(ctx.from.id, Number(ctx.match[2]), ctx.match[1] === "add" ? 1 : -1, ctx.match[3]);
    return sendCart(ctx);
  });
  bot.callbackQuery("c:clear", (ctx) => { store.clearCart(ctx.from.id); return sendCart(ctx); });

  // --- Buyurtma berish ---
  bot.callbackQuery("c:checkout", async (ctx) => {
    const problem = orderProblem(store, ctx.from.id);
    if (problem) return void (await ctx.reply(problem));
    await askOrder(ctx, { k: "order", step: "type" });
  });

  const phoneKeyboard = (user: number) => {
    const k = new Keyboard().requestContact(B.sharePhone);
    const saved = store.user(user)?.phone;
    if (saved) k.row().text(saved);
    return withCancel(k);
  };
  const PHONE_PROMPT = "📱 Telefon raqamingizni yuboring yoki yozing (masalan, 90 123 45 67):";
  const COMMENT_KB = () => withCancel(new Keyboard().text(B.skip));

  /** Holatni saqlaydi va shu qadam savolini beradi. */
  async function askOrder(ctx: Ctx, s: OrderState) {
    const user = ctx.from!.id;
    if (s.step === "confirm") s.total = store.totals(store.cart(user), s.type!).total;
    store.setState(user, s);
    const say = (text: string, k: Keyboard) => ctx.reply(text, { ...HTML, reply_markup: k });
    switch (s.step) {
      case "type": return say("Qanday olasiz?", withCancel(new Keyboard().text(B.delivery).text(B.pickup)));
      case "phone": return say(PHONE_PROMPT, phoneKeyboard(user));
      case "address": return say("📍 Joylashuvni yuboring yoki manzilni yozing:", withCancel(new Keyboard().requestLocation(B.shareLocation)));
      case "comment": return say(
        s.type === "delivery" ? "💬 Uy, qavat, mo'ljal yoki izoh yozing:" : "💬 Izoh bormi? (masalan, qachon olib ketasiz)", COMMENT_KB());
      case "pay": return say("To'lov turi:", withCancel(new Keyboard().text(B.cash).text(B.card)));
      case "confirm": {
        const lines = store.cart(user);
        const t = store.totals(lines, s.type!);
        const card = store.settings().card;
        return say([
          "<b>Buyurtmani tekshiring:</b>", "", linesText(lines),
          s.type === "delivery" ? `Yetkazish: ${t.fee ? money(t.fee) : "bepul"}` : "",
          `<b>Jami: ${money(t.total)}</b>`, "",
          s.type === "delivery" ? `🛵 ${esc(s.address!)}` : "🏃 Olib ketish",
          s.comment ? `💬 ${esc(s.comment)}` : "", `📱 ${esc(s.phone!)}`,
          `To'lov: ${PAY[s.pay!]}${s.pay === "card" && card ? `\nKarta: <code>${esc(card)}</code>` : ""}`,
        ].filter((x, i) => x || i === 1).join("\n"), withCancel(new Keyboard().text(B.confirm)));
      }
    }
  }

  async function onOrder(ctx: Ctx, s: OrderState) {
    const user = ctx.from!.id;
    const msg = ctx.message!;
    const text = msg.text?.trim() ?? "";
    switch (s.step) {
      case "type":
        if (text !== B.delivery && text !== B.pickup) break;
        return askOrder(ctx, { ...s, type: text === B.delivery ? "delivery" : "pickup", step: "phone" });
      case "phone": {
        const phone = parsePhone(msg.contact?.phone_number ?? text);
        if (!phone) break;
        store.setPhone(user, phone);
        return askOrder(ctx, { ...s, phone, step: s.type === "delivery" ? "address" : "comment" });
      }
      case "address":
        if (msg.location)
          return askOrder(ctx, { ...s, address: "Xaritadagi joylashuv", lat: msg.location.latitude, lon: msg.location.longitude, step: "comment" });
        if (text.length < 5) break;
        return askOrder(ctx, { ...s, address: text.slice(0, 300), step: "comment" });
      case "comment":
        if (!text) break;
        return askOrder(ctx, { ...s, comment: text === B.skip ? "" : text.slice(0, 300), step: "pay" });
      case "pay":
        if (text !== B.cash && text !== B.card) break;
        return askOrder(ctx, { ...s, pay: text === B.cash ? "cash" : "card", step: "confirm" });
      case "confirm": {
        if (text !== B.confirm) break;
        const problem = orderProblem(store, user);
        if (problem) {
          store.setState(user, null);
          return ctx.reply(problem, { reply_markup: mainKeyboard(store, user) });
        }
        // Tasdiqlashgacha narx yoki savat o'zgargan bo'lsa, yangi summani qayta ko'rsatamiz.
        if (store.totals(store.cart(user), s.type!).total !== s.total) {
          await ctx.reply("Savat yoki narx o'zgardi, yangi hisobni tekshiring.");
          return askOrder(ctx, s);
        }
        // Holat birinchi await'dan oldin tozalanadi: ikki marta bosish ikkita buyurtma yaratmaydi.
        store.setState(user, null);
        const order = store.createOrder(user, { ...s, type: s.type!, phone: s.phone!, pay: s.pay! });
        await ctx.reply(receiptText(order, store.settings().name),
          { ...HTML, reply_markup: mainKeyboard(store, user) });
        await notifyAdmins(api, store, orderText(order, true), orderAdminKeyboard(order));
        return;
      }
    }
    await ctx.reply("Tushunmadim, qaytadan urinib ko'ring.");
    return askOrder(ctx, s);
  }

  // --- Joy bron qilish ---
  const bookDays = () => store.bookDays().map((d) => d.day);
  bot.hears(B.book, async (ctx) => {
    if (store.settings().bookings_open !== "1") return void (await ctx.reply("Hozircha bron qabul qilmayapmiz."));
    await askBook(ctx, { k: "book", step: "date" });
  });

  const grid = (labels: string[], cols: number) => {
    const k = new Keyboard();
    labels.forEach((l, i) => { if (i && i % cols === 0) k.row(); k.text(l); });
    return withCancel(k);
  };
  async function askBook(ctx: Ctx, s: BookState) {
    const user = ctx.from!.id;
    store.setState(user, s);
    const say = (text: string, k: Keyboard) => ctx.reply(text, { ...HTML, reply_markup: k });
    switch (s.step) {
      case "date": return say("📅 Qaysi kunga?", grid(bookDays().map((d) => dayLabel(d, store.clock())), 2));
      case "time": return say("🕐 Soat nechada?", grid(store.slots(s.day!).map(fmtTime), 4));
      case "guests": return say("👥 Necha kishi? (tanlang yoki raqam yozing)", grid(["1", "2", "3", "4", "5", "6", "8", "10"], 4));
      case "phone": return say(PHONE_PROMPT, phoneKeyboard(user));
      case "comment": return say("💬 Izoh yoki istagingiz bormi?", COMMENT_KB());
      case "confirm": return say([
        "<b>Bronni tekshiring:</b>", "", `📅 ${fmtDateTime(s.at!)}`, `👥 ${s.guests} kishi`, `📱 ${esc(s.phone!)}`,
        ...(s.comment ? [`💬 ${esc(s.comment)}`] : []),
      ].join("\n"), withCancel(new Keyboard().text(B.confirm)));
    }
  }
  async function onBook(ctx: Ctx, s: BookState) {
    const user = ctx.from!.id;
    const text = ctx.message!.text?.trim() ?? "";
    switch (s.step) {
      case "date": {
        const day = bookDays().find((d) => dayLabel(d, store.clock()) === text);
        if (day === undefined) break;
        return askBook(ctx, { ...s, day, step: "time" });
      }
      case "time": {
        const at = store.slots(s.day!).find((t) => fmtTime(t) === text);
        if (at === undefined) break;
        return askBook(ctx, { ...s, at, step: "guests" });
      }
      case "guests": {
        const guests = /^\d{1,3}$/.test(text) ? Number(text) : 0;
        if (guests < 1 || guests > MAX_GUESTS) break;
        return askBook(ctx, { ...s, guests, step: "phone" });
      }
      case "phone": {
        const phone = parsePhone(ctx.message!.contact?.phone_number ?? text);
        if (!phone) break;
        store.setPhone(user, phone);
        return askBook(ctx, { ...s, phone, step: "comment" });
      }
      case "comment":
        if (!text) break;
        return askBook(ctx, { ...s, comment: text === B.skip ? "" : text.slice(0, 300), step: "confirm" });
      case "confirm": {
        if (text !== B.confirm) break;
        store.setState(user, null);
        const reply_markup = mainKeyboard(store, user);
        if (store.settings().bookings_open !== "1") return ctx.reply("Hozircha bron qabul qilmayapmiz.", { reply_markup });
        if (!store.slots(s.day!).includes(s.at!)) return ctx.reply("Bu vaqt o'tib ketdi, boshqa vaqt tanlang.", { reply_markup });
        const b = store.createBooking(user, { at: s.at!, guests: s.guests!, phone: s.phone!, comment: s.comment! });
        await ctx.reply(`Rahmat! <b>Bron №${b.id}</b> yuborildi. Tasdiqlanganda xabar beramiz.`, { ...HTML, reply_markup });
        await notifyAdmins(api, store, bookingText(b, true), bookingAdminKeyboard(b));
        return;
      }
    }
    await ctx.reply("Tushunmadim, qaytadan urinib ko'ring.");
    return askBook(ctx, s);
  }

  // --- Mening buyurtma va bronlarim ---
  bot.hears(B.mine, async (ctx) => {
    const orders = store.userOrders(ctx.from!.id);
    const bookings = store.userBookings(ctx.from!.id);
    if (!orders.length && !bookings.length) return void (await ctx.reply("Hali buyurtma yoki bron yo'q."));
    for (const o of orders.reverse())
      await ctx.reply(orderText(o, false), {
        ...HTML, reply_markup: o.status === "new" ? new InlineKeyboard().text(B.cancel, `c:ocancel:${o.id}`) : undefined,
      });
    for (const b of bookings.reverse()) {
      const can = ["new", "confirmed"].includes(b.status) && b.starts_at > store.clock();
      await ctx.reply(bookingText(b, false), { ...HTML, reply_markup: can ? new InlineKeyboard().text(B.cancel, `c:bcancel:${b.id}`) : undefined });
    }
  });
  bot.callbackQuery(/^c:ocancel:(\d+)$/, async (ctx) => {
    const o = store.cancelOwnOrder(Number(ctx.match[1]), ctx.from.id);
    if (!o) { ctx.toast = "Bekor qilib bo'lmaydi: buyurtma allaqachon qabul qilingan. Bizga qo'ng'iroq qiling."; return; }
    await show(ctx, orderText(o, false), new InlineKeyboard());
    await notifyAdmins(api, store, `Mijoz bekor qildi:\n\n${orderText(o, true)}`);
  });
  bot.callbackQuery(/^c:bcancel:(\d+)$/, async (ctx) => {
    const b = store.cancelOwnBooking(Number(ctx.match[1]), ctx.from.id);
    if (!b) { ctx.toast = "Bu bronni bekor qilib bo'lmaydi."; return; }
    await show(ctx, bookingText(b, false), new InlineKeyboard());
    await notifyAdmins(api, store, `Mijoz bekor qildi:\n\n${bookingText(b, true)}`);
  });

  bot.hears(B.contact, async (ctx) => {
    const s = store.settings();
    await ctx.reply([
      `<b>${esc(s.name)}</b>`, `🕐 Ish vaqti: ${s.open_time}–${s.close_time}`,
      ...(s.phone ? [`📞 ${esc(s.phone)}`] : []), ...(s.address ? [`📍 ${esc(s.address)}`] : []),
    ].join("\n"), HTML);
  });

  return { onOrder, onBook };
}
