import { adminScreen } from "./admin.js";
import { preview, warmMap } from "./map.js";
import { chatScreen } from "./chat.js";
import { storyRow } from "./stories.js";
import { postsScreen } from "./posts.js";
import { pinScreen, profileScreen } from "./profile.js";
import { api, ask, badges, billLines, button, calm, celebrate, dragRows, empty, fadeTop, field, fly, h, icon, inTelegram, money, pic, place, pop, radios, receipt, signature, skeleton, stars, stepper, tag, tg, toast } from "./lib.js";

const $ = (id) => document.getElementById(id);
const view = $("view");
/** boot: server javobi. cart: {kalit: soni}, kalit "taom" yoki "taom:qo'shimchalar" ("3:1.4"). form: buyurtma formasidagi yozilganlar (ekran almashsa ham saqlanadi). */
export const S = { boot: null, cart: {}, form: { type: "delivery", pay: "cash", phone: "", address: "", comment: "", geo: null, key: null, promo: null, code: "", due: "" }, query: "", onlyFav: false, book: {} };

const newKey = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
export const item = (id) => S.boot.menu.flatMap((c) => c.items).find((i) => i.id === Number(id));
const keyOf = (id, opts) => (opts ? `${id}:${opts}` : String(id));
/** Savat qatori; taom tugagan yoki qo'shimchasi menyudan olingan bo'lsa null. */
function cartLine(key, qty) {
  const [id, opts = ""] = key.split(":"), i = item(id);
  if (!i?.available || !(qty > 0)) return null;
  const ids = opts ? opts.split(".").map(Number) : [], picked = i.options.filter((o) => ids.includes(o.id));
  if (picked.length !== ids.length) return null;
  return { key, id: i.id, opts, qty, name: i.name, price: picked.reduce((a, o) => a + o.price, i.price), with: picked.map((o) => o.name).join(", ") || partsText(i) };
}
const partsText = (i) => i.parts.map((p) => (p.qty > 1 ? `${p.name} × ${p.qty}` : p.name)).join(", ");
const cartLines = () => Object.entries(S.cart).map(([k, q]) => cartLine(k, q)).filter(Boolean);
/** Stoldagi QR kod orqali ochilganda manzilda stol belgisi bo'ladi. */
let tableToken = new URLSearchParams(location.search).get("table");
const promoOn = (sum) => S.form.promo && sum >= S.form.promo.min_order;
const totals = () => {
  const c = S.boot.cafe;
  const sum = cartLines().reduce((a, l) => a + l.price * l.qty, 0);
  const fee = S.form.type === "delivery" && !(c.free_from > 0 && sum >= c.free_from) ? c.delivery_fee : 0;
  const discount = promoOn(sum) ? Math.floor((sum * S.form.promo.percent) / 100) : 0;
  return { sum, fee, discount, total: sum + fee - discount };
};

export async function reload() {
  S.boot = await api("boot", { table: tableToken });
  if (tableToken && !S.boot.table) { tableToken = null; S.form.type = "delivery"; toast("Stol topilmadi. QR kodni qayta skanerlang."); }
  if (tableToken) S.form.type = "table";
  S.cart = S.boot.cart;
  S.form.phone ||= S.boot.phone;
}
const isFav = (id) => S.boot.favorites.includes(id);
function heart(i) {
  const b = h("button", { type: "button", className: "iconbtn", "aria-pressed": String(isFav(i.id)), ariaLabel: `${i.name}: sevimlilarga`, onclick: () => {
    const on = !isFav(i.id);
    if (on) pop(b, 0.4);
    S.boot.favorites = on ? [...S.boot.favorites, i.id] : S.boot.favorites.filter((x) => x !== i.id);
    b.setAttribute("aria-pressed", String(on));
    tg?.HapticFeedback?.selectionChanged?.();
    api("favorite", { item: i.id, on }).catch((e) => toast(e.message));
  } }, icon("heart"));
  return b;
}

export const isOwner = () => S.boot.owner;

const saves = {};
function setQty(key, qty, from) {
  const [id, opts = ""] = String(key).split(":");
  S.cart[key] = qty;
  S.form.key = null;
  drawCartbar();
  if (from) fly(from, item(id)?.photo);
  tg?.HapticFeedback?.selectionChanged?.();
  clearTimeout(saves[key]);
  // Bot chatidagi savat bilan bir xil turishi uchun; buyurtmada savat baribir to'liq yuboriladi.
  saves[key] = setTimeout(() => api("setCart", { item: Number(id), opts, qty }).catch(() => {}), 400);
}

// --- Navigatsiya ---
export const go = (route) => { location.hash = `/${route}`; };
const route = () => (location.hash.startsWith("#/") ? location.hash.slice(2) : "menu").split("/");
const TABS = [["menu", "Menyu"], ["posts", "Postlar"], ["book", "Bron"], ["mine", "Buyurtma"], ["chat", "Chat"], ["profile", "Profil"], ["admin", "Admin"]];

