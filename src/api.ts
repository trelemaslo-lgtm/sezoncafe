import { type Api, InputFile } from "grammy";
import { bookingAdminKeyboard, BOOKING_ACTION, notifyBooking, notifyOrder, ORDER_ACTION, orderAdminKeyboard, parseSetting, SETTINGS } from "./admin";
import { MAX_GUESTS, orderProblem } from "./customer";
import { BOOKING_STATUS, bookingText, esc, money, ORDER_STATUS, orderText, parsePhone, receiptText } from "./format";
import {
  BADGES, type Booking, type BookingStatus, type Item, nextBookingStatuses, nextOrderStatuses, type Order, type OrderStatus, type SettingKey, type Store,
} from "./store";
import { DAY, dayLabel, dayStart, fmtDate, fmtDateTime, fmtTime } from "./time";
import { notify, notifyAdmins } from "./ui";

/** Foydalanuvchiga ko'rsatiladigan xato. */
export class ApiError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

const enc = new TextEncoder();
async function hmac(key: BufferSource, data: string): Promise<ArrayBuffer> {
  const k = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return crypto.subtle.sign("HMAC", k, enc.encode(data));
}
const toHex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");

export async function signInitData(params: URLSearchParams, token: string): Promise<string> {
  const check = [...params].filter(([k]) => k !== "hash").map(([k, v]) => `${k}=${v}`).sort().join("\n");
  return toHex(await hmac(await hmac(enc.encode("WebAppData"), token), check));
}

/** Telegram imzolagan initData'ni tekshiradi. Imzo noto'g'ri yoki eskirgan bo'lsa null. */
export async function verifyInitData(raw: string, token: string, now: number): Promise<{ id: number; name: string } | null> {
  const p = new URLSearchParams(raw);
  const hash = p.get("hash");
  if (!hash || (await signInitData(p, token)) !== hash) return null;
  const age = now - Number(p.get("auth_date")) * 1000;
  if (!(age < DAY)) return null;
  try {
    const u = JSON.parse(p.get("user") ?? "");
    if (!Number.isSafeInteger(u.id)) return null;
    return { id: u.id, name: [u.first_name, u.last_name].filter(Boolean).join(" ").slice(0, 60) || "Mijoz" };
  } catch {
    return null;
  }
}

type Args = Record<string, unknown>;
const bad = (m: string): never => { throw new ApiError(m); };
const int = (v: unknown, min = 1, max = Number.MAX_SAFE_INTEGER): number =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : bad("Noto'g'ri qiymat");
const str = (v: unknown, max: number, what: string, min = 0): string => {
  const s = typeof v === "string" ? v.trim() : "";
  return s.length < min || s.length > max ? bad(min ? `${what}: ${min}–${max} belgi bo'lsin` : `${what} juda uzun`) : s;
};
const phoneArg = (v: unknown) => parsePhone(typeof v === "string" ? v : "") ?? bad("Telefon raqamini to'liq yozing, masalan 90 123 45 67");
const codeArg = (v: unknown) => {
  const c = str(v, 20, "Promokod", 2).toUpperCase();
  return /^[\p{L}\d]+$/u.test(c) ? c : bad("Promokod faqat harf va raqamdan iborat bo'lsin");
};
const geoArg = (a: Args) => typeof a.lat === "number" && typeof a.lon === "number" && Math.abs(a.lat) <= 90 && Math.abs(a.lon) <= 180
  ? { lat: a.lat, lon: a.lon } : null;
const HISTORY_PAGE = 20;
const keyArg = (v: unknown) => str(v, 64, "Kalit", 8);

