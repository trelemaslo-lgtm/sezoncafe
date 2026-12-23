import { env, exports } from "cloudflare:workers";
import { runInDurableObject } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { signInitData, createApi, verifyInitData } from "../src/api";
import { type Cafe, createBot, type Env, runJobs, seedOwner, webhookSecret } from "../src/cafe";
import { parseMoney, parsePhone } from "../src/format";
import { Store } from "../src/store";
import { bookingSlots, dayLabel, dayStart, fmtDateTime, isOpenAt } from "../src/time";
import { B } from "../src/ui";

const E = env as unknown as Env;
// 2026-12-23 soat 14:00, Toshkent
const NOON = Date.UTC(2026, 11, 23, 9, 0);
const OWNER = 1, ANN = 2, BOB = 3;

type Call = { method: string; chat_id?: number; text?: string; caption?: string; reply_markup?: any };

/** Telegram o'rniga chaqiruvlarni yozib boradigan bot. */
class Sim {
  calls: Call[] = [];
  names: Record<number, string> = {}; // getChat javobidagi username
  now = NOON;
  store: Store;
  bot: ReturnType<typeof createBot>;
  private n = 1;
  constructor(storage: DurableObjectStorage) {
    this.store = new Store(storage, () => this.now);
    this.bot = createBot("1:test", "s3cret", "https://x/app/", this.store, { id: 9, is_bot: true, first_name: "Bot", username: "testbot" } as any);
    this.bot.api.config.use((async (_p: any, method: string, payload: any) => {
      this.calls.push({ method, ...payload });
      if (method === "getChat") return { ok: true, result: { id: payload.chat_id, type: "private", username: this.names[payload.chat_id] } };
      return { ok: true, result: { message_id: this.n++, date: 0, chat: { id: payload.chat_id, type: "private" } } };
    }) as any);
  }
  private base(from: number) {
    return { message_id: this.n++, date: 0, chat: { id: from, type: "private", first_name: `U${from}` }, from: { id: from, is_bot: false, first_name: `U<${from}>` } };
  }
  send(from: number, text: string | object) {
    this.calls = [];
    const extra = typeof text === "string"
      ? { text, entities: text.startsWith("/") ? [{ type: "bot_command", offset: 0, length: text.split(" ")[0]!.length }] : undefined } : text;
    return this.bot.handleUpdate({ update_id: this.n++, message: { ...this.base(from), ...extra } } as any);
  }
  tap(from: number, data: string) {
    this.calls = [];
    return this.bot.handleUpdate({
      update_id: this.n++,
      callback_query: { id: "q", chat_instance: "x", from: { id: from, is_bot: false, first_name: `U<${from}>` }, data, message: { ...this.base(from), text: "x" } },
    } as any);
  }
  async say(from: number, ...texts: (string | object)[]) { for (const t of texts) await this.send(from, t); }
  to(chat: number) { return this.calls.filter((c) => c.chat_id === chat).map((c) => c.text ?? c.caption ?? "").join("\n"); }
  toast() { return this.calls.find((c) => c.method === "answerCallbackQuery")?.text; }
}

let run = 0;
const withSim = (f: (s: Sim) => Promise<void>) =>
  runInDurableObject(E.CAFE.get(E.CAFE.idFromName(`t${run++}`)), async (_: Cafe, state) => f(new Sim(state.storage)));

async function seeded(s: Sim) {
  await s.send(OWNER, "/start own_s3cret");
  await s.tap(OWNER, "a:catadd"); await s.send(OWNER, "Taomlar");
  await s.tap(OWNER, "a:itemadd:1"); await s.say(OWNER, "Osh <palov>", "30 000");
  await s.tap(OWNER, "a:tadd"); await s.send(OWNER, "Stol 1, 4");
}
async function placeOrder(s: Sim, user = ANN) {
  await s.tap(user, "c:add:1"); await s.tap(user, "c:add:1"); await s.tap(user, "c:checkout");
  await s.say(user, B.delivery, "90 123 45 67", "Chilonzor 5-kvartal", B.skip, B.cash);
}
async function placeBooking(s: Sim, user: number, time = "19:00", guests = "4") {
  await s.say(user, B.book, dayLabel(dayStart(NOON), NOON), time, guests, "901234567", B.skip, B.confirm);
}

describe("yordamchilar", () => {
  it("narx va telefonni o'qiydi", () => {
    expect(parseMoney("25 000 so'm")).toBe(25000);
    expect(parseMoney("25.000")).toBe(25000);
    expect(parseMoney("-5")).toBeNull();
    expect(parseMoney("abc")).toBeNull();
    expect(parsePhone("90 123-45-67")).toBe("+998901234567");
    expect(parsePhone("+998901234567")).toBe("+998901234567");
    expect(parsePhone("salom")).toBeNull();
  });
  it("ish vaqti yarim tundan o'tishi mumkin", () => {
    const at = (h: number) => dayStart(NOON) + h * 3600_000;
    expect(isOpenAt(at(1), "10:00", "02:00")).toBe(true);
    expect(isOpenAt(at(3), "10:00", "02:00")).toBe(false);
    expect(isOpenAt(at(23), "10:00", "23:00")).toBe(false);
    const slots = bookingSlots(dayStart(NOON), NOON, "10:00", "02:00");
    expect(fmtDateTime(slots[0]!)).toBe("23.12 14:30");
    expect(fmtDateTime(slots.at(-1)!)).toBe("24.12 01:00");
  });
});