export function drawTabs() {
  const bar = $("tabs"), cur = route()[0];
  const tabs = TABS.filter(([k]) => (k === "admin" ? S.boot.admin : k !== "chat" || !S.boot.admin));
  if (bar.children.length !== tabs.length + 1) {
    bar.hidden = false;
    bar.style.setProperty("--n", tabs.length);
    bar.replaceChildren(h("span", { className: "pill", ariaHidden: "true" }), ...tabs.map(([k, l]) =>
      h("button", { type: "button", onclick: () => go(k) }, pic(k, 30), h("span", null, l), h("b", { className: "fresh num" }))));
  }
  const news = { posts: [S.boot.newPosts, "yangi post"], chat: [S.boot.unread, "yangi xabar"], admin: [S.boot.unread, "javob kutayotgan suhbat"] };
  tabs.forEach(([k], i) => {
    const [n = 0, what] = news[k] ?? [], b = bar.children[i + 1].lastChild;
    b.hidden = !n; b.textContent = n > 9 ? "9+" : String(n); b.ariaLabel = `${n} ta ${what}`;
  });
  const n = tabs.findIndex(([k]) => k === cur);
  bar.firstChild.style.opacity = n < 0 ? 0 : 1;
  if (n >= 0) bar.style.setProperty("--i", n);
  tabs.forEach(([k], i) => {
    const b = bar.children[i + 1];
    if (k === cur && b.getAttribute("aria-current") !== "page") pop(b.firstChild, 0.6);
    k === cur ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current");
  });
}
function drawCartbar() {
  const lines = cartLines();
  const bar = $("cartbar");
  const was = bar.hidden;
  bar.hidden = !lines.length || !["menu", "item"].includes(route()[0]);
  if (!bar.hidden) {
    const n = lines.reduce((a, l) => a + l.qty, 0);
    bar.replaceChildren(h("button", { type: "button", className: "btn primary", onclick: () => go("cart") },
      h("span", { className: "row mid" }, pic("cart", 34), `Savat, ${n} ta`), h("span", { className: "price" }, money(lines.reduce((a, l) => a + l.price * l.qty, 0)))));
    if (was && !calm()) bar.animate([{ transform: "translateY(80px)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 420, easing: "cubic-bezier(0.16, 1, 0.3, 1)" });
  }
}

let turn = 0, poll, lastSpot = 0;
/** Ekran tartibi: o'ngdagi ekran o'ngdan, chapdagisi chapdan kirib keladi. */
const spot = ([name, ...rest]) => ({ menu: 0, item: 0.3, cart: 0.6, posts: 1, book: 2, mine: 3, chat: 3.500, profile: 4, admin: 5 }[name] ?? 0) + rest.length * 0.1;
export async function render(keepScroll = false) {
  const mine = ++turn;
  clearInterval(poll);
  const [name, ...rest] = route();
  const back = ["item", "cart"].includes(name) || (["admin", "profile", "posts"].includes(name) && rest.length > 0);
  if (tg?.BackButton) back ? tg.BackButton.show() : tg.BackButton.hide();
  drawTabs(); drawCartbar();
  const screen = { menu: () => menuScreen(keepScroll), item: itemScreen, cart: rest[0] === "pin" ? pinScreen : cartScreen, profile: profileScreen, posts: postsScreen, chat: S.boot.admin ? () => adminScreen("chats") : chatScreen, book: bookScreen, mine: mineScreen, admin: S.boot.admin ? adminScreen : menuScreen }[name] ?? menuScreen;
  const wait = keepScroll ? 0 : setTimeout(() => mine === turn && view.replaceChildren(skeleton()), 120);
  let nodes;
  try {
    nodes = await screen(...rest);
  } catch (e) {
    console.error(e);
    nodes = [empty("Ochilmadi", e.message, button("Qayta urinish", "primary", () => render()))];
  }
  clearTimeout(wait);
  if (mine !== turn) return;
  view.replaceChildren(...nodes.flat().filter(Boolean), ...(!back && (name === "menu" || name === "profile") ? [signature()] : []));
  const now = spot([name, ...rest]);
  view.classList.remove("enter");
  if (!keepScroll) {
    view.style.setProperty("--dx", now === lastSpot ? "0px" : now > lastSpot ? "28px" : "-28px");
    void view.offsetWidth; // animatsiya har safar boshidan boshlansin
    view.classList.add("enter");
  }
  lastSpot = now;
  if (!keepScroll) { scrollTo(0, 0); view.focus({ preventScroll: true }); }
  // Holatlar o'zgarib turadigan ekranlar o'zi yangilanadi.
  if (name === "mine" || (name === "admin" && ["orders", "bookings", undefined].includes(rest[0])))
    poll = setInterval(() => {
      if (!document.hidden && !document.activeElement?.matches("select, textarea, input:not([type=radio]):not([type=checkbox])")) render(true);
    }, 15000);
}

// --- Menyu ---
/** Taom rasmi; rasm yo'q bo'lsa 3D ikonka. */
const shot = (i, w, ht) => h("div", { className: "shot" }, i.photo ? h("img", { src: i.photo, alt: "", width: w, height: ht, loading: "lazy" }) : pic("menu", 104), badges(i), !i.available && soldOut());
const soldOut = () => h("span", { className: "gone" }, "Vaqtincha tugagan");
/** Kombo narxi yonida taomlarning alohida narxi chizilgan holda turadi. */
function cost(i) {
  const apart = i.parts.reduce((a, p) => a + p.price * p.qty, 0);
  return h("p", { className: "price cost" }, money(i.price), apart > i.price && [" ", h("s", { className: "small muted" }, money(apart))]);
}
/** Porsiya yoki qo'shimchasi bor taom avval sahifasida tanlanadi, qolganlari shu yerning o'zida qo'shiladi. */
function adder(i) {
  if (!i.options.length) return stepper(S.cart[i.id] ?? 0, (q, from) => setQty(i.id, q, from), { label: i.name });
  const n = cartLines().filter((l) => l.id === i.id).reduce((a, l) => a + l.qty, 0);
  return h("button", { type: "button", className: "btn primary choose", onclick: () => { leaveMenu(); go(`item/${i.id}`); } }, n ? `Tanlash, savatda ${n} ta` : "Tanlash");
}
/** Katta taom kartasi. wide: butun kenglikda, tavsifi bilan. */
function food(i, wide = false) {
  return h("li", { className: `food glass ${wide ? "wide" : ""} ${i.available ? "" : "out"}` },
    h("button", { type: "button", className: "open", onclick: () => { leaveMenu(); go(`item/${i.id}`); } }, shot(i, wide ? 640 : 320, wide ? 400 : 320),
      h("div", { className: "text" }, h("h3", { className: "wrap" }, i.name), (i.description || i.parts.length > 0) && h("p", { className: "small muted clamp" }, i.description || partsText(i)), cost(i))),
    heart(i), i.available ? adder(i) : h("p", { className: "waiting" }, "Tez orada qaytadi"));
}
// Toq sonli ro'yxatda birinchi taom keng turadi, shunda oxirgi qatorda bo'sh joy qolmaydi.
const foods = (list) => h("ul", { className: "foods" }, list.map((i, n) => food(i, n === 0 && list.length % 2 === 1)));
/** Taom sahifasidan qaytganda menyu avvalgi joyida ochiladi. */
let menuAt = null;
const opened = new Set(); // to'liq yoyilgan bo'limlar
const strips = () => [...view.querySelectorAll(".strip")];
const leaveMenu = () => { menuAt = { y: scrollY, rows: strips().map((s) => s.scrollLeft) }; };
/** Bo'lim: uch va undan ko'p taom yon tomonga suriladigan qatorda turadi, "Hammasi" bosilsa yoyiladi. key: null bo'lsa yoyilmaydi. */
function shelf(title, list, key, id) {
  if (list.length < 3) return h("section", { className: "section", id }, h("h2", { className: "wrap" }, title), foods(list));
  const body = h("div", { className: "slide" }), all = h("button", { type: "button", className: "btn quiet all" });
  const draw = () => {
    const open = opened.has(key), row = open ? foods(list) : h("ul", { className: "strip" }, list.map((i) => food(i)));
    const step = (d) => row.scrollBy({ left: d * Math.max(row.clientWidth * 0.8, 240), behavior: calm() ? "auto" : "smooth" });
    // Sichqoncha bilan ishlaydiganlar uchun chetdagi tugmalar; boradigan joy qolmasa yashirinadi.
    const [prev, next] = [["back", -1, "oldingi taomlar"], ["next", 1, "keyingi taomlar"]].map(([i, d, l]) => h("button", { type: "button", className: `iconbtn nudge ${i}`, ariaLabel: `${title}: ${l}`, onclick: () => step(d) }, icon(i)));
    const ends = () => { prev.hidden = row.scrollLeft < 8; next.hidden = row.scrollLeft > row.scrollWidth - row.clientWidth - 8; };
    if (!open) { row.addEventListener("scroll", ends, { passive: true }); new ResizeObserver(ends).observe(row); }
    all.textContent = open ? "Yig'ish" : `Hammasi, ${list.length} ta`; all.setAttribute("aria-expanded", String(open));
    body.replaceChildren(row, ...(open ? [] : [prev, next]));
  };
  all.addEventListener("click", () => { opened.has(key) ? opened.delete(key) : opened.add(key); draw(); });
  draw();
  return h("section", { className: "section", id }, h("div", { className: "split shelf" }, h("h2", { className: "wrap" }, title), key != null && all), body);
}
/** Kartalar ekranga kirganda bir marta ko'tarilib chiqadi, rasmi esa sekin joyiga tushadi. */
function reveal(root) {
  if (calm()) return;
  const io = new IntersectionObserver((es) => es.filter((e) => e.isIntersecting).forEach((e, n) => {
    io.unobserve(e.target);
    const o = { duration: 620, delay: Math.min(n, 5) * 70, easing: "cubic-bezier(0.16, 1, 0.3, 1)", fill: "backwards" };
    e.target.animate([{ opacity: 0, transform: e.target.parentElement.matches(".strip") ? "translateX(36px) scale(0.94)" : "translateY(36px) scale(0.94)" }, { opacity: 1, transform: "none" }], o);
    e.target.querySelector(".shot > img")?.animate([{ transform: "scale(1.22)" }, { transform: "none" }], { ...o, duration: 1100 });
    e.target.querySelectorAll(".badge").forEach((b, i) => b.animate([{ opacity: 0, transform: "translateX(-14px) scale(0.6)" }, { opacity: 1, transform: "none" }],
      { duration: 420, delay: o.delay + 320 + i * 90, easing: "cubic-bezier(0.34, 1.56, 0.64, 1)", fill: "backwards" }));
  }));
  root.querySelectorAll(".foods > li, .strip > li").forEach((li) => io.observe(li));
}
const closedNote = (c) => c.block && h("p", { className: "notice" },
  c.block === "off" ? "Hozircha buyurtma qabul qilmayapmiz. Menyuni ko'rib turishingiz mumkin." : `Hozir yopiqmiz. Buyurtmani ${c.open} dan ${c.close} gacha qabul qilamiz.`);

export const logo = (dark = tg?.colorScheme === "dark") => h("img", { src: dark ? "./logo-dark.png" : "./logo.png", alt: "Sezon oilaviy kafe logotipi", width: 480, height: 456 });

/** still: ekran shunchaki yangilanmoqda, animatsiya takrorlanmaydi. */
/**
 * Menyu bo'limlari qatori. Yashil belgi ko'rinib turgan bo'limga sirg'alib o'tadi va doim qator o'rtasida turadi.
 * Bo'limlar ko'p bo'lsa, oxiridagi tugma hammasini ro'yxat qilib ochadi.
 */
function sectionBar(sections) {
  const { menu } = S.boot, stop = new AbortController(), on = { signal: stop.signal, passive: true };
  let now = -1, picked = null, frame = 0, rest = 0, settled = true;
  const smooth = () => (calm() ? "auto" : "smooth");
  const wait = () => { clearTimeout(rest); rest = setTimeout(() => { settled = true; }, 250); };
  const jump = (n) => { picked = n; settled = false; wait(); mark(n); list(false); sections[n].scrollIntoView({ behavior: smooth() }); };
  const chips = menu.map((c, n) => h("button", { type: "button", className: "chip", onclick: () => jump(n) }, c.name));
  // Yashil qatlam: xuddi shu nomlar, faqat faol bo'lim o'rni qirqib ko'rsatiladi. Shunda rang yozuv ustidan silliq o'tadi.
  const lit = h("div", { className: "lit", ariaHidden: "true" }, menu.map((c) => h("span", { className: "chip" }, c.name)));
  const track = h("div", { className: "chiptrack" }, chips, lit), row = h("div", { className: "chiprow" }, track);
  const rows = menu.map((c, n) => h("li", null, h("button", { type: "button", className: "chipline", onclick: () => jump(n) }, h("span", { className: "wrap" }, c.name), h("span", { className: "small muted num" }, `${c.items.length} ta`))));
  const all = h("ul", { className: "chipmenu", hidden: true }, rows);
  const more = h("button", { type: "button", className: "chipall", ariaLabel: "Hamma bo'limlar", "aria-expanded": "false", onclick: () => list(all.hidden) }, icon("list"));
  const list = (open) => { all.hidden = !open; more.setAttribute("aria-expanded", String(open)); };
  const bar = h("nav", { className: "chips glass lens", ariaLabel: "Menyu bo'limlari" }, row, menu.length > 4 && more, all);
  const edges = () => {
    row.style.setProperty("--from", row.scrollLeft > 2 ? "26px" : "0px");
    row.style.setProperty("--to", row.scrollLeft < row.scrollWidth - row.clientWidth - 2 ? "26px" : "0px");
  };
  const place = (still) => {
    const c = chips[now];
    if (!c?.offsetWidth) return;
    lit.style.transition = still ? "none" : "";
    lit.style.clipPath = `inset(0 ${track.offsetWidth - c.offsetLeft - c.offsetWidth}px 0 ${c.offsetLeft}px round 999px)`;
    row.scrollTo({ left: c.offsetLeft - (row.clientWidth - c.offsetWidth) / 2, behavior: still ? "auto" : smooth() });
    edges();
  };
  const mark = (n) => {
    if (n === now) return;
    const first = now < 0; now = n;
    [chips, rows.map((r) => r.firstChild)].forEach((l) => l.forEach((x, i) => x.setAttribute("aria-current", String(i === n))));
    place(first);
  };
  const look = () => {
    frame = 0;
    if (!bar.isConnected) return stop.abort();
    if (settled) picked = null;
    if (picked !== null) { wait(); return mark(picked); } // bosilgan bo'limga yetguncha belgi yo'ldagi bo'limlarga sakramaydi
    const end = scrollY > 0 && innerHeight + scrollY >= document.documentElement.scrollHeight - 4, line = bar.getBoundingClientRect().bottom + 90;
    mark(end ? sections.length - 1 : Math.max(0, sections.findLastIndex?.((s) => s.getBoundingClientRect().top <= line) ?? sections.filter((s) => s.getBoundingClientRect().top <= line).length - 1));
  };
  addEventListener("scroll", () => { frame ||= requestAnimationFrame(look); }, on);
  for (const e of ["wheel", "touchmove", "keydown", "mousedown"]) addEventListener(e, (x) => { if (!bar.contains(x.target)) picked = null; }, on);
  addEventListener("pointerdown", (e) => { if (!bar.contains(e.target)) list(false); }, on);
  addEventListener("keydown", (e) => { if (e.key === "Escape" && !all.hidden) { list(false); more.focus(); } }, on);
  row.addEventListener("scroll", edges, { passive: true });
  // Shrift yuklanganda yoki ekran burilganda yashil belgi nom ustida qoladi.
  new ResizeObserver(() => place(true)).observe(track);
  mark(0); requestAnimationFrame(look);
  return bar;
}
function menuScreen(still) {
  const [head, ...rest] = menuBody(still);
  return [head, storyRow(), ...rest];
}
function menuBody(still) {
  const { cafe: c, menu, popular } = S.boot;
  const head = h("header", { className: "head brand" }, logo(), h("div", null, h("h1", { className: "wrap" }, c.name), h("p", { className: "muted small" }, c.open === c.close ? "Har kuni, 24 soat" : `Har kuni ${c.open}–${c.close}`),
    c.address && h("p", { className: "muted small wrap" }, c.address), c.phone && h("p", { className: "small" }, h("a", { href: `tel:${c.phone}` }, c.phone))));
  if (!menu.length) return [head, S.boot.admin
    ? empty("Menyu hali bo'sh", "Birinchi bo'lim va taomni qo'shing, mijozlar uni shu yerda ko'radi.", button("Menyuni to'ldirish", "primary", () => go("admin/menu")))
    : empty("Menyu tayyorlanmoqda", "Tez orada taomlar shu yerda chiqadi.")];

  const body = h("div", { className: "sections" });
  const draw = () => {
    const q = S.query.trim().toLowerCase();
    if (q || S.onlyFav) {
      const found = menu.flatMap((c) => c.items).filter((i) => (!q || `${i.name} ${i.description}`.toLowerCase().includes(q)) && (!S.onlyFav || isFav(i.id)));
      body.replaceChildren(found.length ? foods(found)
        : q ? empty("Topilmadi", "Boshqa so'z bilan qidirib ko'ring.") : empty("Sevimlilar bo'sh", "Taom yonidagi yurakchani bosing, u shu yerda saqlanadi."));
      return;
    }
    const top = popular.map(item).filter(Boolean);
    const sections = menu.map((c) => shelf(c.name, c.items, c.id, `cat-${c.id}`));
    const chips = menu.length > 1 && sectionBar(sections);
    body.replaceChildren(...[
      top.length >= 3 && shelf("Ko'p buyurtma qilinadi", top, null),
      chips, ...sections].filter(Boolean));
    if (!still && !menuAt) reveal(body);
  };
  const fav = h("button", { type: "button", className: "iconbtn glass", "aria-pressed": String(S.onlyFav), ariaLabel: "Faqat sevimlilar", onclick: () => { S.onlyFav = !S.onlyFav; fav.setAttribute("aria-pressed", String(S.onlyFav)); draw(); } }, icon("heart"));
  const search = h("div", { className: "search split" }, h("input", { type: "search", name: "q", ariaLabel: "Taom qidirish", placeholder: "Taom qidirish", value: S.query, oninput: (e) => { S.query = e.target.value; draw(); } }), fav);
  draw();
  const at = menuAt ?? (still ? { y: null, rows: strips().map((s) => s.scrollLeft) } : null);
  menuAt = null;
  if (at) requestAnimationFrame(() => { strips().forEach((s, n) => { s.scrollLeft = at.rows[n] ?? 0; }); if (at.y != null) scrollTo(0, at.y); });
  return [head, S.boot.table && h("p", { className: "notice table" }, h("strong", null, S.boot.table), " Buyurtmangizni shu stolga olib kelamiz."), closedNote(c), search, body];
}

function itemScreen(id) {
  const i = item(id);
  if (!i) return [empty("Taom topilmadi", "U menyudan olingan bo'lishi mumkin.", button("Menyuga qaytish", "primary", () => go("menu")))];
  const apart = i.parts.reduce((a, p) => a + p.price * p.qty, 0);
  const sizes = i.options.filter((o) => o.kind === "size"), extras = i.options.filter((o) => o.kind === "extra");
  const buy = h("div", { className: "stack" }), price = h("strong", { className: "price" }, money(i.price));
  let size = 0, qty = 1;
  const picked = new Set();
  const key = () => keyOf(i.id, [...picked, ...(size ? [size] : [])].sort((a, b) => a - b).join("."));
  const add = button("", "primary block", (e) => { setQty(key(), Math.min(50, (S.cart[key()] ?? 0) + qty), e.target.closest("button")); toast("Savatga qo'shildi."); });
  const sync = () => { const l = cartLine(key(), 1); price.textContent = money(l.price); add.textContent = `Savatga, ${money(l.price * qty)}`; pop(price, 0.92); };
  const plus = (o) => h("span", { className: "small muted num" }, o.price ? `+${money(o.price)}` : "bepul");
  const row = (type, name, o, checked, on) => h("label", { className: "choice" }, h("input", { type, name, checked, onchange: (e) => { on(e.target.checked); sync(); } }), h("span", { className: "wrap" }, o.name), plus(o));
  if (i.available && i.options.length) {
    buy.append(...[
      sizes.length > 0 && h("fieldset", { className: "form glass" }, h("legend", { className: "visually-hidden" }, "Porsiya"), h("h2", { ariaHidden: "true" }, "Porsiya"),
        h("div", null, h("label", { className: "choice" }, h("input", { type: "radio", name: "size", checked: true, onchange: () => { size = 0; sync(); } }), h("span", null, "Oddiy"), h("span", { className: "small muted num" }, money(i.price))),
          sizes.map((o) => row("radio", "size", o, false, () => { size = o.id; })))),
      extras.length > 0 && h("fieldset", { className: "form glass" }, h("legend", { className: "visually-hidden" }, "Qo'shimchalar"), h("h2", { ariaHidden: "true" }, "Qo'shimchalar"),
        h("div", null, extras.map((o) => row("checkbox", "extra", o, false, (on) => (on ? picked.add(o.id) : picked.delete(o.id)))))),
      h("div", { className: "dock buy" }, stepper(1, (v) => { qty = v; sync(); }, { min: 1, max: 50, label: i.name }), add),
    ].filter(Boolean));
    sync();
  }
  return [
    h("div", { className: `stage ${i.available ? "" : "out"}` }, i.photo ? h("img", { className: "cover", src: i.photo, alt: i.name, width: 640, height: 640 }) : h("div", { className: "cover shot" }, pic("menu", 190, "float")), badges(i),
      h("section", { className: "sheet glass" }, h("div", { className: "split" }, h("h1", { className: "wrap" }, i.name), heart(i)), i.description && h("p", { className: "wrap" }, i.description),
        h("div", { className: "split" }, h("div", null, price, apart > i.price && [" ", h("s", { className: "small muted" }, money(apart))]),
          i.available ? !i.options.length && stepper(S.cart[i.id] ?? 0, (q, from) => setQty(i.id, q, from), { label: i.name }) : h("span", { className: "gone" }, "Vaqtincha tugagan")))),
    i.parts.length > 0 && h("section", { className: "form glass" }, h("h2", null, "Kombo tarkibi"), h("ul", { className: "rows parts" }, i.parts.map((p) => h("li", { className: "item" },
      item(p.id)?.photo ? h("img", { src: item(p.id).photo, alt: "", width: 52, height: 52 }) : pic("menu", 52), h("span", { className: "wrap" }, p.name), h("span", { className: "num" }, `${p.qty} ta`)))),
      apart > i.price && h("p", { className: "notice" }, `Alohida olgandan ${money(apart - i.price)} arzon.`)),
    buy.childElementCount > 0 && buy,
    button("Menyuga qaytish", "quiet block", () => go("menu")),
  ];
}

// --- Telefon va joylashuv ---
export function phoneField(form, label = "Telefon raqamingiz") {
  const input = h("input", { type: "tel", name: "phone", autocomplete: "tel", inputMode: "tel", placeholder: "90 123 45 67", value: form.phone ?? "", oninput: (e) => { form.phone = e.target.value; } });
  const share = tg?.isVersionAtLeast?.("6.9") && !form.phone && button("Telegram raqamimni olish", "quiet", async () => {
    if (!(await new Promise((ok) => tg.requestContact(ok)))) return;
    // Raqam bot chatiga keladi, server uni bir-ikki soniyada saqlaydi.
    for (let n = 0; n < 6; n++) {
      await new Promise((r) => setTimeout(r, 700));
      const phone = await api("phone");
      if (phone) { form.phone = input.value = phone; return; }
    }
    toast("Raqam kelmadi, qo'lda yozing.");
  });
  return h("div", { className: "stack" }, field(label, input), share);
}

// --- Savat va buyurtma ---
function cartScreen() {
  const c = S.boot.cafe, f = S.form;
  if (!cartLines().length) return [empty("Savat bo'sh", "Menyudan taom tanlang, hisob shu yerda chiqadi.", button("Menyuni ochish", "primary", () => go("menu")), "cart")];
  const bill = h("dl", { className: "bill" });
  const submit = button("Buyurtma berish", "primary block", send);
  const drawBill = () => {
    const t = totals();
    const short = f.type === "table" ? 0 : c.min_order - t.sum;
    bill.replaceChildren(h("div", null, h("dt", null, "Taomlar"), h("dd", null, money(t.sum))),
      f.type === "delivery" ? h("div", null, h("dt", null, "Yetkazish"), h("dd", null, t.fee ? money(t.fee) : "bepul")) : "",
      t.discount ? h("div", null, h("dt", null, `Chegirma ${f.promo.percent}%`), h("dd", null, `−${money(t.discount)}`)) : "",
      h("div", { className: "sum" }, h("dt", null, "Jami"), h("dd", null, money(t.total))),
      f.promo && !t.discount ? h("p", { className: "notice small" }, `${f.promo.code} kodi ${money(f.promo.min_order)} dan boshlab ishlaydi.`) : "",
      short > 0 ? h("p", { className: "notice small" }, `Eng kam buyurtma ${money(c.min_order)}. Yana ${money(short)} kerak.`) : "");
    submit.disabled = !!c.block || short > 0;
  };
  const list = h("ul", { className: "list glass" }, cartLines().map((l) => {
    const sum = h("p", { className: "price muted small" }, money(l.price * l.qty));
    const li = h("li", { className: "dish" }, h("div", { className: "info" }, h("h3", { className: "wrap" }, l.name), l.with && h("p", { className: "small muted wrap" }, l.with), sum),
      stepper(l.qty, (q) => {
        setQty(l.key, q); sum.textContent = money(l.price * q);
        if (!q) li.remove();
        cartLines().length ? drawBill() : render();
      }, { label: l.name }));
    return li;
  }));
  const address = h("input", { type: "text", name: "address", autocomplete: "street-address", maxLength: 300, placeholder: "Ko'cha, uy, mo'ljal", value: f.address, oninput: (e) => { f.address = e.target.value; } });
  const geoView = h("div", { className: "stack" });
  const drawGeo = () => {
    geoView.replaceChildren(...(f.geo ? [preview(f.geo), h("div", { className: "row" }, button("Joyni o'zgartirish", "quiet", () => go("cart/pin")), button("Olib tashlash", "quiet", () => { f.geo = null; f.key = null; drawGeo(); }))]
      : [button([icon("pin"), "Xaritada belgilash"], "quiet", () => go("cart/pin"))]));
  };
  const spots = [...S.boot.places.map((p) => ({ label: p.label, address: p.address, geo: { lat: p.lat, lon: p.lon } })),
    ...S.boot.addresses.filter((a) => !S.boot.places.some((p) => p.address === a)).map((a) => ({ label: a.length > 32 ? `${a.slice(0, 31)}…` : a, address: a, geo: null }))];
  const saved = spots.length > 0 && h("div", { className: "days", role: "group", ariaLabel: "Saqlangan manzillar" }, spots.map((p) =>
    h("button", { type: "button", className: "opt small", onclick: () => { f.address = address.value = p.address; f.geo = p.geo; f.key = null; drawGeo(); } }, p.label)));
  drawGeo();
  const due = h("select", { name: "due", onchange: (e) => { f.due = e.target.value; f.key = null; } }, h("option", { value: "" }, "Imkon qadar tez"),
    S.boot.due.map((d) => h("option", { value: String(d.at), selected: String(d.at) === f.due }, `Soat ${d.label} ga`)));
  if (!S.boot.due.some((d) => String(d.at) === f.due)) f.due = "";
  const code = h("input", { type: "text", name: "promo", maxLength: 20, autocomplete: "off", value: f.promo?.code ?? f.code, oninput: (e) => { f.code = e.target.value; if (f.promo) { f.promo = null; f.key = null; drawBill(); } } });
  const promo = h("div", { className: "stack" }, field("Promokod", code), button("Qo'llash", "quiet", async () => {
    if (!code.value.trim()) return code.focus();
    f.promo = await api("promo", { code: code.value }); f.key = null; code.value = f.promo.code; drawBill();
    toast(`${f.promo.percent}% chegirma qo'shildi.`);
  }));
  const where = h("div", { className: "stack" }, saved, field("Manzil", address), geoView);
  const cardNote = h("p", { className: "notice small wrap" }, `Karta raqami: ${c.card}`);
  if (f.type === "delivery") warmMap();
  const sync = () => { where.hidden = f.type !== "delivery"; cardNote.hidden = f.pay !== "card" || !c.card; drawBill(); };

  async function send() {
    if (f.type === "delivery" && !f.geo && f.address.trim().length < 5) { address.focus(); return toast("Manzilni yozing yoki xaritada belgilang."); }
    // Raqamsiz buyurtma yuborilmaydi, stoldan bo'lsa ham.
    if (f.phone.replace(/\D/g, "").length < 9) { view.querySelector('input[name="phone"]').focus(); return toast("Telefon raqamingizni yozing, buyurtma uchun u kerak."); }
    f.key ??= newKey();
    try {
      const o = await api("order", {
        key: f.key, type: f.type, pay: f.pay, phone: f.phone, comment: f.comment, address: f.address, lat: f.geo?.lat, lon: f.geo?.lon,
        table: tableToken, lines: cartLines().map((l) => ({ item: l.id, qty: l.qty, opts: l.opts })), total: totals().total,
        promo: promoOn(totals().sum) ? f.promo.code : null, due: f.due ? Number(f.due) : null,
      });
      Object.values(saves).forEach(clearTimeout);
      S.cart = {}; Object.assign(f, { key: null, comment: "", promo: null, code: "", due: "" });
      reload().catch(() => {});
      tg?.HapticFeedback?.notificationOccurred?.("success");
      await new Promise((ok) => { addEventListener("hashchange", ok, { once: true }); go("mine"); });
      showReceipt(o, true);
    } catch (e) {
      // 409: narx yoki mavjudlik o'zgargan, yangi hisobni ko'rsatamiz.
      if (e.status === 409) { await reload(); render(true); }
      throw e;
    }
  }
  sync();
  return [
    h("h1", null, "Savat"), closedNote(c), list,
    S.boot.table ? h("section", { className: "form glass" }, h("h2", { className: "wrap" }, S.boot.table), h("p", null, "Buyurtmani shu stolga olib kelamiz."),
      button("Men stolda emasman", "quiet", () => { tableToken = S.boot.table = null; f.type = "delivery"; f.key = null; render(true); }))
      : h("section", { className: "form glass" }, radios("Qanday olasiz?", "type", [["delivery", "Yetkazib berish"], ["pickup", "Olib ketish"]], f.type, (v) => { f.type = v; f.key = null; sync(); }), where, field("Qachon", due)),
    h("section", { className: "form glass" }, phoneField(f), field("Izoh", h("textarea", { name: "comment", maxLength: 300, placeholder: S.boot.table ? "Masalan, piyozsiz" : "Qavat, domofon yoki istagingiz", value: f.comment, oninput: (e) => { f.comment = e.target.value; } }))),
    h("section", { className: "form glass" }, radios("To'lov", "pay", [["cash", "Naqd"], ["card", "Karta"]], f.pay, (v) => { f.pay = v; sync(); }), cardNote, promo, bill),
    submit,
  ];
}

// --- Bron ---
const WEEK = { dushanba: "Dush", seshanba: "Sesh", chorshanba: "Chor", payshanba: "Pay", juma: "Juma", shanba: "Shan", yakshanba: "Yak" };
const PARTS = [["am", "Ertalab"], ["day", "Kunduzi"], ["eve", "Kechqurun"]];
async function bookScreen() {
  const title = h("header", { className: "split" }, h("h1", null, "Joy bron qilish"), pic("tables", 72, "float"));
  if (!S.boot.cafe.bookings) return [title, empty("Bron vaqtincha yopiq", S.boot.cafe.phone ? `Qo'ng'iroq qiling: ${S.boot.cafe.phone}` : "Birozdan keyin qayta kiring.", null, "book")];
  const days = await api("slots");
  const f = S.book;
  f.guests ??= 2; f.phone ??= S.form.phone || S.boot.phone;
  if (!days.some((d) => d.label === f.day)) f.day = days[0].label;
  const times = h("div", { className: "stack" });
  const send = button("", "primary block", submit);
  const sync = () => {
    const slot = days.find((d) => d.label === f.day).slots.find((s) => s.at === f.at);
    send.textContent = slot ? `Bron qilish: ${f.day.split(", ")[0].toLowerCase()} ${slot.label}, ${f.guests} kishi` : "Vaqtni tanlang";
    send.disabled = !slot;
  };
  const drawTimes = () => {
    const slots = days.find((d) => d.label === f.day).slots;
    if (!slots.some((s) => s.at === f.at)) f.at = null;
    const parts = PARTS.filter(([k]) => slots.some((s) => s.part === k));
    if (!parts.some(([k]) => k === f.part)) f.part = slots.find((s) => s.at === f.at)?.part ?? parts[0][0];
    times.replaceChildren(
      parts.length > 1 ? radios("Vaqt", "part", parts, f.part, (v) => { f.part = v; drawTimes(); times.querySelector('[name="part"]:checked')?.focus(); }) : "",
      h("div", { className: "slots", role: "radiogroup", ariaLabel: "Soat" }, slots.filter((s) => s.part === f.part).map((s) =>
        h("label", { className: "opt" }, h("input", { type: "radio", name: "at", value: s.at, checked: s.at === f.at, onchange: () => { f.at = s.at; f.key = null; sync(); } }), s.label))));
    sync();
  };
  // Kun kartasi: tepada "Bugun" yoki hafta kuni, pastda sana.
  const dayCards = h("fieldset", null, h("legend", { className: "visually-hidden" }, "Kun"), h("div", { className: "days" }, days.map((d) => {
    const [x, y] = d.label.split(", "), [top, date] = /^\d/.test(x) ? [y, x] : [x, y];
    return h("label", { className: "opt daycard" }, h("input", { type: "radio", name: "day", value: d.label, checked: d.label === f.day, onchange: () => { f.day = d.label; f.key = null; drawTimes(); } }),
      h("span", { className: "small" }, WEEK[top] ?? top), h("strong", null, date));
  })));
  // Raqam ma'lum bo'lsa, maydon o'rniga bitta qator turadi.
  const phone = h("div");
  const drawPhone = (edit) => phone.replaceChildren(edit || !f.phone ? phoneField(f)
    : h("div", { className: "split" }, h("span", null, "Telefon", h("br"), h("strong", { className: "num" }, f.phone)), button("O'zgartirish", "quiet", () => drawPhone(true))));
  drawPhone(false);
  const note = h("div");
  const noteField = () => field("Izoh", h("textarea", { name: "comment", maxLength: 300, placeholder: "Masalan, deraza yonidan", value: f.comment ?? "", oninput: (e) => { f.comment = e.target.value; } }));
  note.append(f.comment ? noteField() : button([icon("plus"), "Izoh qo'shish"], "quiet", () => { note.replaceChildren(noteField()); note.querySelector("textarea").focus(); }));

  async function submit() {
    f.key ??= newKey();
    try {
      await api("book", { key: f.key, at: f.at, guests: f.guests, phone: f.phone, comment: f.comment ?? "" });
      S.form.phone ||= f.phone;
      S.book = {};
      tg?.HapticFeedback?.notificationOccurred?.("success");
      go("mine");
      celebrate("So'rov yuborildi", "Bron tasdiqlanganda botdan xabar keladi.");
    } catch (e) {
      if (e.status === 409) render(true);
      throw e;
    }
  }
  drawTimes();
  return [
    title, dayCards, times,
    h("section", { className: "form glass" },
      h("div", { className: "split" }, h("span", null, "Necha kishi"), stepper(f.guests, (v) => { f.guests = v; f.key = null; sync(); }, { min: 1, max: 50, label: "Mehmonlar" })), phone, note),
    h("div", { className: "dock" }, send),
  ];
}

const STAGES = { delivery: [["accepted", "Qabul qilindi"], ["cooking", "Pishmoqda"], ["delivering", "Yo'lda"], ["done", "Yetkazildi"]], table: [["accepted", "Qabul qilindi"], ["cooking", "Pishmoqda"], ["ready", "Tayyor"], ["done", "Keltirildi"]], pickup: [["accepted", "Qabul qilindi"], ["cooking", "Pishmoqda"], ["ready", "Tayyor"], ["done", "Olindi"]] };
function track(o) {
  if (["rejected", "cancelled", "done"].includes(o.status)) return null;
  const st = STAGES[o.type], n = st.findIndex(([k]) => k === o.status);
  return h("ol", { className: "track" }, st.map(([, l], i) => h("li", { className: i <= n ? "on" : "", "aria-current": i === n ? "step" : null }, l)));
}
function rate(o) {
  let n = 0;
  const text = h("textarea", { name: "review", maxLength: 500, placeholder: "Nima yoqdi, nimani yaxshilaylik?" });
  const more = h("div", { className: "stack", hidden: true }, field("Fikringiz", text), button("Yuborish", "primary", async () => {
    await api("review", { id: o.id, stars: n, text: text.value }); toast("Rahmat, bahoyingiz qabul qilindi."); document.activeElement?.blur(); render(true);
  }));
  const row = h("div", { className: "stars", role: "group", ariaLabel: "Baho" }, [1, 2, 3, 4, 5].map((v) => h("button", { type: "button", className: "iconbtn", "aria-pressed": "false", ariaLabel: `${v} yulduz`, onclick: () => {
    n = v; more.hidden = false; clearInterval(poll);
    [...row.children].forEach((b, i) => b.setAttribute("aria-pressed", String(i < v)));
  } }, icon("star"))));
  return h("div", null, h("p", { className: "small muted" }, "Buyurtmani baholang"), row, more);
}
async function repeat(o) {
  await reload();
  const ok = o.lines.map((l) => cartLine(keyOf(l.item_id, l.opts), l.qty)).filter(Boolean);
  if (!ok.length) return toast("Bu taomlar hozir menyuda yo'q.");
  for (const l of ok) setQty(l.key, l.qty);
  if (ok.length < o.lines.length) toast("Ba'zi taomlar hozir yo'q, qolganlari savatga qo'shildi.");
  go("cart");
}

// --- Mijozning buyurtma va bronlari ---
const cancel = (method, id, q) => button("Bekor qilish", "danger", async () => {
  if (!(await ask(q))) return;
  try { await api(method, { id }); } finally { render(true); }
});
const showReceipt = (o, fresh = false) => receipt(o, S.boot.cafe, logo(false), fresh);
export const customerOrder = (o) => h("article", { className: "card glass" },
  h("header", null, h("h3", null, `№${o.id}`), tag(o)), track(o), billLines(o.lines),
  h("p", { className: "small muted wrap" }, `${o.at}, ${o.type === "pickup" ? "olib ketish" : place(o)}`), o.due && h("p", { className: "small" }, `Vaqti: ${o.due}`),
  h("dl", { className: "bill" }, o.discount > 0 && h("div", null, h("dt", null, `Chegirma, ${o.promo}`), h("dd", null, `−${money(o.discount)}`)), h("div", null, h("dt", null, "Jami"), h("dd", null, money(o.total)))),
  o.stars ? stars(o.stars) : o.status === "done" && rate(o),
  h("div", { className: "row" }, button("Yana buyurtma qilish", "quiet", () => repeat(o)), button("Chek", "quiet", () => showReceipt(o)), o.canCancel && cancel("cancelOrder", o.id, `Buyurtma №${o.id} bekor qilinsinmi?`)));
async function mineScreen() {
  const { orders, bookings } = await api("mine");
  if (!orders.length && !bookings.length) return [empty("Hali buyurtma yo'q", "Buyurtma va bronlaringiz holati shu yerda ko'rinadi.", button("Menyuni ochish", "primary", () => go("menu")), "mine")];
  return [
    orders.length > 0 && h("section", { className: "section stack" }, h("h2", null, "Buyurtmalar"), orders.map(customerOrder),
      S.boot.orderCount > orders.length && button("Butun tarixni ko'rish", "quiet block", () => go("profile/history"))),
    bookings.length > 0 && h("section", { className: "section stack" }, h("h2", null, "Bronlar"), bookings.map((b) => h("article", { className: "card glass" },
      h("header", null, h("h3", null, b.at), tag(b)),
      h("p", { className: "wrap" }, [`${b.guests} kishi`, b.table].filter(Boolean).join(", ")),
      b.canCancel && cancel("cancelBooking", b.id, `${b.at} dagi bron bekor qilinsinmi?`)))),
  ];
}

// --- Boshlash ---
async function start() {
  if (!inTelegram) {
    view.replaceChildren(empty("Telegram orqali oching", "Bu ilova bot ichida ishlaydi.", h("a", { className: "btn primary", href: "https://t.me/sezonkafebot" }, "Botni ochish")));
    return;
  }
  const scheme = () => {
    document.documentElement.dataset.scheme = tg.colorScheme;
    if (tg.isVersionAtLeast("6.1")) {
      const hex = tg.colorScheme === "dark" ? "#11170e" : "#f4f7f0";
      tg.setHeaderColor(hex); tg.setBackgroundColor(hex);
    }
  };
  if (/Chrome\//.test(navigator.userAgent)) document.documentElement.classList.add("refract");
  scheme(); tg.onEvent("themeChanged", scheme);
  tg.ready(); tg.expand();
  if (tg.isVersionAtLeast("7.7")) tg.disableVerticalSwipes();
  tg.BackButton?.onClick(() => history.back());
  view.replaceChildren(skeleton());
  try {
    await reload();
  } catch (e) {
    view.replaceChildren(empty("Ochilmadi", e.message, button("Qayta urinish", "primary", start)));
    return;
  }
  // Botdagi tugma kerakli sahifani so'ragan bo'lsa (?go=chat), "orqaga" undan bosh bo'limga qaytaradi.
  const to = new URLSearchParams(location.search).get("go");
  if (/^[a-z]+(\/[a-z0-9]+)*$/.test(to ?? "") && !location.hash.startsWith("#/")) {
    history.replaceState(null, "", `#/${to.includes("/") ? to.slice(0, to.lastIndexOf("/")) : "menu"}`);
    history.pushState(null, "", `#/${to}`);
  }
  setInterval(async () => {
    if (document.hidden) return;
    try { S.boot.unread = await api("unread"); drawTabs(); } catch { /* keyingi safar qayta uriniladi */ }
  }, 20000);
  addEventListener("hashchange", () => render());
  dragRows(); fadeTop(view);
  // Uzoq vaqt fonda turgan bo'lsa, narx va stop-list yangilanadi.
  let seen = Date.now();
  document.addEventListener("visibilitychange", async () => {
    if (document.hidden) { seen = Date.now(); return; }
    if (Date.now() - seen > 60000 && route()[0] === "menu") { const cart = S.cart; await reload().catch(() => {}); S.cart = cart; render(true); }
  });
  render();
}
start();
