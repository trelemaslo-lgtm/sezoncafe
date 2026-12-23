import { type Api, InputFile } from "grammy";
import { addAdmin, bookingAdminKeyboard, BOOKING_ACTION, meet, notifyBooking, notifyOrder, ORDER_ACTION, orderAdminKeyboard, parseSetting, parseUsername, SETTINGS } from "./admin";
import { cafeSays, customerSays } from "./chat";
import { MAX_GUESTS, orderProblem } from "./customer";
import { BOOKING_STATUS, bookingText, esc, money, orderStatus, orderText, parsePhone, receiptText } from "./format";
import {
  BADGES, type Booking, type BookingStatus, type Comment, type Item, type ItemOption, type Message, type Part, nextBookingStatuses, nextOrderStatuses, type Order, type OrderStatus, POST_LIFE, type Post, type SettingKey, type Store, STORY_LIFE, VERIFY_ORDERS,
} from "./store";
import { ago, DAY, dayLabel, dayStart, fmtDate, fmtDateTime, fmtTime } from "./time";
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
export async function verifyInitData(raw: string, token: string, now: number): Promise<{ id: number; name: string; username: string | null } | null> {
  const p = new URLSearchParams(raw);
  const hash = p.get("hash");
  if (!hash || (await signInitData(p, token)) !== hash) return null;
  const age = now - Number(p.get("auth_date")) * 1000;
  if (!(age < DAY)) return null;
  try {
    const u = JSON.parse(p.get("user") ?? "");
    if (!Number.isSafeInteger(u.id)) return null;
    return { id: u.id, name: [u.first_name, u.last_name].filter(Boolean).join(" ").slice(0, 60) || "Mijoz", username: typeof u.username === "string" ? u.username : null };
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
const HISTORY_PAGE = 20, POST_PAGE = 10, COMMENT_PAGE = 30, CHAT_PAGE = 40;
const LAST = Number.MAX_SAFE_INTEGER;
const optsArg = (v: unknown) => (v == null || v === "" ? "" : typeof v === "string" && /^\d{1,4}(\.\d{1,4}){0,30}$/.test(v)
  ? [...new Set(v.split(".").map(Number))].sort((a, b) => a - b).join(".") : bad("Noto'g'ri qo'shimcha"));
const listArg = (v: unknown, max: number, what: string): Args[] =>
  Array.isArray(v) && v.length <= max ? v.map((x) => (x ?? {}) as Args) : bad(`${what} juda ko'p`);
const keyArg = (v: unknown) => str(v, 64, "Kalit", 8);

export function createApi(store: Store, tg: Api, appUrl: string) {
  const itemView = (i: Item) => ({
    id: i.id, category_id: i.category_id, name: i.name, price: i.price, description: i.description, available: !!i.available, badges: i.badges ? i.badges.split(",") : [],
    options: store.options(i),
    parts: store.parts(i).map((p) => { const x = store.item(p.item); return { id: p.item, qty: p.qty, name: x?.name ?? "O'chirilgan taom", price: x?.price ?? 0, available: !!x?.available }; }),
    photo: i.photo ? `/photo/${i.id}?v=${i.photo.slice(-10)}` : null,
  });
  const strip = (label: string) => label.replace(/^\P{L}+/u, "");
  const orderView = (o: Order, admin: boolean) => ({
    id: o.id, type: o.type, address: o.address, table: o.table_name, comment: o.comment, pay: o.pay, lines: o.lines, delivery_fee: o.delivery_fee, total: o.total,
    status: o.status, label: strip(orderStatus(o)), at: fmtDateTime(o.created_at),
    discount: o.discount, promo: o.promo, due: o.due_at && fmtDateTime(o.due_at), stars: o.stars,
    ...(admin
      ? { uid: o.user_id, verified: !!o.verified, user: o.user_name, phone: o.phone, geo: o.lat == null ? null : { lat: o.lat, lon: o.lon },
          next: nextOrderStatuses(o).map((s) => ({ status: s, label: strip(ORDER_ACTION[s]) })) }
      : { canCancel: o.status === "new" }),
  });
  const bookingView = (b: Booking, admin: boolean) => ({
    id: b.id, at: fmtDateTime(b.starts_at), guests: b.guests, comment: b.comment, table: b.table_name, status: b.status, label: strip(BOOKING_STATUS[b.status]),
    ...(admin
      ? { uid: b.user_id, verified: !!b.verified, user: b.user_name, phone: b.phone, next: nextBookingStatuses(b.status).map((s) => ({ status: s, label: strip(BOOKING_ACTION[s]) })),
          tables: b.status === "new" ? store.freeTables(b) : [] }
      : { canCancel: ["new", "confirmed"].includes(b.status) && b.starts_at > store.clock() }),
  });

  const postView = (p: Post, user: number) => ({
    id: p.id, text: p.text, item: p.item_id, at: ago(p.created_at, store.clock()), likes: p.likes, liked: !!p.liked, comments: p.comments,
    photo: p.photo ? `/postphoto/${p.id}?v=${p.photo.slice(-10)}` : null,
    ...(store.isAdmin(user) ? { left: Math.max(1, Math.ceil((p.created_at + POST_LIFE - store.clock()) / DAY)) } : {}),
  });
  const commentView = (c: Comment, user: number) => ({
    id: c.id, name: c.official ? store.settings().name : c.user_name, official: !!c.official, verified: !c.official && !!c.verified, text: c.text, at: ago(c.created_at, store.clock()),
    canDelete: c.user_id === user || store.isAdmin(user),
  });
  const storyViews = (user: number) => store.stories(user).map((s) => ({
    id: s.id, text: s.text, item: s.item_id, at: ago(s.created_at, store.clock()), until: s.created_at + STORY_LIFE, seen: !!s.seen,
    photo: `/story/${s.id}`, ...(store.isAdmin(user) ? { views: s.views } : {}),
  }));
  /** Yuklangan rasmning Telegram'dagi belgisi (postphoto/new javobi). */
  const photoArg = (v: unknown) => typeof v === "string" && /^[\w-]{8,250}$/.test(v) ? v : bad("Rasm noto'g'ri");
  const itemArg = (v: unknown) => v == null ? null : store.item(int(v))?.id ?? bad("Taom topilmadi");
  /** Suhbat bo'lagi. side: so'rayotgan tomon ("u" mijoz, "a" admin); ko'rgani uchun xabarlar o'qilgan bo'ladi. */
  const chat = (user: number, side: "u" | "a", a: Args) => {
    store.readChat(user, side);
    const list = store.messages(user, a.after != null ? { after: int(a.after, 0) } : a.before != null ? { before: int(a.before) } : {}, CHAT_PAGE + 1);
    const more = a.after == null && list.length > CHAT_PAGE;
    return {
      more, seen: store.seenUpTo(user, side),
      list: (more ? list.slice(1) : list).map((m: Message) => ({ id: m.id, cafe: m.admin_id !== null, text: m.text, at: fmtTime(m.created_at),
        day: dayStart(m.created_at) === dayStart(store.clock()) ? "Bugun" : fmtDate(m.created_at), ...(side === "a" && m.admin_name ? { by: m.admin_name } : {}) })),
    };
  };
  const customerView = (id: number) => { const u = store.customer(id) ?? bad("Mijoz topilmadi"); return { ...u, verified: !!u.verified }; };
  const livePost = (v: unknown, user: number) => store.post(int(v), user) ?? bad("Bu post endi yo'q.");
  const thread = (id: number, user: number, before: number) => {
    const list = store.comments(id, before, COMMENT_PAGE + 1);
    return { more: list.length > COMMENT_PAGE, list: list.slice(0, COMMENT_PAGE).map((c) => commentView(c, user)) };
  };

  type Handler = (a: Args, user: number) => unknown;

  const customer: Record<string, Handler> = {
    boot: (a, user) => {
      const s = store.settings();
      const role = store.role(user);
      return {
        cafe: {
          name: s.name, phone: s.phone, address: s.address, open: s.open_time, close: s.close_time, card: s.card,
          delivery_fee: Number(s.delivery_fee), free_from: Number(s.free_from), min_order: Number(s.min_order),
          block: store.orderBlock(), bookings: s.bookings_open === "1", geo: store.cafeGeo(),
        },
        menu: store.menu().map((c) => ({ id: c.id, name: c.name, items: c.items.map(itemView) })),
        table: typeof a.table === "string" ? store.tableByToken(a.table)?.name ?? null : null,
        cart: Object.fromEntries(store.cart(user).map((l) => [l.opts ? `${l.item_id}:${l.opts}` : l.item_id, l.qty])),
        phone: store.user(user)?.phone ?? "", name: store.user(user)?.name ?? "",
        places: store.places(user), orderCount: store.orderCount(user),
        stories: storyViews(user), newPosts: store.newPosts(user), unread: store.unread(user),
        verified: !!store.customer(user)?.verified, toVerify: Math.max(0, VERIFY_ORDERS - (store.customer(user)?.done ?? 0)),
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
    setCart: (a, user) => store.setCart(user, int(a.item), int(a.qty, 0, 50), optsArg(a.opts)),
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
      const type = a.type === "delivery" || a.type === "pickup" || a.type === "table" ? a.type : bad("Qanday olishingizni tanlang");
      const pay = a.pay === "cash" || a.pay === "card" ? a.pay : bad("To'lov turini tanlang");
      const table = type === "table" ? store.tableByToken(str(a.table, 64, "Stol"))?.name ?? bad("Stol topilmadi. QR kodni qayta skanerlang.") : undefined;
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
        return { item: int(x.item), qty: int(x.qty, 1, 50), opts: optsArg(x.opts) };
      });
      // Bu yerdan createOrder'gacha await yo'q: tekshiruv va yaratish bir butun.
      store.clearCart(user);
      for (const l of lines) store.setCart(user, l.item, l.qty, l.opts);
      const problem = orderProblem(store, user, type);
      if (problem) bad(problem);
      const cart = store.cart(user);
      if (cart.length !== new Set(lines.map((l) => `${l.item}:${l.opts}`)).size) throw new ApiError("Ba'zi taomlar tugab qoldi. Savatni tekshirib, qayta yuboring.", 409);
      if (due && !store.dueSlots().includes(due)) throw new ApiError("Tanlangan vaqt endi mavjud emas, boshqasini tanlang.", 409);
      const promo = code ? store.promoFor(user, code) : null;
      const { sum } = store.totals(cart, type);
      if (code && !promo) bad("Promokod endi ishlamaydi, uni olib tashlang.");
      if (promo && sum < promo.min_order) bad(`Promokod ${money(promo.min_order)} dan boshlab ishlaydi.`);
      if (store.totals(cart, type, promo).total !== a.total) throw new ApiError("Narx o'zgardi. Yangi hisobni tekshirib, qayta yuboring.", 409);
      store.setPhone(user, phone);
      store.setState(user, null);
      const o = store.createOrder(user, { k: "order", step: "confirm", type, pay, phone, comment, address, due, table, promo: promo?.code, ...(type === "delivery" && geo ? geo : {}) }, key);
      await notifyAdmins(tg, store, orderText(o, true), orderAdminKeyboard(o));
      await notify(tg, user, receiptText(o, store.settings().name));
      return orderView(o, false);
    },
    stories: (_a, user) => storyViews(user),
    seeStory: (a, user) => store.seeStory(int(a.id), user),
    unread: (_a, user) => store.unread(user),
    chat: (a, user) => chat(user, "u", a),
    say: async (a, user) => {
      const text = str(a.text, 1000, "Xabar", 1);
      if (!(await customerSays(tg, store, appUrl, user, text, keyArg(a.key)))) throw new ApiError("Juda ko'p xabar yozdingiz. Birozdan keyin davom eting.", 429);
      return chat(user, "u", a);
    },
    posts: (a, user) => {
      const list = store.posts(user, a.before == null ? LAST : int(a.before), POST_PAGE + 1);
      if (a.before == null) store.seePosts(user);
      return { more: list.length > POST_PAGE, list: list.slice(0, POST_PAGE).map((p) => postView(p, user)) };
    },
    post: (a, user) => { const p = livePost(a.id, user); return { ...postView(p, user), thread: thread(p.id, user, LAST) }; },
    comments: (a, user) => thread(livePost(a.id, user).id, user, int(a.before)),
    likePost: (a, user) => { const { id } = livePost(a.id, user); store.likePost(id, user, a.on === true); return store.post(id, user)!.likes; },
    comment: async (a, user) => {
      const p = livePost(a.id, user), text = str(a.text, 500, "Izoh", 1);
      const r = store.addComment(p.id, user, text);
      if (!r) throw new ApiError("Juda ko'p izoh yozdingiz. Birozdan keyin davom eting.", 429);
      if (r === "added" && !store.isAdmin(user))
        await notifyAdmins(tg, store, `💬 <b>${esc(store.user(user)!.name)}</b> postga izoh yozdi:\n${esc(text)}${p.text ? `\n\n<i>Post: ${esc(p.text.slice(0, 80))}</i>` : ""}`);
      return thread(p.id, user, LAST);
    },
    deleteComment: (a, user) => store.deleteComment(int(a.id), user),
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
    "a.home": (_a, user) => {
      const o = store.activeOrders(), b = store.activeBookings(), s = store.settings();
      const { revenue, total } = store.stats(dayStart(store.clock()));
      return {
        orders: o.length, newOrders: o.filter((x) => x.status === "new").length,
        bookings: b.length, newBookings: b.filter((x) => x.status === "new").length,
        revenue, total, unread: store.unread(user), orders_open: s.orders_open === "1", bookings_open: s.bookings_open === "1",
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
      // Hammasi yozishdan oldin tekshiriladi, aks holda taom yarim saqlanib qoladi.
      let options: ItemOption[] | undefined, parts: Part[] | undefined;
      if (a.options !== undefined) {
        const rows = listArg(a.options, 30, "Qo'shimchalar");
        let next = Math.max(0, ...rows.map((o) => (typeof o.id === "number" ? int(o.id, 1, 9999) : 0)));
        options = rows.map((o) => ({ id: typeof o.id === "number" ? o.id : ++next, kind: o.kind === "size" ? "size" : "extra", name: str(o.name, 40, "Qo'shimcha nomi", 1), price: int(o.price, 0, 99_999_999) }));
        if (new Set(options.map((o) => o.id)).size !== options.length) bad("Qo'shimchalar noto'g'ri");
      }
      if (a.parts !== undefined) {
        parts = listArg(a.parts, 15, "Kombo tarkibi").map((p) => ({ item: int(p.item), qty: int(p.qty, 1, 20) }));
        if (parts.reduce((n, p) => n + p.qty, 0) < 2) bad("Komboga kamida ikkita taom qo'shing");
        for (const p of parts) {
          const x = store.item(p.item) ?? bad("Kombodagi taom topilmadi");
          if (x.id === a.id || store.parts(x).length) bad("Kombo ichiga boshqa kombo qo'shib bo'lmaydi");
        }
      }
      if (a.id == null) {
        const cat = a.category == null && Array.isArray(a.parts) ? store.comboCategory().id : int(a.category);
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
      if (options) store.updateItem(id, "options", JSON.stringify(options));
      if (parts) store.updateItem(id, "parts", JSON.stringify(parts));
      if (a.dropPhoto === true) store.updateItem(id, "photo", null);
      return id;
    },
    "a.toggleItem": (a) => store.toggleItem(int(a.id)),
    "a.deleteItem": (a) => store.deleteItem(int(a.id)),
    "a.chats": (a) => store.threads(str(a.q, 60, "Qidiruv")).map((t) => ({
      id: t.id, name: t.name, phone: t.phone, verified: !!t.verified, text: t.text, mine: t.admin_id !== null, unread: t.unread, at: t.created_at && ago(t.created_at, store.clock()),
    })),
    "a.customers": (a) => {
      const list = store.customers(str(a.q, 60, "Qidiruv"), int(a.offset ?? 0, 0), CHAT_PAGE + 1);
      return { more: list.length > CHAT_PAGE, list: list.slice(0, CHAT_PAGE).map((u) => ({ ...u, verified: !!u.verified })) };
    },
    "a.customer": (a) => customerView(int(a.id)),
    "a.chat": (a) => chat(customerView(int(a.id)).id, "a", a),
    "a.say": async (a, user) => {
      const { id } = customerView(int(a.id));
      const delivered = await cafeSays(tg, store, appUrl, user, id, str(a.text, 1000, "Xabar", 1), keyArg(a.key));
      return { ...chat(id, "a", a), delivered };
    },
    "a.verify": async (a) => {
      const was = customerView(int(a.id)), on = a.on === true;
      store.setVerified(was.id, on);
      if (on && !was.verified) await notify(tg, was.id, "✅ Siz endi tasdiqlangan mijozsiz, ismingiz yonida galochka turadi.");
    },
    /** photo: berilmasa eskisi qoladi, null bo'lsa olib tashlanadi, matn bo'lsa yangi rasm (uploadPost javobi). */
    "a.savePost": (a, user) => {
      const old = a.id == null ? null : livePost(a.id, user);
      const text = str(a.text, 1000, "Post matni");
      const photo = a.photo === undefined ? old?.photo ?? null : a.photo === null ? null : photoArg(a.photo);
      if (!text && !photo) bad("Matn yozing yoki rasm qo'shing");
      const item = itemArg(a.item);
      if (!old) return store.addPost(text, photo, item);
      store.updatePost(old.id, text, photo, item);
      return old.id;
    },
    "a.addStory": (a, user) => { store.addStory(photoArg(a.photo), str(a.text, 200, "Yozuv"), itemArg(a.item)); return storyViews(user); },
    "a.deleteStory": (a, user) => { store.deleteStory(int(a.id)); return storyViews(user); },
    "a.deletePost": (a) => store.deletePost(int(a.id)),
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
    "a.admins": () => ({ list: store.admins(), waiting: store.grants().map((g) => ({ username: g.username, until: fmtDateTime(g.expires_at) })) }),
  };
  const owner: Record<string, Handler> = {
    "a.broadcast": (a) => { if (!store.addBroadcast(str(a.text, 2000, "Xabar", 3))) bad("Oldingi xabar hali yuborilmoqda, tugashini kuting."); },
    "a.addAdmin": (a) => addAdmin(tg, store, parseUsername(str(a.username, 64, "Username", 1)) ?? bad("Username noto'g'ri. Namuna: @ali_valiyev")),
    "a.dropGrant": (a) => store.dropGrant(str(a.username, 32, "Username", 1)),
    "a.invite": () => store.createInvite("admin"),
    "a.removeAdmin": (a) => store.removeStaff(int(a.id)),
  };

  return {
    async call(user: { id: number; name: string; username?: string | null }, method: string, args: Args): Promise<unknown> {
      await meet(tg, store, user);
      const own = <T extends object>(o: T, k: string) => (Object.hasOwn(o, k) ? (o as Record<string, Handler>)[k] : undefined);
      let h = own(customer, method);
      if (!h && store.isAdmin(user.id)) h = own(admin, method);
      if (!h && store.role(user.id) === "owner") h = own(owner, method);
      if (!h) throw new ApiError("Ruxsat yo'q", 403);
      return h(args, user.id);
    },
    /** path: "photo/<taom>", "postphoto/new" yoki "qr/<stol>". */
    async upload(user: number, path: string, bytes: Uint8Array): Promise<string | void> {
      if (!store.isAdmin(user)) throw new ApiError("Ruxsat yo'q", 403);
      const [kind, id] = path.split("/");
      // Post rasmi avval yuklanadi, keyin post bir marta to'liq saqlanadi: mijoz uni rasmsiz ko'rib qolmaydi.
      if (kind === "postphoto") return (await this.keepPhoto(user, bytes)) ?? bad("Rasm yuklanmadi, qayta urinib ko'ring.");
      return kind === "qr" ? this.sendQr(user, Number(id), bytes) : this.uploadPhoto(user, Number(id), bytes);
    },
    /** Chop etish uchun QR kartani adminning chatiga fayl qilib yuboradi (ilovadan fayl yuklab olish hamma telefonda ham ishlamaydi). */
    async sendQr(user: number, tableId: number, bytes: Uint8Array): Promise<void> {
      const t = store.table(tableId) ?? bad("Stol topilmadi");
      await tg.sendDocument(user, new InputFile(bytes, `stol-qr-${t.id}.png`), { caption: `${t.name}: chop etib, stolga qo'ying.` });
    },
    async uploadPhoto(user: number, itemId: number, bytes: Uint8Array): Promise<void> {
      if (!store.isAdmin(user)) throw new ApiError("Ruxsat yo'q", 403);
      if (!store.item(itemId)) bad("Taom topilmadi");
      const id = await this.keepPhoto(user, bytes);
      if (id) store.updateItem(itemId, "photo", id);
    },
    /** Rasm Telegram'da saqlanadi: adminga ovozsiz yuborib file_id olinadi, xabar darhol o'chiriladi. */
    async keepPhoto(user: number, bytes: Uint8Array): Promise<string | undefined> {
      const m = await tg.sendPhoto(user, new InputFile(bytes, "photo.jpg"), { disable_notification: true });
      await tg.deleteMessage(user, m.message_id).catch(() => {});
      return m.photo?.at(-1)?.file_id;
    },
  };
}