describe("rollar", () => {
  it("egalik kodi bir marta ishlaydi, begona admin tugmasini bosa olmaydi", () => withSim(async (s) => {
    await s.send(ANN, "/start own_wrong");
    expect(s.store.role(ANN)).toBeUndefined();
    await s.send(OWNER, "/start own_s3cret");
    expect(s.store.role(OWNER)).toBe("owner");
    await s.send(ANN, "/start own_s3cret");
    expect(s.store.role(ANN)).toBeUndefined();
    await s.tap(ANN, "a:toggle:orders_open");
    expect(s.store.settings().orders_open).toBe("1");
    await s.send(ANN, "/admin");
    expect(s.to(ANN)).not.toContain("Admin boshqaruvi");
  }));
  it("OWNER_ID faqat egasi yo'q paytda ishlaydi", () => withSim(async (s) => {
    seedOwner(s.store, undefined); seedOwner(s.store, "abc");
    expect(s.store.hasOwner()).toBe(false);
    seedOwner(s.store, ` ${ANN}\n`); seedOwner(s.store, String(BOB));
    expect(s.store.role(ANN)).toBe("owner");
    expect(s.store.role(BOB)).toBeUndefined();
    await s.send(ANN, "/admin");
    expect(s.to(ANN)).toContain("Admin boshqaruvi");
  }));
  it("taklif havolasi bir marta ishlaydi; oddiy admin taklif qila olmaydi", () => withSim(async (s) => {
    await s.send(OWNER, "/start own_s3cret");
    await s.tap(OWNER, "a:ainv");
    const token = /start=(inv_\w+)/.exec(s.to(OWNER))![1]!;
    await s.send(ANN, `/start ${token}`);
    await s.send(BOB, `/start ${token}`);
    expect(s.store.role(ANN)).toBe("admin");
    expect(s.store.role(BOB)).toBeUndefined();
    await s.tap(ANN, "a:ainv");
    expect(s.to(ANN)).not.toContain("inv_");
    // Olib tashlangan admin boshlab qo'ygan tahririni tugata olmaydi.
    await s.tap(ANN, "a:catadd");
    await s.tap(OWNER, `a:adel!:${ANN}`);
    await s.send(ANN, "Yashirin");
    expect(s.store.categories(false)).toHaveLength(0);
  }));
});

describe("buyurtma", () => {
  it("menyudan yakunlashgacha to'liq yo'l", () => withSim(async (s) => {
    await seeded(s);
    await s.send(ANN, B.menu);
    expect(JSON.stringify(s.calls)).toContain("Taomlar");
    await placeOrder(s);
    expect(s.to(ANN)).toContain("75 000 so'm");
    expect(s.to(ANN)).toContain("Osh &lt;palov&gt; × 2");
    await s.send(ANN, B.confirm);
    expect(s.to(ANN)).toContain("Buyurtma №1");
    expect(s.to(OWNER)).toContain("Chilonzor");
    expect(s.store.cart(ANN)).toHaveLength(0);
    for (const st of ["accepted", "cooking", "delivering", "done"]) {
      await s.tap(OWNER, `a:os:1:${st}`);
      expect(s.to(ANN)).toContain("Buyurtma №1");
    }
    expect(s.store.order(1)!.status).toBe("done");
    const st = s.store.stats(dayStart(NOON));
    expect(st).toMatchObject({ total: 1, done: 1, revenue: 75000, top: [{ name: "Osh <palov>", qty: 2 }] });
    await s.tap(OWNER, "a:stats");
    expect(s.to(OWNER)).toContain("75 000");
  }));
  it("ikki marta bosilgan tasdiq bitta buyurtma yaratadi", () => withSim(async (s) => {
    await seeded(s); await placeOrder(s);
    await Promise.all([s.send(ANN, B.confirm), s.send(ANN, B.confirm)]);
    expect(s.store.activeOrders()).toHaveLength(1);
  }));
  it("tasdiqdan oldin narx o'zgarsa yangi summa ko'rsatiladi", () => withSim(async (s) => {
    await seeded(s); await placeOrder(s);
    s.store.updateItem(1, "price", 40000);
    await s.send(ANN, B.confirm);
    expect(s.to(ANN)).toContain("95 000");
    expect(s.store.activeOrders()).toHaveLength(0);
    await s.send(ANN, B.confirm);
    expect(s.store.order(1)!.total).toBe(95000);
  }));
  it("stop-list, yopiq vaqt, eng kam summa va bepul yetkazish", () => withSim(async (s) => {
    await seeded(s); await placeOrder(s);
    s.store.toggleItem(1);
    await s.send(ANN, B.confirm);
    expect(s.to(ANN)).toContain("Savat bo'sh");
    s.store.toggleItem(1);
    s.store.setSetting("min_order", "100000");
    await s.tap(ANN, "c:checkout");
    expect(s.to(ANN)).toContain("Eng kam buyurtma");
    s.store.setSetting("min_order", "0"); s.store.setSetting("free_from", "60000");
    expect(s.store.totals(s.store.cart(ANN), "delivery").fee).toBe(0);
    s.now = NOON + 10 * 3600_000;
    await s.tap(ANN, "c:checkout");
    expect(s.to(ANN)).toContain("Hozir yopiqmiz");
  }));
  it("holat sakrab o'tmaydi; mijoz faqat o'zining yangi buyurtmasini bekor qiladi", () => withSim(async (s) => {
    await seeded(s); await placeOrder(s); await s.send(ANN, B.confirm);
    await s.tap(OWNER, "a:os:1:done");
    expect(s.toast()).toContain("allaqachon");
    await s.tap(BOB, "c:ocancel:1");
    expect(s.store.order(1)!.status).toBe("new");
    await s.tap(OWNER, "a:os:1:accepted");
    await s.tap(ANN, "c:ocancel:1");
    expect(s.store.order(1)!.status).toBe("accepted");
  }));
  it("joylashuv bilan yetkazish, noto'g'ri telefon qayta so'raladi", () => withSim(async (s) => {
    await seeded(s);
    await s.tap(ANN, "c:add:1"); await s.tap(ANN, "c:checkout");
    await s.say(ANN, B.delivery, "raqam yo'q");
    expect(s.to(ANN)).toContain("Tushunmadim");
    await s.say(ANN, { contact: { phone_number: "998901234567", first_name: "A" } }, { location: { latitude: 41.3, longitude: 69.2 } }, "3-qavat", B.card, B.confirm);
    expect(s.store.order(1)).toMatchObject({ lat: 41.3, phone: "+998901234567", comment: "3-qavat", pay: "card" });
    expect(s.to(OWNER)).toContain("q=41.3,69.2");
  }));
  it("menyu tugmasi boshlangan jarayonni to'xtatadi", () => withSim(async (s) => {
    await seeded(s); await placeOrder(s);
    await s.send(ANN, B.contact);
    expect(s.store.state(ANN)).toBeNull();
  }));
});