export function createApi(store: Store, tg: Api) {
  const itemView = (i: Item) => ({
    id: i.id, category_id: i.category_id, name: i.name, price: i.price, description: i.description, available: !!i.available, badges: i.badges ? i.badges.split(",") : [],
    photo: i.photo ? `/photo/${i.id}?v=${i.photo.slice(-10)}` : null,
  });
  const strip = (label: string) => label.replace(/^\P{L}+/u, "");
  const orderView = (o: Order, admin: boolean) => ({
    id: o.id, type: o.type, address: o.address, comment: o.comment, pay: o.pay, lines: o.lines, delivery_fee: o.delivery_fee, total: o.total,
    status: o.status, label: strip(ORDER_STATUS[o.status]), at: fmtDateTime(o.created_at),
    discount: o.discount, promo: o.promo, due: o.due_at && fmtDateTime(o.due_at), stars: o.stars,
    ...(admin
      ? { user: o.user_name, phone: o.phone, geo: o.lat == null ? null : { lat: o.lat, lon: o.lon },
          next: nextOrderStatuses(o).map((s) => ({ status: s, label: strip(ORDER_ACTION[s]) })) }
      : { canCancel: o.status === "new" }),
  });
  const bookingView = (b: Booking, admin: boolean) => ({
    id: b.id, at: fmtDateTime(b.starts_at), guests: b.guests, comment: b.comment, table: b.table_name, status: b.status, label: strip(BOOKING_STATUS[b.status]),
    ...(admin
      ? { user: b.user_name, phone: b.phone, next: nextBookingStatuses(b.status).map((s) => ({ status: s, label: strip(BOOKING_ACTION[s]) })),
          tables: b.status === "new" ? store.freeTables(b) : [] }
      : { canCancel: ["new", "confirmed"].includes(b.status) && b.starts_at > store.clock() }),
  });

  type Handler = (a: Args, user: number) => unknown;

  const customer: Record<string, Handler> = {
    boot: (_a, user) => {
      const s = store.settings();
      const role = store.role(user);
      return {
        cafe: {
          name: s.name, phone: s.phone, address: s.address, open: s.open_time, close: s.close_time, card: s.card,
          delivery_fee: Number(s.delivery_fee), free_from: Number(s.free_from), min_order: Number(s.min_order),
          block: store.orderBlock(), bookings: s.bookings_open === "1", geo: store.cafeGeo(),
        },
        menu: store.menu().map((c) => ({ id: c.id, name: c.name, items: c.items.map(itemView) })),
        cart: Object.fromEntries(store.cart(user).map((l) => [l.item_id, l.qty])),
        phone: store.user(user)?.phone ?? "", name: store.user(user)?.name ?? "",
        places: store.places(user), orderCount: store.orderCount(user),
        favorites: store.favorites(user), popular: store.popular(), addresses: store.addresses(user),
        due: store.dueSlots().map((at) => ({ at, label: fmtTime(at) })),
        admin: store.isAdmin(user), owner: role === "owner",
      };
    },
    phone: (_a, user) => store.user(user)?.phone ?? "",
    profile: (a, user) => store.setProfile(user, str(a.name, 60, "Ism", 1), phoneArg(a.phone)),
    savePlace: (a, user) => {
      const geo = geoArg(a) ?? bad("Joyni xaritada belgilang");
      const place = { id: a.id == null ? null : int(a.id), label: str(a.label, 30, "Nom", 1), address: str(a.address, 300, "Manzil"), ...geo };
      if (!store.savePlace(user, place)) bad(place.id === null ? "10 tagacha manzil saqlash mumkin, keraksizini o'chiring." : "Manzil topilmadi");
      return store.places(user);
    },
    deletePlace: (a, user) => { store.deletePlace(user, int(a.id)); return store.places(user); },
    promos: (_a, user) => store.userPromos(user).map((p) => ({ ...p, used: !!p.used })),
    history: (a, user) => {
      const list = store.orderPage(user, a.before == null ? Number.MAX_SAFE_INTEGER : int(a.before), HISTORY_PAGE + 1);
      return { more: list.length > HISTORY_PAGE, list: list.slice(0, HISTORY_PAGE).map((o) => orderView(o, false)) };
    },
    setCart: (a, user) => store.setCart(user, int(a.item), int(a.qty, 0, 50)),
    favorite: (a, user) => store.setFavorite(user, int(a.item), a.on === true),
    promo: (a, user) => {
      const p = store.promoFor(user, codeArg(a.code));
      return p ?? bad("Bunday promokod yo'q yoki siz uni ishlatgansiz.");
    },
    review: async (a, user) => {
      const id = int(a.id), stars = int(a.stars, 1, 5), text = str(a.text, 500, "Fikr");
      if (!store.addReview(id, user, stars, text)) throw new ApiError("Bu buyurtmani baholab bo'lmaydi.", 409);
      await notifyAdmins(tg, store, `${"⭐️".repeat(stars)} Buyurtma №${id}${text ? `\n${esc(text)}` : ""}`);
    },
    order: async (a, user) => {
      const key = keyArg(a.key);
      const again = store.orderByKey(user, key);
      if (again) return orderView(again, false);
      const type = a.type === "delivery" || a.type === "pickup" ? a.type : bad("Qanday olishingizni tanlang");
      const pay = a.pay === "cash" || a.pay === "card" ? a.pay : bad("To'lov turini tanlang");
      const phone = phoneArg(a.phone);
      const comment = str(a.comment, 300, "Izoh");
      const geo = geoArg(a);
      let address = "";
      if (type === "delivery") {
        address = str(a.address, 300, "Manzil");
        if (!geo && address.length < 5) bad("Manzilni yozing yoki joylashuvni yuboring");
        address ||= "Xaritadagi joylashuv";
      }
      const due = a.due == null ? undefined : int(a.due);
      const code = a.promo ? codeArg(a.promo) : null;
      if (!Array.isArray(a.lines) || a.lines.length > 100) bad("Savat noto'g'ri");
      const lines = (a.lines as unknown[]).map((l) => {
        const x = (l ?? {}) as Args;
        return { item: int(x.item), qty: int(x.qty, 1, 50) };
      });
      // Bu yerdan createOrder'gacha await yo'q: tekshiruv va yaratish bir butun.
      store.clearCart(user);
      for (const l of lines) store.setCart(user, l.item, l.qty);
      const problem = orderProblem(store, user);
      if (problem) bad(problem);
      const cart = store.cart(user);
      if (cart.length !== new Set(lines.map((l) => l.item)).size) throw new ApiError("Ba'zi taomlar tugab qoldi. Savatni tekshirib, qayta yuboring.", 409);
      if (due && !store.dueSlots().includes(due)) throw new ApiError("Tanlangan vaqt endi mavjud emas, boshqasini tanlang.", 409);
      const promo = code ? store.promoFor(user, code) : null;
      const { sum } = store.totals(cart, type);
      if (code && !promo) bad("Promokod endi ishlamaydi, uni olib tashlang.");
      if (promo && sum < promo.min_order) bad(`Promokod ${money(promo.min_order)} dan boshlab ishlaydi.`);
      if (store.totals(cart, type, promo).total !== a.total) throw new ApiError("Narx o'zgardi. Yangi hisobni tekshirib, qayta yuboring.", 409);
      store.setPhone(user, phone);
      store.setState(user, null);
      const o = store.createOrder(user, { k: "order", step: "confirm", type, pay, phone, comment, address, due, promo: promo?.code, ...(type === "delivery" && geo ? geo : {}) }, key);
      await notifyAdmins(tg, store, orderText(o, true), orderAdminKeyboard(o));
      await notify(tg, user, receiptText(o, store.settings().name));
      return orderView(o, false);
    },
    slots: () => store.bookDays().map((d) => ({ label: dayLabel(d.day, store.clock()), slots: d.slots.map((at) => {
      const hour = (at - d.day) / 3600_000; // yarim tundan keyingi vaqt 24 dan katta, ya'ni kechqurunga kiradi
      return { at, label: fmtTime(at), part: hour < 12 ? "am" : hour < 17 ? "day" : "eve" };
    }) })),
    book: async (a, user) => {
      const key = keyArg(a.key);
      const again = store.bookingByKey(user, key);
      if (again) return bookingView(again, false);
      if (store.settings().bookings_open !== "1") bad("Hozircha bron qabul qilmayapmiz.");
      const at = int(a.at);
      if (!store.bookDays().some((d) => d.slots.includes(at))) throw new ApiError("Bu vaqt endi mavjud emas, boshqasini tanlang.", 409);
      const guests = int(a.guests, 1, MAX_GUESTS);
      const phone = phoneArg(a.phone);
      const comment = str(a.comment, 300, "Izoh");
      store.setPhone(user, phone);
      const b = store.createBooking(user, { at, guests, phone, comment }, key);
      await notifyAdmins(tg, store, bookingText(b, true), bookingAdminKeyboard(b));
      return bookingView(b, false);
    },
    mine: (_a, user) => ({
      orders: store.userOrders(user).map((o) => orderView(o, false)), bookings: store.userBookings(user).map((b) => bookingView(b, false)),
    }),
    cancelOrder: async (a, user) => {
      const o = store.cancelOwnOrder(int(a.id), user);
      if (!o) throw new ApiError("Buyurtma allaqachon qabul qilingan. Bekor qilish uchun qo'ng'iroq qiling.", 409);
      await notifyAdmins(tg, store, `Mijoz bekor qildi:\n\n${orderText(o, true)}`);
    },
    cancelBooking: async (a, user) => {
      const b = store.cancelOwnBooking(int(a.id), user);
      if (!b) throw new ApiError("Bu bronni bekor qilib bo'lmaydi.", 409);
      await notifyAdmins(tg, store, `Mijoz bekor qildi:\n\n${bookingText(b, true)}`);
    },
  };

  const stale = () => new ApiError("Holat allaqachon o'zgargan.", 409);
  const priceArg = (v: unknown) => int(v, 1, 999_999_999);
  const admin: Record<string, Handler> = {
    "a.home": () => {
      const o = store.activeOrders(), b = store.activeBookings(), s = store.settings();
      const { revenue, total } = store.stats(dayStart(store.clock()));
      return {
        orders: o.length, newOrders: o.filter((x) => x.status === "new").length,
        bookings: b.length, newBookings: b.filter((x) => x.status === "new").length,
        revenue, total, orders_open: s.orders_open === "1", bookings_open: s.bookings_open === "1",
      };
    },
    "a.orders": () => store.activeOrders().map((o) => orderView(o, true)),
    "a.moveOrder": async (a) => {
      const o = store.moveOrder(int(a.id), a.status as OrderStatus);
      if (!o) throw stale();
      await notifyOrder(tg, store, o);
    },
    "a.bookings": () => store.activeBookings().map((b) => bookingView(b, true)),
    "a.confirmBooking": async (a) => {
      const b = store.confirmBooking(int(a.id), a.table == null ? null : int(a.table));
      if (b === "taken") throw new ApiError("Bu stol band bo'lib qoldi, boshqasini tanlang.", 409);
      if (!b) throw stale();
      await notifyBooking(tg, store, b);
    },
    "a.moveBooking": async (a) => {
      if (a.status === "confirmed") bad("Stolni tanlang");
      const b = store.moveBooking(int(a.id), a.status as Exclude<BookingStatus, "confirmed">);
      if (!b) throw stale();
      await notifyBooking(tg, store, b);
    },
    "a.menu": () => store.categories(false).map((c) => ({ id: c.id, name: c.name, visible: !!c.visible, items: store.items(c.id, false).map(itemView) })),
    "a.saveCategory": (a) => {
      const name = str(a.name, 60, "Nom", 1);
      if (a.id == null) return store.addCategory(name).id;
      store.renameCategory(int(a.id), name);
      return a.id;
    },
    "a.toggleCategory": (a) => store.toggleCategory(int(a.id)),
    "a.deleteCategory": (a) => store.deleteCategory(int(a.id)),
    "a.saveItem": (a) => {
      const name = str(a.name, 60, "Nom", 1), price = priceArg(a.price), description = str(a.description, 700, "Tavsif");
      let id: number;
      if (a.id == null) {
        const cat = int(a.category);
        if (!store.category(cat)) bad("Bo'lim topilmadi");
        id = store.addItem(cat, name, price).id;
      } else {
        id = int(a.id);
        if (!store.item(id)) bad("Taom topilmadi");
        store.updateItem(id, "name", name);
        store.updateItem(id, "price", price);
      }
      store.updateItem(id, "description", description);
      if (Array.isArray(a.badges)) store.updateItem(id, "badges", BADGES.filter((b) => (a.badges as unknown[]).includes(b)).join(","));
      if (a.dropPhoto === true) store.updateItem(id, "photo", null);
      return id;
    },
    "a.toggleItem": (a) => store.toggleItem(int(a.id)),
    "a.deleteItem": (a) => store.deleteItem(int(a.id)),
    "a.tables": () => store.tables(),
    "a.addTable": (a) => store.addTable(str(a.name, 60, "Nom", 1), int(a.seats, 1, 999)),
    "a.deleteTable": (a) => { if (!store.deleteTable(int(a.id))) bad("Bu stolda kelgusi bron bor, avval uni yoping."); },
    "a.settings": () => {
      const s = store.settings();
      return {
        fields: SETTINGS.map(([key, label, kind]) => ({ key, label, kind, value: s[key] })),
        orders_open: s.orders_open === "1", bookings_open: s.bookings_open === "1",
      };
    },
    "a.saveSettings": (a) => {
      const ready: [SettingKey, string][] = SETTINGS.filter(([k]) => a[k] !== undefined).map(([k, label]) => {
        const v = parseSetting(k, String(a[k]).trim());
        return [k, v === null || (k === "name" && !v) ? bad(`${label}: qiymat noto'g'ri`) : v];
      });
      for (const [k, v] of ready) store.setSetting(k, v);
    },
    "a.toggle": (a) => {
      const key = a.key === "orders_open" || a.key === "bookings_open" ? a.key : bad("Noto'g'ri sozlama");
      store.setSetting(key, a.on === true ? "1" : "0");
    },
    "a.stats": () => {
      const today = dayStart(store.clock());
      return {
        periods: [["Bugun", 0], ["7 kun", 6], ["30 kun", 29]].map(([label, d]) => ({ label, ...store.stats(today - Number(d) * DAY) })),
        daily: store.daily().map((d) => ({ label: fmtDate(d.day), revenue: d.revenue })),
        customers: store.customerCount(),
      };
    },
    "a.history": (a) => store.history(str(a.q, 60, "Qidiruv")).map((o) => orderView(o, true)),
    "a.promos": () => store.promos(),
    "a.addPromo": (a) => {
      if (!store.addPromo(codeArg(a.code), int(a.percent, 1, 90), int(a.min_order, 0, 999_999_999), a.visible === true)) bad("Bu kod allaqachon bor.");
    },
    "a.togglePromo": (a) => store.togglePromo(codeArg(a.code)),
    /** Buyurtmachilar joylashuvi. missing: manzili faqat matn bilan yozilgan buyurtmalar soni. */
    "a.map": (a) => {
      const today = dayStart(store.clock());
      const list = store.deliveries(a.period === "today" ? today : a.period === "month" ? today - 29 * DAY : null);
      return { cafe: store.cafeGeo(), missing: list.filter((o) => o.lat == null).length, orders: list.filter((o) => o.lat != null).map((o) => orderView(o, true)) };
    },
    "a.setGeo": (a) => {
      const g = geoArg(a) ?? bad("Joyni xaritada belgilang");
      store.setSetting("geo", `${g.lat},${g.lon}`);
    },
    "a.deletePromo": (a) => store.deletePromo(codeArg(a.code)),
    "a.reviews": () => {
      const r = store.reviews();
      return { ...r, list: r.list.map((x) => ({ ...x, at: fmtDateTime(x.created_at) })) };
    },
    "a.broadcasts": () => ({ customers: store.customerCount(), list: store.broadcasts().map((b) => ({ ...b, at: fmtDateTime(b.created_at) })) }),
    "a.admins": () => store.admins(),
  };
  const owner: Record<string, Handler> = {
    "a.broadcast": (a) => { if (!store.addBroadcast(str(a.text, 2000, "Xabar", 3))) bad("Oldingi xabar hali yuborilmoqda, tugashini kuting."); },
    "a.invite": () => store.createInvite("admin"),
    "a.removeAdmin": (a) => store.removeStaff(int(a.id)),
  };

  return {
    async call(user: { id: number; name: string }, method: string, args: Args): Promise<unknown> {
      store.touchUser(user.id, user.name);
      const own = <T extends object>(o: T, k: string) => (Object.hasOwn(o, k) ? (o as Record<string, Handler>)[k] : undefined);
      let h = own(customer, method);
      if (!h && store.isAdmin(user.id)) h = own(admin, method);
      if (!h && store.role(user.id) === "owner") h = own(owner, method);
      if (!h) throw new ApiError("Ruxsat yo'q", 403);
      return h(args, user.id);
    },
    /** Rasm Telegram'da saqlanadi: adminga ovozsiz yuborib file_id olinadi, xabar darhol o'chiriladi. */
    async uploadPhoto(user: number, itemId: number, bytes: Uint8Array): Promise<void> {
      if (!store.isAdmin(user)) throw new ApiError("Ruxsat yo'q", 403);
      if (!store.item(itemId)) bad("Taom topilmadi");
      const m = await tg.sendPhoto(user, new InputFile(bytes, "photo.jpg"), { disable_notification: true });
      const id = m.photo?.at(-1)?.file_id;
      if (id) store.updateItem(itemId, "photo", id);
      await tg.deleteMessage(user, m.message_id).catch(() => {});
    },
  };
}