describe("bron", () => {
  it("bitta stolga bir vaqtda ikki bron tushmaydi", () => withSim(async (s) => {
    await seeded(s);
    await placeBooking(s, ANN);
    expect(s.to(OWNER)).toContain("23.12 19:00");
    await placeBooking(s, BOB, "20:00");
    await s.tap(OWNER, "a:bt:1:1");
    expect(s.to(ANN)).toContain("Stol 1");
    await s.tap(OWNER, "a:bt:2:1");
    expect(s.toast()).toContain("band");
    expect(s.store.booking(2)!.status).toBe("new");
    await s.tap(OWNER, "a:tdel!:1");
    expect(s.store.tables()).toHaveLength(1);
    await s.tap(ANN, "c:bcancel:1");
    expect(s.to(OWNER)).toContain("Mijoz bekor qildi");
    await s.tap(OWNER, "a:bt:2:1");
    expect(s.store.booking(2)).toMatchObject({ status: "confirmed", table_name: "Stol 1" });
  }));
  it("ketma-ket bronlar bitta stolga sig'adi, kichik stol taklif qilinmaydi", () => withSim(async (s) => {
    await seeded(s);
    await placeBooking(s, ANN, "17:00"); await placeBooking(s, BOB, "19:00"); await placeBooking(s, BOB, "21:00", "6");
    expect(s.store.confirmBooking(1, 1)).toMatchObject({ status: "confirmed" });
    expect(s.store.confirmBooking(2, 1)).toMatchObject({ status: "confirmed" });
    expect(s.store.freeTables(s.store.booking(3)!)).toHaveLength(0);
  }));
  it("o'tib ketgan vaqt tasdiqlanmaydi", () => withSim(async (s) => {
    await seeded(s);
    await s.say(ANN, B.book, dayLabel(dayStart(NOON), NOON), "15:00", "2", "901234567", B.skip);
    s.now = NOON + 3600_000;
    await s.send(ANN, B.confirm);
    expect(s.to(ANN)).toContain("o'tib ketdi");
    expect(s.store.activeBookings()).toHaveLength(0);
  }));
});

describe("admin", () => {
  it("sozlamalar, rasm, o'chirish; eski buyurtma o'zgarmaydi", () => withSim(async (s) => {
    await seeded(s);
    await s.tap(OWNER, "a:se:open_time"); await s.send(OWNER, "25:00");
    expect(s.store.settings().open_time).toBe("10:00");
    await s.send(OWNER, "9:30");
    expect(s.store.settings().open_time).toBe("09:30");
    await s.tap(OWNER, "a:ie:1:photo"); await s.send(OWNER, { photo: [{ file_id: "small" }, { file_id: "big" }] });
    expect(s.store.item(1)!.photo).toBe("big");
    await s.tap(ANN, "c:item:1");
    expect(s.calls[0]!.method).toBe("sendPhoto");
    await placeOrder(s); await s.send(ANN, B.confirm);
    await s.tap(ANN, "c:add:1");
    await s.tap(OWNER, "a:catdel!:1");
    expect(s.store.item(1)).toBeUndefined();
    expect(s.store.cart(ANN)).toHaveLength(0);
    expect(s.store.order(1)!.lines[0]!.name).toBe("Osh <palov>");
    for (const v of ["home", "orders", "bookings", "menu", "tables", "set", "stats", "admins", "o:1"]) {
      await s.tap(OWNER, `a:${v}`);
      expect(s.calls.some((c) => c.method === "editMessageText"), v).toBe(true);
    }
  }));
});

describe("worker", () => {
  const fetcher = (exports as any).default as Fetcher;
  const post = (secret: string) => fetcher.fetch("https://x/webhook", {
    method: "POST", headers: { "x-telegram-bot-api-secret-token": secret }, body: "not json" });
  it("maxfiy kalitsiz webhook rad etiladi, buzuq xabar qayta yuborilmaydi", async () => {
    expect((await post("bad")).status).toBe(403);
    expect((await post(await webhookSecret("1:test"))).status).toBe(200);
    expect((await fetcher.fetch("https://x/")).status).toBe(200);
  });
  it("Mini App fayllarini beradi, begona yo'llarni emas", async () => {
    for (const [f, type] of [["", "text/html"], ["app.js", "text/javascript"], ["logo.png", "image/png"]]) {
      const r = await fetcher.fetch(`https://x/app/${f}`);
      expect(r.status).toBe(200);
      expect(r.headers.get("content-type")).toContain(type);
      expect((await r.arrayBuffer()).byteLength).toBeGreaterThan(500);
      expect((await fetcher.fetch(`https://x/app/${f}`, { headers: { "if-none-match": r.headers.get("etag")! } })).status).toBe(304);
    }
    expect((await fetcher.fetch("https://x/app/constructor")).status).toBe(404);
    expect((await fetcher.fetch("https://x/api/boot", { method: "POST", body: "{}" })).status).toBe(401);
  });
  it("tokenga o'xshamaydigan qiymatni /setup tushuntiradi", async () => {
    const r = await fetcher.fetch("https://x/setup");
    expect(r.status).toBe(502);
    expect(await r.text()).toContain("tokenga o'xshamaydi");
  });
});

describe("mini app", () => {
  const api = (s: Sim) => createApi(s.store, s.bot.api, "https://x/app/");
  const user = (id: number) => ({ id, name: `U${id}` });
  const order = (extra: object = {}) => ({ key: "key-00001", type: "delivery", pay: "cash", phone: "901234567", address: "Chilonzor 5", comment: "", lines: [{ item: 1, qty: 2 }], total: 75000, ...extra });
  const err = (p: Promise<unknown>) => p.then(() => "ok", (e) => e.message as string);

  it("faqat Telegram imzolagan va yangi initData o'tadi", async () => {
    const p = new URLSearchParams({ auth_date: String(NOON / 1000), user: JSON.stringify({ id: 5, first_name: "Ann" }), signature: "x" });
    p.set("hash", await signInitData(p, "1:test"));
    expect(await verifyInitData(p.toString(), "1:test", NOON)).toEqual({ id: 5, name: "Ann", username: null });
    expect(await verifyInitData(p.toString(), "2:other", NOON)).toBeNull();
    expect(await verifyInitData(p.toString(), "1:test", NOON + 25 * 3600_000)).toBeNull();
    p.set("user", JSON.stringify({ id: 1, first_name: "Ann" }));
    expect(await verifyInitData(p.toString(), "1:test", NOON)).toBeNull();
  });
  it("mijoz admin metodlarini, admin egalik metodlarini chaqira olmaydi", () => withSim(async (s) => {
    await seeded(s);
    s.store.useInvite(BOB, (s.store.touchUser(BOB, "Bob"), s.store.createInvite("admin")));
    for (const m of ["a.orders", "a.saveSettings", "constructor", "toString"]) expect(await err(api(s).call(user(ANN), m, {}))).toContain("Ruxsat");
    for (const m of ["a.invite", "a.broadcast", "a.removeAdmin"]) expect(await err(api(s).call(user(BOB), m, {}))).toContain("Ruxsat");
    expect(await api(s).call(user(BOB), "a.orders", {})).toEqual([]);
  }));
  it("username orqali adminlik: tanish odamga darhol, yangisiga botga kirganda", () => withSim(async (s) => {
    await seeded(s);
    const a = api(s);
    const add = (username: string, by = OWNER) => a.call(user(by), "a.addAdmin", { username }) as Promise<any>;
    await a.call({ ...user(ANN), username: "Ann_Uz" }, "boot", {});
    s.names[ANN] = "Ann_Uz";
    expect(await err(add("ann_uz", ANN))).toContain("Ruxsat");
    for (const x of ["@a", "salom dunyo", "@testbot", "https://evil.com/ann_uz"]) expect(await err(add(x))).toContain("noto'g'ri");
    s.calls = [];
    expect(await add("https://t.me/ANN_uz")).toMatchObject({ status: "added", name: "U2" });
    expect(s.store.isAdmin(ANN)).toBe(true);
    expect(s.to(ANN)).toContain("adminsiz");
    expect(await add("@ann_uz")).toMatchObject({ status: "already" });
    expect(await err(add("@bobur_1", ANN))).toContain("Ruxsat"); // admin boshqa admin qo'sha olmaydi
    // Botga hali kirmagan odam kutadi va kirishi bilan admin bo'ladi.
    expect(await add("@Bobur_1")).toMatchObject({ status: "waiting" });
    expect(await a.call(user(OWNER), "a.admins", {})).toMatchObject({ waiting: [{ username: "bobur_1" }] });
    await a.call({ ...user(4), username: "boshqa" }, "boot", {});
    expect(s.store.isAdmin(4)).toBe(false);
    s.calls = [];
    expect(await a.call({ ...user(BOB), username: "Bobur_1" }, "boot", {})).toMatchObject({ admin: true, owner: false });
    expect(s.to(OWNER)).toContain("admin bo'ldi");
    expect(s.store.grants()).toEqual([]);
    // Olib tashlangan admin qayta kirganda o'zidan o'zi admin bo'lib qolmaydi.
    s.store.removeStaff(BOB);
    await a.call({ ...user(BOB), username: "Bobur_1" }, "boot", {});
    expect(s.store.isAdmin(BOB)).toBe(false);
    // Username egasi almashgan: eski egasi admin bo'lmaydi.
    s.names[BOB] = "yangi_nom";
    expect(await add("bobur_1")).toMatchObject({ status: "waiting" });
    expect(s.store.isAdmin(BOB)).toBe(false);
    await a.call(user(OWNER), "a.dropGrant", { username: "bobur_1" });
    await a.call({ ...user(5), username: "bobur_1" }, "boot", {});
    expect(s.store.isAdmin(5)).toBe(false);
    await add("kechikkan"); s.now += 8 * 86400_000;
    await a.call({ ...user(6), username: "kechikkan" }, "boot", {});
    expect(s.store.isAdmin(6)).toBe(false);
    // Bot chatidan ham qo'shiladi.
    await s.tap(OWNER, "a:auser"); await s.send(OWNER, "@chatdan_1");
    expect(s.to(OWNER)).toContain("hali tanimaydi");
    expect(s.store.grants()).toMatchObject([{ username: "chatdan_1" }]);
  }));
  it("buyurtma: takroriy so'rov bitta yozuv, narx farqi va stop-list rad etiladi", () => withSim(async (s) => {
    await seeded(s);
    const a = api(s);
    expect(await err(a.call(user(ANN), "order", order({ total: 1 })))).toContain("Narx o'zgardi");
    const [x, y] = await Promise.all([a.call(user(ANN), "order", order()), a.call(user(ANN), "order", order())]) as any[];
    expect(x.id).toBe(y.id);
    expect(s.store.activeOrders()).toHaveLength(1);
    expect(s.to(OWNER)).toContain("Chilonzor 5");
    s.store.toggleItem(1);
    expect(await err(a.call(user(ANN), "order", order({ key: "key-00002" })))).not.toBe("ok");
    expect(await err(a.call(user(ANN), "order", order({ key: "key-00003", lines: [{ item: 1, qty: -5 }] })))).toBe("Noto'g'ri qiymat");
  }));
  it("promokod bir mijozga bir marta, chegirma hisoblanadi", () => withSim(async (s) => {
    await seeded(s);
    const a = api(s);
    await a.call(user(OWNER), "a.addPromo", { code: "sezon10", percent: 10, min_order: 50000 });
    await a.call(user(ANN), "order", order({ promo: "SEZON10", total: 69000 }));
    expect(s.store.order(1)).toMatchObject({ discount: 6000, promo: "SEZON10", total: 69000 });
    expect(await err(a.call(user(ANN), "order", order({ key: "key-00002", promo: "SEZON10", total: 69000 })))).toContain("Promokod");
    s.store.moveOrder(1, "rejected");
    expect(await err(a.call(user(ANN), "promo", { code: "SEZON10" }))).toBe("ok");
  }));
  it("tugagan taom menyuda qoladi, lekin buyurtma qilinmaydi; belgilar va chek", () => withSim(async (s) => {
    await seeded(s);
    const a = api(s);
    const save = (x: object) => a.call(user(OWNER), "a.saveItem", { category: 1, price: 9000, description: "", ...x });
    await save({ name: "Somsa", badges: ["new", "hot", "yolg'on"] });
    await a.call(user(OWNER), "a.toggleItem", { id: 1 });
    const { menu } = await a.call(user(ANN), "boot", {}) as any;
    expect(menu[0].items).toMatchObject([{ id: 2, available: true, badges: ["hot", "new"] }, { id: 1, available: false, badges: [] }]);
    expect(await err(a.call(user(ANN), "order", order()))).not.toBe("ok");
    await a.call(user(OWNER), "a.toggleItem", { id: 1 });
    await save({ id: 2, name: "Somsa", badges: [] });
    expect(s.store.item(2)!.badges).toBe("");
    s.calls = [];
    await a.call(user(ANN), "order", order());
    expect(s.to(ANN)).toContain("Xaridingiz uchun rahmat");
  }));
  it("porsiya va qo'shimchalar narxga qo'shiladi, bitta taom ikki xil qatorda turadi", () => withSim(async (s) => {
    await seeded(s);
    const a = api(s);
    const options = [{ kind: "size", name: "Katta", price: 10000 }, { kind: "size", name: "Juda katta", price: 20000 }, { kind: "extra", name: "Sous", price: 3000 }];
    const save = { id: 1, name: "Osh", price: 30000, description: "" };
    await a.call(user(OWNER), "a.saveItem", { ...save, options });
    const lines = [{ item: 1, qty: 1, opts: "" }, { item: 1, qty: 2, opts: "3.1" }];
    expect(await err(a.call(user(ANN), "order", order({ lines: [{ item: 1, qty: 1, opts: "1.2" }], total: 60000 })))).toContain("bo'sh");
    expect(await err(a.call(user(ANN), "order", order({ lines: [{ item: 1, qty: 1, opts: "9" }], total: 45000 })))).toContain("bo'sh");
    expect(await err(a.call(user(ANN), "order", order({ lines, total: 105000 })))).toContain("Narx");
    await a.call(user(ANN), "order", order({ lines, total: 30000 + 2 * 43000 + 15000 }));
    expect(s.store.order(1)!.lines).toMatchObject([{ price: 30000, qty: 1 }, { price: 43000, qty: 2, opts: "1.3", with: "Katta, Sous" }]);
    expect(s.to(OWNER)).toContain("Katta, Sous");
    await a.call(user(ANN), "setCart", { item: 1, qty: 2, opts: "3.1" });
    expect(await a.call(user(ANN), "boot", {})).toMatchObject({ cart: { "1:1.3": 2 } });
    // Tahrirlashda eski qo'shimchaning raqami o'zgarmaydi, o'chirilgani savatdan chiqadi.
    await a.call(user(OWNER), "a.saveItem", { ...save, options: [{ id: 3, kind: "extra", name: "Sous", price: 4000 }, { kind: "extra", name: "Non", price: 0 }] });
    expect(s.store.options(s.store.item(1)!).map((o) => o.id)).toEqual([3, 4]);
    expect(s.store.cart(ANN)).toEqual([]);
  }));
  it("kombo: tarkibi tugasa u ham tugaydi, ichiga kombo solinmaydi", () => withSim(async (s) => {
    await seeded(s);
    const a = api(s);
    const save = (x: object) => a.call(user(OWNER), "a.saveItem", { price: 9000, description: "", ...x });
    await save({ category: 1, name: "Choy" });
    expect(await err(save({ category: null, name: "Bitta", parts: [{ item: 1, qty: 1 }] }))).toContain("ikkita");
    await save({ category: null, name: "Tushlik", price: 35000, parts: [{ item: 1, qty: 1 }, { item: 2, qty: 2 }] });
    expect(await err(save({ category: null, name: "Ikki", parts: [{ item: 3, qty: 2 }] }))).toContain("kombo");
    const combo = async () => ((await a.call(user(ANN), "boot", {}) as any).menu as any[])[0];
    expect(await combo()).toMatchObject({ name: "Kombolar", items: [{ id: 3, available: true, parts: [{ name: "Osh <palov>", price: 30000 }, { name: "Choy", qty: 2 }] }] });
    const lines = [{ item: 3, qty: 1 }];
    await a.call(user(ANN), "order", order({ lines, total: 50000 }));
    expect(s.store.order(1)!.lines).toMatchObject([{ name: "Tushlik", with: "Osh <palov>, Choy × 2" }]);
    s.store.toggleItem(2);
    expect((await combo()).items[0].available).toBe(false);
    expect(await err(a.call(user(ANN), "order", order({ key: "key-00002", lines, total: 50000 })))).not.toBe("ok");
    s.store.toggleItem(2); s.store.deleteItem(2);
    expect((await combo()).items[0].available).toBe(false);
  }));
  it("stol QR kodi: buyurtma stol nomi bilan, yetkazishsiz, telefon shart", () => withSim(async (s) => {
    await seeded(s);
    const a = api(s);
    const { token } = s.store.tables()[0]!;
    expect(token).toMatch(/^[0-9a-f]{16}$/);
    await s.send(ANN, `/start t_${token}`);
    expect(JSON.stringify(s.calls)).toContain(`https://x/app/?table=${token}`);
    expect(await a.call(user(ANN), "boot", { table: token })).toMatchObject({ table: "Stol 1" });
    expect(await a.call(user(ANN), "boot", { table: "yolgon" })).toMatchObject({ table: null });
    s.store.setSetting("min_order", "500000");
    const at = { type: "table", phone: "901234567", address: "", total: 60000 };
    expect(await err(a.call(user(ANN), "order", order({ ...at, table: "yolgon" })))).toContain("Stol");
    expect(await err(a.call(user(ANN), "order", order({ ...at, table: token, phone: "" })))).toContain("Telefon");
    s.calls = [];
    await a.call(user(ANN), "order", order({ ...at, table: token }));
    expect(s.to(OWNER)).toContain("Stol 1");
    expect(s.store.order(1)).toMatchObject({ table_name: "Stol 1", delivery_fee: 0, phone: "+998901234567" });
    for (const st of ["accepted", "cooking", "ready"]) await a.call(user(OWNER), "a.moveOrder", { id: 1, status: st });
    expect(s.to(ANN)).toContain("stolga olib kelinmoqda");
    await a.upload(OWNER, "qr/1", new Uint8Array([1]));
    expect(s.calls.at(-1)).toMatchObject({ method: "sendDocument", chat_id: OWNER });
    expect(await err(a.upload(ANN, "qr/1", new Uint8Array([1])))).toContain("Ruxsat");
  }));
  it("istoriyalar: ko'rishlar, ruxsatlar va 24 soatdan keyin o'chish", () => withSim(async (s) => {
    await seeded(s);
    const a = api(s);
    const ann = (m: string, x: object = {}) => a.call(user(ANN), m, x as any) as Promise<any>;
    const boss = (m: string, x: object = {}) => a.call(user(OWNER), m, x as any) as Promise<any>;
    for (const m of ["a.addStory", "a.deleteStory"]) expect(await err(ann(m, { id: 1, photo: "filefile1" }))).toContain("Ruxsat");
    expect(await err(boss("a.addStory", { text: "x" }))).toContain("Rasm");
    await boss("a.addStory", { photo: "filefile1", text: "Issiq non", item: 1 });
    s.now += 60 * 60_000;
    expect(await boss("a.addStory", { photo: "filefile2", text: "" })).toMatchObject([{ id: 2, views: 0 }, { id: 1 }]);
    const mine = (await ann("boot")).stories;
    expect(mine).toMatchObject([{ id: 2, seen: false }, { id: 1, seen: false, text: "Issiq non", item: 1 }]);
    expect(mine[0].views).toBeUndefined();
    await ann("seeStory", { id: 1 }); await ann("seeStory", { id: 1 }); await boss("seeStory", { id: 1 });
    expect(await ann("stories")).toMatchObject([{ seen: false }, { seen: true }]);
    expect(await boss("stories")).toMatchObject([{ views: 0 }, { views: 1, seen: true }]);
    s.now += 23 * 60 * 60_000 + 1;
    expect(await ann("stories")).toMatchObject([{ id: 2 }]);
    expect(s.store.nextJob()).toBe(s.now + 1000);
    s.store.purgeStories();
    expect(s.store.nextJob()).toBe(s.now + 60 * 60_000 - 1);
    expect(await boss("a.deleteStory", { id: 2 })).toEqual([]);
    expect(s.store.nextJob()).toBeNull();
  }));
  it("postlar: layk, izoh, ruxsatlar va bir oydan keyin o'chish", () => withSim(async (s) => {
    await seeded(s);
    const a = api(s);
    const ann = (m: string, x: object = {}) => a.call(user(ANN), m, x as any) as Promise<any>;
    const boss = (m: string, x: object = {}) => a.call(user(OWNER), m, x as any) as Promise<any>;
    expect(await err(ann("a.savePost", { text: "Salom" }))).toContain("Ruxsat");
    expect(await err(boss("a.savePost", { text: " " }))).toContain("Matn");
    await boss("a.savePost", { text: "Yangi <osh>", item: 1, photo: "filefile1" });
    await boss("a.savePost", { text: "Ikkinchi" });
    expect(await ann("boot")).toMatchObject({ newPosts: 2 });
    expect(await ann("posts")).toMatchObject({ more: false, list: [{ id: 2 }, { id: 1, item: 1, liked: false, photo: "/postphoto/1?v=filefile1" }] });
    expect((await ann("posts")).list[0].left).toBeUndefined();
    expect(await ann("boot")).toMatchObject({ newPosts: 0 });
    expect(await ann("likePost", { id: 1, on: true })).toBe(1);
    expect(await ann("likePost", { id: 1, on: true })).toBe(1);
    expect(await a.call(user(BOB), "likePost", { id: 1, on: true })).toBe(2);
    expect(await ann("likePost", { id: 1, on: false })).toBe(1);
    s.calls = [];
    await ann("comment", { id: 1, text: "Zo'r <b>" });
    await ann("comment", { id: 1, text: "Zo'r <b>" });
    expect(s.calls.filter((c) => c.chat_id === OWNER)).toHaveLength(1);
    expect(s.to(OWNER)).toContain("Zo'r &lt;b&gt;");
    const { list } = await boss("comment", { id: 1, text: "Rahmat" });
    expect(list).toMatchObject([{ text: "Rahmat", official: true, name: "Sezon cafe" }, { text: "Zo'r <b>", official: false }]);
    await a.call(user(BOB), "deleteComment", { id: list[1].id });
    expect(await ann("post", { id: 1 })).toMatchObject({ comments: 2, thread: { list: [{ canDelete: false }, { canDelete: true }] } });
    await boss("deleteComment", { id: list[1].id });
    expect(await ann("post", { id: 1 })).toMatchObject({ comments: 1 });
    for (let i = 0; i < 9; i++) await ann("comment", { id: 2, text: `izoh ${i}` });
    await ann("comment", { id: 2, text: "yana" });
    expect(await err(ann("comment", { id: 2, text: "juda ko'p" }))).toContain("Juda ko'p");
    await boss("a.savePost", { id: 1, text: "Tuzatildi" });
    expect(await ann("post", { id: 1 })).toMatchObject({ text: "Tuzatildi", item: null, photo: "/postphoto/1?v=filefile1" });
    // Bir oy o'tdi: post darhol ko'rinmaydi, rejali ish uni bazadan ham o'chiradi.
    expect(s.store.nextJob()).toBe(NOON + 30 * 86400_000);
    s.now += 30 * 86400_000;
    expect(await ann("posts")).toMatchObject({ list: [] });
    expect(await err(ann("comment", { id: 1, text: "kech" }))).toContain("endi yo'q");
    await runJobs(s.bot.api, s.store);
    s.now = NOON;
    expect(s.store.post(1)).toBeUndefined();
    expect(s.store.comments(2, 1e9, 9)).toEqual([]);
    expect(s.store.nextJob()).toBeNull();
  }));
  it("chat: ikki tomonlama xabar, o'qilgan belgisi, botdan yozish va ruxsatlar", () => withSim(async (s) => {
    await seeded(s);
    const a = api(s);
    const ann = (m: string, x: object = {}) => a.call(user(ANN), m, x as any) as Promise<any>;
    const boss = (m: string, x: object = {}) => a.call(user(OWNER), m, x as any) as Promise<any>;
    await ann("boot"); await a.call(user(BOB), "boot", {});
    s.calls = [];
    await ann("say", { text: "Salom <b>", key: "key-00001" });
    await ann("say", { text: "Salom <b>", key: "key-00001" });
    expect(s.calls.filter((c) => c.chat_id === OWNER)).toHaveLength(1);
    expect(s.to(OWNER)).toContain("Salom &lt;b&gt;");
    expect(JSON.stringify(s.calls)).toContain("https://x/app/?go=admin/chats/2");
    expect(await boss("boot")).toMatchObject({ unread: 1 });
    expect(await boss("a.chats", { q: "" })).toMatchObject([{ id: ANN, unread: 1, text: "Salom <b>" }]);
    expect((await ann("chat")).seen).toBe(0);
    expect(await boss("a.chat", { id: ANN })).toMatchObject({ more: false, list: [{ cafe: false, day: "Bugun" }] });
    expect(await boss("unread")).toBe(0);
    expect((await ann("chat")).seen).toBe(1);
    // Mijoz suhbatni ochib turganda botdan ortiqcha xabar bormaydi, yopganda boradi.
    s.calls = [];
    await boss("a.say", { id: ANN, text: "Eshitamiz", key: "key-00002", after: 1 });
    expect(s.calls).toEqual([]);
    s.now += 60_000;
    expect(await boss("a.say", { id: ANN, text: "Kutyapmiz", key: "key-00003", after: 2 })).toMatchObject({ delivered: true, list: [{ text: "Kutyapmiz", cafe: true }] });
    expect(s.to(ANN)).toContain("Sezon cafe");
    expect(await ann("unread")).toBe(2);
    const seen = await ann("chat", { after: 1 });
    expect(seen.list.map((m: any) => m.text)).toEqual(["Eshitamiz", "Kutyapmiz"]);
    expect(seen.list[0].by).toBeUndefined(); // qaysi admin yozganini mijoz ko'rmaydi
    expect(await ann("unread")).toBe(0);
    // Bot chatiga yozilgan oddiy matn ham suhbatga tushadi.
    s.now += 60_000;
    await s.send(ANN, "Ochiqmisiz?");
    expect(s.to(ANN)).toContain("kafega yuborildi");
    expect(s.to(OWNER)).toContain("Ochiqmisiz?");
    // Suhbat faqat o'ziniki; mijoz admin metodlarini chaqira olmaydi.
    expect((await a.call(user(BOB), "chat", {}) as any).list).toEqual([]);
    for (const m of ["a.chats", "a.chat", "a.say", "a.verify", "a.customer"]) expect(await err(ann(m, { id: BOB, on: true }))).toContain("Ruxsat");
    expect(await boss("a.chats", { q: "U3" })).toMatchObject([{ id: BOB, text: null, unread: 0 }]);
    expect(await err(boss("a.say", { id: 999, text: "x", key: "key-00009" }))).toContain("topilmadi");
    for (let i = 0; i < 20; i++) await a.call(user(BOB), "say", { text: `x${i}`, key: `key-1000${i}` });
    expect(await err(a.call(user(BOB), "say", { text: "yana", key: "key-20000" }))).toContain("Juda ko'p");
    for (let i = 0; i < 45; i++) s.store.addMessage(BOB, OWNER, `m${i}`, null);
    const page = await boss("a.chat", { id: BOB });
    expect(page).toMatchObject({ more: true }); expect(page.list).toHaveLength(40);
    expect(await boss("a.chat", { id: BOB, before: page.list[0].id })).toMatchObject({ more: false });
  }));
  it("5 ta yetkazilgan buyurtmadan keyin galochka, bekor qilingani hisoblanmaydi, admin qo'lda ham beradi", () => withSim(async (s) => {
    await seeded(s);
    const a = api(s);
    const boot = async (id: number) => (await a.call(user(id), "boot", {})) as any;
    const buy = async (n: number, steps: string[]) => {
      const o = await a.call(user(ANN), "order", order({ key: `key-3000${n}` })) as any;
      s.calls = [];
      for (const status of steps) await a.call(user(OWNER), "a.moveOrder", { id: o.id, status });
    };
    const DONE = ["accepted", "cooking", "delivering", "done"];
    await buy(0, ["rejected"]);
    for (let i = 1; i < 5; i++) await buy(i, DONE);
    expect(await boot(ANN)).toMatchObject({ verified: false, toVerify: 1 });
    expect(s.to(ANN)).not.toContain("tasdiqlangan");
    await buy(5, DONE);
    expect(s.to(ANN)).toContain("tasdiqlangan mijozsiz");
    expect(await boot(ANN)).toMatchObject({ verified: true, toVerify: 0 });
    expect(await a.call(user(OWNER), "a.history", { q: "" })).toMatchObject([{ verified: true, uid: ANN }, {}, {}, {}, {}, {}]);
    await a.call(user(OWNER), "a.verify", { id: ANN, on: false });
    expect((await boot(ANN)).verified).toBe(false);
    await a.call(user(OWNER), "a.verify", { id: ANN, on: true });
    await boot(BOB);
    await a.call(user(OWNER), "a.verify", { id: BOB, on: true });
    expect((await boot(BOB)).verified).toBe(true);
    expect(await a.call(user(OWNER), "a.customers", { q: "" })).toMatchObject({ more: false, list: [{ id: ANN, done: 5, verified: true }, {}, {}] });
    expect(await a.call(user(OWNER), "a.customers", { q: "U3" })).toMatchObject({ list: [{ id: BOB, done: 0, verified: true }] });
    expect(await err(a.call(user(ANN), "a.customers", { q: "" }) as any)).toContain("Ruxsat");
    await a.call(user(OWNER), "a.savePost", { text: "Post" });
    expect(await a.call(user(BOB), "comment", { id: 1, text: "Zo'r" })).toMatchObject({ list: [{ verified: true }] });
  }));
  it("profil: o'zi yozgan ism saqlanadi, tarix sahifalanadi, promokodlar", () => withSim(async (s) => {
    await seeded(s);
    const a = api(s);
    await a.call(user(ANN), "boot", {});
    expect(await err(a.call(user(ANN), "profile", { name: " ", phone: "901234567" }))).toContain("Ism");
    await a.call(user(ANN), "profile", { name: "Anora", phone: "90 765 43 21" });
    expect(await a.call(user(ANN), "boot", {})).toMatchObject({ name: "Anora", phone: "+998907654321" });
    await a.call({ id: BOB, name: "Eski" }, "profile", { name: "Eski", phone: "901234567" });
    expect(await a.call({ id: BOB, name: "Yangi" }, "boot", {})).toMatchObject({ name: "Yangi" });

    await a.call(user(OWNER), "a.addPromo", { code: "OCHIQ", percent: 10, min_order: 0, visible: true });
    await a.call(user(OWNER), "a.addPromo", { code: "YOPIQ", percent: 20, min_order: 0 });
    expect(await a.call(user(ANN), "promos", {})).toMatchObject([{ code: "OCHIQ", used: false }]);
    await a.call(user(ANN), "order", order({ promo: "YOPIQ", total: 63000 }));
    expect(await a.call(user(ANN), "promos", {})).toMatchObject([{ code: "OCHIQ", used: false }, { code: "YOPIQ", used: true }]);
    await a.call(user(OWNER), "a.togglePromo", { code: "OCHIQ" });
    expect(await a.call(user(BOB), "promos", {})).toEqual([]);

    for (let i = 0; i < 20; i++) await a.call(user(ANN), "order", order({ key: `more-${1000 + i}` }));
    const first = await a.call(user(ANN), "history", {}) as any;
    expect([first.list.length, first.more, first.list[0].id]).toEqual([20, true, 21]);
    expect(await a.call(user(ANN), "history", { before: first.list.at(-1).id })).toMatchObject({ more: false, list: [{ id: 1 }] });
    expect(await a.call(user(BOB), "history", {})).toEqual({ more: false, list: [] });
  }));
  it("saqlangan manzillar faqat egasiniki, xaritani faqat admin ko'radi", () => withSim(async (s) => {
    await seeded(s);
    const a = api(s);
    const home = { label: "Uy", address: "", lat: 41.3, lon: 69.2 };
    expect(await err(a.call(user(ANN), "savePlace", { label: "Uy", address: "Chilonzor" }))).toContain("xaritada");
    expect(await a.call(user(ANN), "savePlace", home)).toMatchObject([{ id: 1, label: "Uy" }]);
    expect(await err(a.call(user(BOB), "savePlace", { ...home, id: 1, label: "Meniki" }))).toContain("topilmadi");
    await a.call(user(BOB), "deletePlace", { id: 1 });
    expect(await a.call(user(ANN), "savePlace", { ...home, id: 1, label: "Ish" })).toMatchObject([{ id: 1, label: "Ish" }]);
    for (let i = 0; i < 9; i++) await a.call(user(ANN), "savePlace", home);
    expect(await err(a.call(user(ANN), "savePlace", home))).toContain("10");

    await a.call(user(ANN), "order", order({ address: "", lat: 41.3, lon: 69.2 }));
    await a.call(user(ANN), "order", order({ key: "key-00002" }));
    await a.call(user(ANN), "order", order({ key: "key-00003", type: "pickup", total: 60000, lat: 41.3, lon: 69.2 }));
    for (const m of ["a.map", "a.setGeo", "a.togglePromo"]) expect(await err(a.call(user(ANN), m, home))).toContain("Ruxsat");
    await a.call(user(OWNER), "a.setGeo", { lat: 41.31, lon: 69.28 });
    expect(await a.call(user(OWNER), "a.map", { period: "active" })).toMatchObject({ cafe: { lat: 41.31, lon: 69.28 }, missing: 1, orders: [{ id: 1, geo: { lat: 41.3, lon: 69.2 } }] });
    for (const st of ["accepted", "cooking", "delivering", "done"]) s.store.moveOrder(1, st as any);
    expect(await a.call(user(OWNER), "a.map", { period: "active" })).toMatchObject({ orders: [] });
    expect(await a.call(user(OWNER), "a.map", { period: "today" })).toMatchObject({ orders: [{ id: 1, status: "done" }] });
    expect((await a.call(user(ANN), "history", {}) as any).list[0]).not.toHaveProperty("geo");
  }));
  it("vaqtga buyurtma, mashhurlar, manzillar, baho", () => withSim(async (s) => {
    await seeded(s);
    const a = api(s);
    const due = s.store.dueSlots();
    expect(fmtDateTime(due[0]!)).toBe("23.12 15:00");
    expect(await err(a.call(user(ANN), "order", order({ due: due[0]! + 1 })))).toContain("vaqt");
    await a.call(user(ANN), "order", order({ due: due[0] }));
    expect(s.to(OWNER)).toContain("23.12 15:00");
    const boot = await a.call(user(ANN), "boot", {}) as any;
    expect(boot).toMatchObject({ popular: [1], addresses: ["Chilonzor 5"], phone: "+998901234567", admin: false });
    expect(await err(a.call(user(ANN), "review", { id: 1, stars: 5 }))).not.toBe("ok");
    for (const st of ["accepted", "cooking", "delivering", "done"]) await a.call(user(OWNER), "a.moveOrder", { id: 1, status: st });
    expect(await err(a.call(user(BOB), "review", { id: 1, stars: 5 }))).not.toBe("ok");
    await a.call(user(ANN), "review", { id: 1, stars: 5, text: "Zo'r" });
    expect(await err(a.call(user(ANN), "review", { id: 1, stars: 1 }))).not.toBe("ok");
    expect(await a.call(user(OWNER), "a.reviews", {})).toMatchObject({ n: 1, avg: 5 });
    expect(await a.call(user(OWNER), "a.history", { q: "9012345" })).toHaveLength(1);
    expect(await a.call(user(OWNER), "a.history", { q: "yoq" })).toHaveLength(0);
  }));
  it("bron va bir martalik eslatma", () => withSim(async (s) => {
    await seeded(s);
    const a = api(s);
    const at = s.store.bookDays()[0]!.slots.find((t) => fmtDateTime(t).endsWith("19:00"))!;
    const req = { key: "book-0001", at, guests: 4, phone: "901234567", comment: "" };
    await a.call(user(ANN), "book", req); await a.call(user(ANN), "book", req);
    expect(s.store.activeBookings()).toHaveLength(1);
    expect(await err(a.call(user(ANN), "book", { ...req, key: "book-0002", at: at + 1 }))).toContain("vaqt");
    await a.call(user(OWNER), "a.confirmBooking", { id: 1, table: 1 });
    expect(s.store.nextJob()).toBe(at - 2 * 3600_000);
    s.now = at - 2 * 3600_000; s.calls = [];
    await runJobs(s.bot.api, s.store); await runJobs(s.bot.api, s.store);
    expect(s.calls.filter((c) => c.chat_id === ANN)).toHaveLength(1);
    expect(s.store.nextJob()).toBeNull();
  }));
  it("ommaviy xabar hammaga bir martadan boradi", () => withSim(async (s) => {
    await seeded(s);
    for (let i = 100; i < 145; i++) s.store.touchUser(i, "M");
    const a = api(s);
    await a.call(user(OWNER), "a.broadcast", { text: "Chegirma <b>" });
    expect(await err(a.call(user(OWNER), "a.broadcast", { text: "Yana" }))).not.toBe("ok");
    s.calls = [];
    for (let i = 0; i < 5; i++) await runJobs(s.bot.api, s.store);
    expect(new Set(s.calls.map((c) => c.chat_id)).size).toBe(46);
    expect(s.calls).toHaveLength(46);
    expect(s.store.broadcasts()[0]).toMatchObject({ sent: 46, done: 1 });
  }));
});
