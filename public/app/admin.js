import { drawTabs, isOwner, reload, render, S } from "./app.js";
import { storyForm } from "./stories.js";
import { customerTalk, nameOf } from "./chat.js";
import { at, distance, glide, mapBox, marker, metres, orderLayers, picker, TASHKENT, warmMap } from "./map.js";
import { api, ask, BADGE_LABELS, billLines, button, empty, field, h, icon, money, pic, place, radios, stars, stepper, tag, tg, toast, toggle } from "./lib.js";

const TITLES = Object.fromEntries([["orders", "Buyurtmalar"], ["bookings", "Bronlar"], ["menu", "Menyu"], ["stats", "Hisobot"], ["history", "Tarix"], ["reviews", "Baholar"], ["promos", "Promokodlar"], ["tables", "Stollar"], ["settings", "Sozlamalar"], ["news", "Xabar"], ["admins", "Adminlar"], ["map", "Xarita"], ["chats", "Chat"], ["clients", "Mijozlar"], ["story", "Yangi istoriya"]]);
/** Ichki bo'lim nomi -> 3D ikonka. */
const ART = { orders: "mine", bookings: "book", chats: "chat", clients: "profile", story: "posts" };
const go = (r) => { location.hash = `/admin/${r}`; };
/** Amalni bajarib, ekranni yangilaydi; xatoda ham yangi holat ko'rinadi. */
const act = async (method, args) => { try { return await api(method, args); } finally { await render(true); } };
const LOSING = ["rejected", "cancelled", "no_show"];
/** after: amaldan keyin butun ekran o'rniga faqat shu funksiya yangilaydi. */
const NEXT = (o, what, method, after) => o.next.filter((n) => n.status !== "confirmed").map((n) => button(n.label, LOSING.includes(n.status) ? "danger" : "primary grow", async () => {
  if (LOSING.includes(n.status) && !(await ask(`${what}: ${n.label.toLowerCase()}?`))) return;
  const args = { id: o.id, status: n.status };
  if (!after) return act(method, args);
  try { await api(method, args); } finally { await after(); }
}));
const person = (o) => h("div", { className: "split" }, h("p", { className: "wrap" }, h("span", null, nameOf({ name: o.user, verified: o.verified })), o.phone && [", ", h("a", { href: `tel:${o.phone}` }, o.phone)]),
  h("button", { type: "button", className: "iconbtn glass", ariaLabel: `${o.user}: xabar yozish`, onclick: () => go(`chats/${o.uid}`) }, icon("chat")));

const far = (g) => distance(metres(S.boot.cafe.geo, g));
const route = (g) => h("p", { className: "small wrap" }, S.boot.cafe.geo && `Kafedan to'g'ri chiziqda ${far(g)}. `, "Yo'l: ",
  h("a", { href: `https://www.google.com/maps/dir/?api=1&destination=${g.lat},${g.lon}`, target: "_blank", rel: "noreferrer" }, "Google"), ", ",
  h("a", { href: `https://yandex.com/maps/?rtext=~${g.lat},${g.lon}&rtt=auto`, target: "_blank", rel: "noreferrer" }, "Yandex"));
const orderCard = (o, after) => h("article", { className: "card glass" },
    h("header", null, h("h3", null, `№${o.id}`), tag(o)), o.due && h("p", { className: "notice" }, `${o.due} ga tayyor bo'lsin`), person(o), billLines(o.lines),
    h("p", { className: o.type === "table" ? "notice" : "wrap" }, o.type === "table" ? h("strong", null, place(o)) : place(o)), o.geo && route(o.geo),
    o.comment && h("p", { className: "notice small wrap" }, o.comment), o.stars && stars(o.stars),
    h("dl", { className: "bill" }, o.discount > 0 && h("div", null, h("dt", null, `Chegirma, ${o.promo}`), h("dd", null, `−${money(o.discount)}`)),
      h("div", null, h("dt", null, `${o.at}, ${o.pay === "cash" ? "naqd" : "karta"}`), h("dd", null, h("strong", null, money(o.total))))),
    h("div", { className: "row" }, NEXT(o, `Buyurtma №${o.id}`, "a.moveOrder", after)));

// --- Bosh sahifa ---
async function home() {
  warmMap();
  const d = await api("a.home");
  const big = (k, n, fresh) => h("button", { type: "button", className: "tile big glass", onclick: () => go(k) }, pic(ART[k], 76),
    h("span", { className: "count num" }, String(n)), h("span", null, TITLES[k]), fresh > 0 && h("span", { className: "tag new" }, `${fresh} ta yangi`));
  const open = (key, label, on) => h("label", { className: "switch" }, label, toggle(label, on, async (v) => { await api("a.toggle", { key, on: v }); await reload(); }));
  return [
    h("header", { className: "hero" }, h("p", null, "Bugungi tushum"), h("p", { className: "sum num" }, money(d.revenue)), h("p", null, d.total ? `${d.total} ta buyurtma tushdi` : "Bugun hali buyurtma yo'q")),
    h("div", { className: "tiles two" }, big("orders", d.orders, d.newOrders), big("bookings", d.bookings, d.newBookings)),
    h("div", { className: "panel glass" }, open("orders_open", "Buyurtma qabul qilish", d.orders_open), open("bookings_open", "Bron qabul qilish", d.bookings_open)),
    h("button", { type: "button", className: "tile wide glass", onclick: () => go("chats") }, pic("chat", 76), h("span", null, h("strong", null, "Mijozlar bilan chat"), h("span", { className: "small muted" }, d.unread ? `${d.unread} ta mijoz javob kutyapti` : "Mijozga xabar yozing")), d.unread > 0 && h("span", { className: "tag new" }, String(d.unread))),
    h("button", { type: "button", className: "tile wide glass", onclick: () => go("clients") }, pic("profile", 76), h("span", null, h("strong", null, "Mijozlar va galochka"), h("span", { className: "small muted" }, "Istalgan mijozga galochka bering"))),
    h("button", { type: "button", className: "tile wide glass", onclick: () => go("map") }, pic("map", 76), h("span", null, h("strong", null, TITLES.map), h("span", { className: "small muted" }, "Buyurtmachilar qayerda"))),
    h("div", { className: "tiles three" }, Object.entries(TITLES).filter(([k]) => !ART[k] && k !== "map").map(([k, l]) =>
      h("button", { type: "button", className: "tile glass", onclick: () => go(k) }, pic(k, 56), h("span", null, l)))),
  ];
}

// --- Mijozlar bilan chat ---
async function chats(id) {
  if (id) return thread(Number(id));
  const out = h("div", { className: "stack" });
  let wait, last = 0, q = "";
  const load = async () => {
    const n = ++last, asked = q, list = await api("a.chats", { q });
    if (n !== last) return;
    out.replaceChildren(list.length ? h("ul", { className: "list glass" }, list.map((t) => h("li", null, h("button", { type: "button", className: "line", onclick: () => go(`chats/${t.id}`) },
      h("span", { className: "ava", ariaHidden: "true" }, [...t.name][0]?.toUpperCase()),
      h("span", null, h("strong", { className: "wrap" }, nameOf(t)), h("span", { className: "small muted one" }, t.text ? `${t.mine ? "Siz: " : ""}${t.text}` : t.phone ?? "Hali yozishmagan")),
      h("span", { className: "when small muted" }, t.at, t.unread > 0 && h("span", { className: "tag new" }, String(t.unread)))))))
      : asked ? empty("Topilmadi", "Mijozning ismi, telefoni yoki username'i bilan qidiring.", null, "chat") : empty("Hali suhbat yo'q", "Mijoz yozsa, shu yerda chiqadi. O'zingiz yozish uchun yuqoridan mijozni qidiring.", null, "chat"));
  };
  await load();
  const timer = setInterval(() => { if (!out.isConnected) clearInterval(timer); else if (!document.hidden) load().catch(() => {}); }, 8000);
  return [h("div", { className: "search" }, h("input", { type: "search", name: "q", maxLength: 60, ariaLabel: "Mijoz qidirish", placeholder: "Mijoz ismi, telefoni yoki @username", oninput: (e) => {
    clearTimeout(wait); q = e.target.value.trim(); wait = setTimeout(() => load().catch((err) => toast(err.message)), 300);
  } })), out];
}

// --- Mijozlar va galochka ---
async function clients() {
  const list = h("ul", { className: "list glass" }), out = h("div", { className: "stack" });
  let wait, last = 0, q = "", shown = 0;
  const row = (u) => {
    const name = h("strong", { className: "wrap" }, nameOf(u));
    return h("li", { className: "client" },
      h("button", { type: "button", className: "line", onclick: () => go(`chats/${u.id}`) }, h("span", { className: "ava", ariaHidden: "true" }, [...u.name][0]?.toUpperCase()),
        h("span", null, name, h("span", { className: "small muted one" }, [u.done ? `${u.done} ta buyurtma` : "Buyurtmasi yo'q", u.phone].filter(Boolean).join(", ")))),
      toggle(`${u.name}: galochka`, u.verified, async (on) => { await api("a.verify", { id: u.id, on }); name.replaceChildren(...nameOf({ ...u, verified: on }).filter(Boolean)); toast(on ? "Galochka berildi." : "Galochka olindi."); }));
  };
  const load = async (next) => {
    const n = ++last, r = await api("a.customers", { q, offset: next ? shown : 0 });
    if (n !== last) return;
    if (!next) { list.replaceChildren(); shown = 0; }
    list.append(...r.list.map(row)); shown += r.list.length;
    out.replaceChildren(...(shown ? [list, r.more && button("Yana ko'rsatish", "block", () => load(true))].filter(Boolean) : [empty("Topilmadi", "Mijozning ismi, telefoni yoki username'i bilan qidiring.", null, "profile")]));
  };
  await load();
  return [h("div", { className: "search" }, h("input", { type: "search", name: "q", maxLength: 60, ariaLabel: "Mijoz qidirish", placeholder: "Mijoz ismi, telefoni yoki @username", oninput: (e) => {
    clearTimeout(wait); q = e.target.value.trim(); wait = setTimeout(() => load().catch((err) => toast(err.message)), 300);
  } })), h("p", { className: "small muted" }, "5 ta buyurtmadan keyin galochka o'zi beriladi. Tugma bilan istalgan payt berasiz yoki olasiz."), out];
}

async function thread(id) {
  const [u, talk] = await Promise.all([api("a.customer", { id }), customerTalk(id)]);
  api("unread").then((n) => { S.boot.unread = n; drawTabs(); }, () => {});
  const name = h("strong", { className: "wrap" }, nameOf(u));
  return [h("section", { className: "panel glass who" },
    h("p", null, name, h("br"), h("span", { className: "small" }, u.done ? `${u.done} ta buyurtma, ${money(u.spent)}` : "Hali buyurtmasi yetkazilmagan", h("br"), u.phone && h("a", { href: `tel:${u.phone}` }, u.phone), u.phone && u.username && ", ", u.username && h("a", { href: `https://t.me/${u.username}`, target: "_blank", rel: "noreferrer" }, `@${u.username}`))),
    h("label", { className: "switch" }, "Galochka", toggle("Tasdiqlangan mijoz galochkasi", u.verified, async (on) => { await api("a.verify", { id, on }); name.replaceChildren(...nameOf({ ...u, verified: on }).filter(Boolean)); }))), ...talk];
}

// --- Xarita: buyurtmachilar joylashuvi ---
const seen = { period: "active", open: null, tilt: false };
const TONE = (o) => (o.status === "new" ? "new" : o.status === "done" ? "done" : "work");
async function mapScreen(mode) {
  if (mode === "cafe") return cafePlace();
  let data = await api("a.map", { period: seen.period }), map, gl, layers, pins = new Map(), wait, swiped = false;
  const info = h("div", { className: "stack" }), cards = h("ul", { className: "mapcards", ariaLabel: "Xaritadagi buyurtmalar" });
  const order = () => data.orders.find((o) => o.id === seen.open);
  /** Ekranda ustma-ust tushadigan buyurtmalar bitta belgi bo'ladi, yaqinlashtirilganda ajraladi. Ochiq buyurtma doim alohida. */
  const spots = () => {
    const out = [], size = 256 * 2 ** map.getZoom();
    for (const o of data.orders) {
      const s = Math.sin((o.geo.lat * Math.PI) / 180), x = (o.geo.lon / 360) * size, y = (-Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * size;
      const near = o.id !== seen.open && out.find((g) => !g.alone && Math.abs(g.x - x) < 40 && Math.abs(g.y - y) < 40);
      near ? near.list.push(o) : out.push({ x, y, list: [o], alone: o.id === seen.open });
    }
    return out.map((g) => g.list);
  };
  /** Ochiq belgi yana bosilsa, shu joydagi keyingi buyurtma. */
  const after = (o) => { const l = data.orders.filter((x) => metres(x.geo, o.geo) < 15); return l[(l.indexOf(o) + 1) % l.length].id; };
  const same = (list) => list.every((o) => metres(o.geo, list[0].geo) < 15);
  const drawPins = () => {
    if (!map) return;
    // Faqat o'zgargan belgilar qayta chiziladi, qolganlari joyida turadi.
    const next = new Map();
    const put = (key, make) => { next.set(key, pins.get(key) ?? make().addTo(map)); pins.delete(key); };
    for (const list of spots()) {
      const first = list.find((o) => o.status === "new") ?? list[0], here = first.id === seen.open;
      put(`${list.map((o) => o.id)} ${TONE(first)} ${here}`, () => {
        const pin = marker(gl, first.geo, list.length > 1 ? `${list.length} ta` : String(first.id), `${TONE(first)} ${here ? "picked" : ""} ${list.length > 1 ? "many" : ""}`,
          list.length > 1 ? `${list.length} ta buyurtma: ${list.slice(0, 5).map((o) => `№${o.id}`).join(", ")}` : `Buyurtma №${first.id}, ${first.label}`,
          () => (list.length > 1 && !same(list) ? fit(600, list) : open(here ? after(first) : first.id)));
        if (here) pin.getElement().style.zIndex = "2";
        return pin;
      });
    }
    if (data.cafe) put(`cafe ${data.cafe.lat} ${data.cafe.lon}`, () => marker(gl, data.cafe, "", "cafe", "Kafe"));
    pins.forEach((p) => p.remove());
    pins = next;
    layers.way(order() && data.cafe, order()?.geo);
    layers.heat(seen.period === "month" ? data.orders.map((o) => o.geo) : []);
  };
  const drawInfo = () => {
    const o = order();
    info.replaceChildren(...[
      o && orderCard(o, load),
      !data.orders.length && h("p", { className: "muted" }, "Bu davrda joylashuvi belgilangan buyurtma yo'q."),
      data.missing > 0 && h("p", { className: "notice small" }, `Yana ${data.missing} ta buyurtmada manzil faqat matn bilan yozilgan, shuning uchun u xaritada ko'rinmaydi.`),
    ].filter(Boolean));
  };
  const drawCards = () => {
    cards.hidden = !data.orders.length;
    cards.replaceChildren(...data.orders.map((o) => h("li", { "data-id": String(o.id) }, h("button", { type: "button", className: "mapcard", "aria-pressed": String(o.id === seen.open), onclick: () => open(o.id) },
      h("span", { className: "split" }, h("strong", null, `№${o.id}`), tag(o)), h("span", { className: "one" }, o.user),
      h("span", { className: "split small muted" }, h("span", { className: "num" }, money(o.total)), data.cafe && h("span", { className: "num" }, far(o.geo)))))));
  };
  const open = (id, fromSwipe) => {
    if (seen.open === id && fromSwipe) return;
    seen.open = id; drawPins(); drawInfo();
    for (const li of cards.children) li.firstChild.setAttribute("aria-pressed", String(li.dataset.id === String(id)));
    if (!fromSwipe) {
      const li = [...cards.children].find((x) => x.dataset.id === String(id));
      swiped = false;
      if (li) cards.scrollTo({ left: li.offsetLeft - (cards.clientWidth - li.clientWidth) / 2, behavior: glide() });
    }
    const g = order()?.geo;
    if (map && g) map.easeTo({ center: at(g), zoom: Math.max(map.getZoom(), 14), offset: [0, -50], duration: 700 });
  };
  // Kartalarni barmoq bilan surganda xarita ham shu buyurtmaga boradi; dastur o'zi surgani hisobga olinmaydi.
  for (const e of ["touchstart", "pointerdown", "wheel"]) cards.addEventListener(e, () => { swiped = true; }, { passive: true });
  cards.addEventListener("scroll", () => {
    clearTimeout(wait);
    wait = setTimeout(() => {
      if (!swiped || !cards.isConnected) return;
      const mid = cards.scrollLeft + cards.clientWidth / 2;
      const near = [...cards.children].sort((a, b) => Math.abs(a.offsetLeft + a.clientWidth / 2 - mid) - Math.abs(b.offsetLeft + b.clientWidth / 2 - mid))[0];
      if (near) open(Number(near.dataset.id), true);
    }, 160);
  }, { passive: true });
  const fit = (duration = 0, only) => {
    const all = only ? only.map((o) => o.geo) : [...data.orders.map((o) => o.geo), data.cafe].filter(Boolean);
    if (!map || !all.length) return;
    const lon = all.map((g) => g.lon), lat = all.map((g) => g.lat);
    map.fitBounds([[Math.min(...lon), Math.min(...lat)], [Math.max(...lon), Math.max(...lat)]], { padding: { top: 120, bottom: 170, left: 50, right: 90 }, maxZoom: only ? 18 : 15, duration: glide() === "auto" ? 0 : duration });
  };
  const load = async (force) => {
    const next = await api("a.map", { period: seen.period });
    if (force !== true && JSON.stringify(next) === JSON.stringify(data)) return;
    data = next;
    if (!order()) seen.open = null;
    const left = cards.scrollLeft;
    drawPins(); drawInfo(); drawCards();
    cards.scrollLeft = left;
  };
  const box = mapBox("live", { center: data.cafe ?? TASHKENT, zoom: 11 }, (m, lib, tie) => {
    map = m; gl = lib;
    tie.control(new gl.NavigationControl({ visualizePitch: true }), "top-right");
    layers = orderLayers(m, tie);
    tie.undo(() => { pins.forEach((p) => p.remove()); pins.clear(); map = null; });
    fit(); drawPins(); tilt();
    let zoom = m.getZoom();
    tie.on("zoom", () => { if (Math.abs(m.getZoom() - zoom) > 0.4) { zoom = m.getZoom(); drawPins(); } });
    tie.on("zoomend", () => { zoom = m.getZoom(); drawPins(); });
  });
  const tilt3d = h("button", { type: "button", className: "tilt", "aria-pressed": String(seen.tilt), onclick: () => { seen.tilt = !seen.tilt; tilt(true); } }, "3D");
  const tilt = (move) => { tilt3d.setAttribute("aria-pressed", String(seen.tilt)); if (map) layers.tall(seen.tilt); if (move || seen.tilt) map?.easeTo({ pitch: seen.tilt ? 55 : 0, bearing: seen.tilt ? -18 : 0, zoom: seen.tilt && move ? Math.max(map.getZoom(), 15.5) : map.getZoom(), duration: 700 }); };
  const wide = h("button", { type: "button", className: "tilt wide", "aria-pressed": "false", ariaLabel: "To'liq ekran", onclick: () => {
    wide.setAttribute("aria-pressed", String(live.classList.toggle("full")));
  } }, icon("full"));
  // Butun ekran qayta chizilmaydi: xaritaning turgan joyi va kattaligi saqlanadi.
  const timer = setInterval(() => { if (!box.isConnected) clearInterval(timer); else if (!document.hidden) load().catch(() => {}); }, 15000);
  drawInfo(); drawCards();
  const live = h("div", { className: "livemap" }, box,
      radios("", "period", [["active", "Faol"], ["today", "Bugun"], ["month", "30 kun"]], seen.period, async (v) => {
        seen.period = v; seen.open = null;
        try { await load(true); swiped = false; cards.scrollLeft = 0; fit(700); } catch (e) { toast(e.message); }
      }), tilt3d, wide, cards);
  return [live,
    h("ul", { className: "legend small" }, [["new", "Yangi"], ["work", "Jarayonda"], ["done", "Yetkazilgan"], ["cafe", "Kafe"]].map(([k, l]) => h("li", null, h("i", { className: k, ariaHidden: "true" }), l))),
    info,
    button([icon("pin"), data.cafe ? "Kafe joyini o'zgartirish" : "Kafe joyini belgilash"], "quiet block", () => go("map/cafe")),
  ];
}
function cafePlace() {
  let geo = S.boot.cafe.geo;
  return [
    h("p", { className: "muted" }, "Xaritani suring, belgi kafe ustida tursin. Mijozlar manzil tanlaganda xarita shu joydan ochiladi."),
    picker(geo, null, (g) => { geo = g; }),
    button("Saqlash", "primary block", async () => {
      if (!geo) return toast("Avval xaritada joyni belgilang.");
      await api("a.setGeo", geo); await reload(); toast("Saqlandi."); location.replace("#/admin/map");
    }),
  ];
}

let filter = "all";
async function orders() {
  const list = await api("a.orders");
  if (!list.length) return [empty("Faol buyurtma yo'q", "Yangi buyurtma kelganda shu yerda chiqadi va botdan xabar boradi.", null, "mine")];
  const isNew = (o) => o.status === "new";
  const groups = { all: list, new: list.filter(isNew), work: list.filter((o) => !isNew(o)) };
  const out = h("div", { className: "stack" });
  const draw = () => out.replaceChildren(...(groups[filter].length ? groups[filter].map((o) => orderCard(o)) : [h("p", { className: "muted" }, "Bu bo'limda hozir buyurtma yo'q.")]));
  draw();
  return [radios("", "filter", [["all", `Hammasi ${list.length}`], ["new", `Yangi ${groups.new.length}`], ["work", `Jarayonda ${groups.work.length}`]], filter, (v) => { filter = v; draw(); }), out];
}

async function bookings() {
  const list = await api("a.bookings");
  if (!list.length) return [empty("Faol bron yo'q", "Mijoz so'rov yuborganda shu yerda chiqadi.", null, "book")];
  return [h("div", { className: "stack" }, list.map((b) => {
    const pick = h("select", { className: "pick", ariaLabel: "Stol" }, b.tables?.map((t) => h("option", { value: String(t.id) }, `${t.name}, ${t.seats} o'rin`)), h("option", { value: "" }, b.tables?.length ? "Stolsiz" : "Mos bo'sh stol yo'q, stolsiz"));
    return h("article", { className: "card glass" },
      h("header", null, h("h3", null, b.at), tag(b)), h("p", { className: "wrap" }, [`${b.guests} kishi`, b.table].filter(Boolean).join(", ")), person(b),
      b.comment && h("p", { className: "notice small wrap" }, b.comment),
      b.status === "new" && pick,
      h("div", { className: "row" },
        b.status === "new" && button("Tasdiqlash", "primary grow", () => act("a.confirmBooking", { id: b.id, table: pick.value ? Number(pick.value) : null })),
        NEXT(b, `Bron №${b.id}`, "a.moveBooking")));
  }))];
}

// --- Menyu ---
const closed = new Set();
async function menu(mode, id) {
  const cats = await api("a.menu");
  if (["item", "new", "combo"].includes(mode)) return itemForm(cats, mode, Number(id));
  if (mode === "cat") return catForm(cats.find((c) => c.id === Number(id)));
  return [
    ...cats.map((c) => h("details", { className: "fold glass", open: !closed.has(c.id), ontoggle: (e) => { e.currentTarget.open ? closed.delete(c.id) : closed.add(c.id); } },
      h("summary", null, h("h2", { className: "wrap" }, c.name), h("span", { className: "muted small" }, c.visible ? `${c.items.length} ta taom` : "yashirilgan")),
      h("ul", { className: "rows" }, c.items.map((i) => {
        const li = h("li", { className: `item ${i.available ? "" : "off"}` },
          i.photo ? h("img", { src: i.photo, alt: "", width: 52, height: 52, loading: "lazy" }) : pic("menu", 52, "ghost"),
          h("button", { type: "button", className: "open", onclick: () => go(`menu/item/${i.id}`) }, h("h3", { className: "wrap" }, i.name), h("p", { className: "small muted" }, i.available ? money(i.price) : "Vaqtincha tugagan")),
          button(i.available ? "To'xtatish" : "Sotuvga", i.available ? "quiet" : "primary", async () => { await act("a.toggleItem", { id: i.id }); await reload(); },
            { ariaLabel: `${i.name}: ${i.available ? "vaqtincha to'xtatish" : "sotuvga qaytarish"}` }));
        return li;
      })),
      h("div", { className: "row" }, button([icon("plus"), "Taom qo'shish"], "grow", () => go(`menu/new/${c.id}`)), button([icon("edit"), "Bo'lim"], "quiet", () => go(`menu/cat/${c.id}`), { ariaLabel: `${c.name}: bo'limni tahrirlash` })))),
    cats.length > 0 && button([icon("combo"), "Kombo yaratish"], "block", () => go("menu/combo")),
    !cats.length && empty("Menyu bo'sh", "Avval bo'lim oching, masalan Salatlar, keyin unga taom qo'shing."),
    h("section", { className: "form glass" }, nameForm("Yangi bo'lim nomi", "Bo'lim qo'shish", async (name) => { await api("a.saveCategory", { name }); await render(true); })),
  ];
}
function nameForm(label, action, save, value = "") {
  const input = h("input", { type: "text", name: "name", maxLength: 60, value });
  return h("div", { className: "stack" }, field(label, input), button(action, "primary block", async () => {
    if (!input.value.trim()) { input.focus(); return toast("Nomini yozing."); }
    await save(input.value); await reload();
  }));
}
function catForm(c) {
  if (!c) return [empty("Bo'lim topilmadi", "U o'chirilgan bo'lishi mumkin.")];
  return [
    nameForm("Bo'lim nomi", "Saqlash", async (name) => { await api("a.saveCategory", { id: c.id, name }); toast("Saqlandi."); go("menu"); }, c.name),
    h("div", { className: "row" },
      button(c.visible ? "Mijozlardan yashirish" : "Mijozlarga ko'rsatish", "quiet", async () => { await act("a.toggleCategory", { id: c.id }); await reload(); }),
      button("O'chirish", "danger", async () => {
        if (!(await ask(`«${c.name}» va undagi ${c.items.length} ta taom o'chirilsinmi? Qaytarib bo'lmaydi.`))) return;
        await api("a.deleteCategory", { id: c.id }); await reload(); go("menu");
      })),
  ];
}
/** Porsiya yoki qo'shimchalar ro'yxatini tahrirlash. list joyida o'zgaradi. */
function optionRows(list, kind, title, hint, example) {
  const rows = h("div", { className: "stack" });
  const draw = (focus) => {
    const mine = list.filter((o) => o.kind === kind);
    rows.replaceChildren(...mine.map((o) => h("div", { className: "optrow" },
      h("input", { type: "text", maxLength: 40, ariaLabel: `${title}: nomi`, placeholder: example, value: o.name, oninput: (e) => { o.name = e.target.value; } }),
      h("input", { type: "text", inputMode: "numeric", ariaLabel: `${title}: qo'shiladigan narx, so'm`, placeholder: "+5000", value: String(o.price), oninput: (e) => { o.price = e.target.value; } }),
      h("button", { type: "button", className: "iconbtn", ariaLabel: `${o.name || title}: olib tashlash`, onclick: () => { list.splice(list.indexOf(o), 1); draw(); } }, icon("close")))));
    if (focus) rows.lastElementChild?.querySelector("input").focus();
  };
  draw();
  return h("section", { className: "form glass" }, h("h2", null, title), h("p", { className: "small muted" }, hint), rows,
    button([icon("plus"), "Qo'shish"], "quiet", () => { list.push({ kind, name: "", price: "" }); draw(true); }));
}
/** Kombo tarkibi: taomlar va soni. parts joyida o'zgaradi. */
function partsForm(cats, parts, price) {
  const all = cats.flatMap((c) => c.items).filter((x) => !x.parts.length);
  const list = h("ul", { className: "rows" }), note = h("p", { className: "notice small" });
  const sum = () => parts.reduce((a, p) => a + (all.find((x) => x.id === p.id)?.price ?? 0) * p.qty, 0);
  const total = () => {
    const now = Number(price.value.replace(/[\s.,]/g, "")) || 0;
    note.hidden = !parts.length;
    note.textContent = `Alohida narxi ${money(sum())}. ${now && now < sum() ? `Mijoz ${money(sum() - now)} tejaydi.` : "Kombo narxini shundan arzonroq qo'ying."}`;
  };
  const draw = () => {
    list.replaceChildren(...parts.map((p) => h("li", { className: "item part" }, h("span", { className: "wrap" }, p.name),
      stepper(p.qty, (v) => { p.qty = v; if (!v) { parts.splice(parts.indexOf(p), 1); draw(); } total(); }, { max: 20, label: p.name }))));
    total();
  };
  const pick = h("select", { onchange: () => {
    const x = all.find((y) => y.id === Number(pick.value)); pick.value = "";
    if (!x) return;
    const had = parts.find((p) => p.id === x.id);
    had ? had.qty++ : parts.push({ id: x.id, name: x.name, qty: 1 });
    draw();
  } }, h("option", { value: "" }, "Taomni tanlang"), cats.map((c) => { const own = c.items.filter((x) => !x.parts.length); return own.length > 0 && h("optgroup", { label: c.name }, own.map((x) => h("option", { value: String(x.id) }, `${x.name}, ${money(x.price)}`))); }));
  price.addEventListener("input", total);
  draw();
  return h("section", { className: "form glass" }, h("h2", null, "Kombo tarkibi"), field("Taom qo'shish", pick), list, note);
}
/** Rasmni telefonda 1280px JPEG'gacha kichraytiradi. */
export async function shrink(file) {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  const k = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
  const c = h("canvas", { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) });
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("blob"))), "image/jpeg", 0.85));
}
function itemForm(cats, mode, id) {
  const i = mode === "item" ? cats.flatMap((c) => c.items).find((x) => x.id === id) : { category_id: id, name: "", price: "", description: "", photo: null, badges: [], options: [], parts: [] };
  if (!i) return [empty("Taom topilmadi", "U o'chirilgan bo'lishi mumkin.")];
  let file = null, drop = false, saved = i.id ?? null;
  const name = h("input", { type: "text", name: "name", maxLength: 60, value: i.name });
  const price = h("input", { type: "text", name: "price", inputMode: "numeric", placeholder: "25000", value: String(i.price) });
  const desc = h("textarea", { name: "description", maxLength: 700, placeholder: "Tarkibi, og'irligi", value: i.description });
  const combo = mode === "combo" || i.parts.length > 0;
  const options = i.options.map((o) => ({ ...o })), parts = i.parts.map((p) => ({ ...p }));
  const marks = new Set(i.badges);
  const badgePick = h("fieldset", null, h("legend", null, "Belgilar"), h("div", { className: "marks" }, BADGE_LABELS.map(([k, l]) =>
    h("label", { className: "opt" }, h("input", { type: "checkbox", name: "badge", value: k, checked: marks.has(k), onchange: (e) => { e.target.checked ? marks.add(k) : marks.delete(k); } }), l))));
  const img = h("img", { className: "photo", alt: "Taom rasmi", width: 640, height: 480, hidden: !i.photo });
  if (i.photo) img.src = i.photo;
  const input = h("input", { type: "file", name: "photo", accept: "image/*", onchange: async () => {
    if (!input.files[0]) return;
    try { file = await shrink(input.files[0]); } catch { file = null; return toast("Bu rasm ochilmadi, boshqasini tanlang."); }
    drop = false; img.src = URL.createObjectURL(file); img.hidden = false;
  } });
  return [
    h("section", { className: "form glass" }, img, field("Rasm", input),
    i.photo && button("Rasmni olib tashlash", "quiet", () => { file = null; drop = true; img.hidden = true; }),
    field("Nomi", name), field("Narxi, so'm", price), field("Tavsif", desc), badgePick),
    combo ? partsForm(cats, parts, price) : [
      optionRows(options, "size", "Porsiya o'lchami", "Oddiy porsiya taomning o'z narxida turadi. Boshqa o'lchamni qo'shsangiz, unga qancha qo'shilishini yozing.", "Katta"),
      optionRows(options, "extra", "Qo'shimchalar", "Mijoz istaganini belgilaydi: sous, pishloq, qo'shimcha go'sht.", "Sous")],
    button("Saqlash", "primary block", async () => {
      const p = Number(price.value.replace(/[\s.,]/g, ""));
      if (!name.value.trim()) { name.focus(); return toast("Nomini yozing."); }
      if (!Number.isInteger(p) || p < 1) { price.focus(); return toast("Narxini raqam bilan yozing."); }
      const extra = combo ? { parts: parts.map((p) => ({ item: p.id, qty: p.qty })) }
        : { options: options.map((o) => ({ ...o, price: Number(String(o.price).replace(/[\s.,+]/g, "") || 0) })) };
      if (extra.options?.some((o) => !o.name.trim() || !Number.isInteger(o.price) || o.price < 0)) return toast("Har bir qo'shimchaning nomi va narxini yozing.");
      if (combo && parts.reduce((a, x) => a + x.qty, 0) < 2) return toast("Komboga kamida ikkita taom qo'shing.");
      // Rasm yuklanmay qolsa, qayta bosish yangi taom ochmasin: birinchi saqlangan id ishlatiladi.
      saved = await api("a.saveItem", { id: saved, category: combo && !i.id ? null : i.category_id, ...extra, name: name.value, price: p, description: desc.value, badges: [...marks], dropPhoto: drop });
      if (file) await api(`photo/${saved}`, file);
      await reload(); toast("Saqlandi."); go("menu");
    }),
    i.id && button("Taomni o'chirish", "danger block", async () => {
      if (!(await ask(`«${i.name}» o'chirilsinmi? Qaytarib bo'lmaydi.`))) return;
      await api("a.deleteItem", { id: i.id }); await reload(); go("menu");
    }),
  ];
}

/** Chop etiladigan karta: logotip, stol nomi va QR kod. A6 o'lcham, 300 dpi. */
async function qrCard(t) {
  const { default: qrcode } = await import("./vendor/qrcode.mjs");
  const qr = qrcode(0, "M");
  qr.addData(`https://t.me/sezonkafebot?start=t_${t.token}`); qr.make();
  const css = getComputedStyle(document.documentElement), color = (n) => css.getPropertyValue(n).trim();
  const W = 1240, H = 1748, c = h("canvas", { width: W, height: H, role: "img", ariaLabel: `${t.name} uchun QR kod` }), x = c.getContext("2d");
  const logo = h("img", { src: "./logo.png" });
  await Promise.all([logo.decode(), document.fonts.load("650 96px Onest"), document.fonts.load("500 44px Onest")]);
  x.fillStyle = color("--slip"); x.fillRect(0, 0, W, H);
  x.strokeStyle = color("--print-green"); x.lineWidth = 10; x.beginPath(); x.roundRect(40, 40, W - 80, H - 80, 60); x.stroke();
  x.drawImage(logo, (W - 400) / 2, 90, 400, (400 * logo.naturalHeight) / logo.naturalWidth);
  const text = (s, y, size, weight, ink) => {
    x.fillStyle = color(ink); x.textAlign = "center";
    do x.font = `${weight} ${size}px Onest, sans-serif`; while (x.measureText(s).width > W - 200 && --size > 24);
    x.fillText(s, W / 2, y);
  };
  text(t.name, 590, 110, 650, "--slip-ink");
  // Butun pikselli katakchalar: aks holda chetlari xiralashib, yomon skanerlanadi.
  const n = qr.getModuleCount(), k = Math.floor(780 / n), left = Math.round((W - n * k) / 2), top = 660;
  x.fillStyle = color("--slip-ink");
  for (let r = 0; r < n; r++) for (let q = 0; q < n; q++) if (qr.isDark(r, q)) x.fillRect(left + q * k, top + r * k, k, k);
  text("Kamera bilan skanerlang", 1555, 62, 650, "--print-green");
  text("Menyu ochiladi, buyurtma stolingizga keladi", 1630, 40, 500, "--slip-muted");
  return c;
}
const sendQr = async (t) => {
  const c = await qrCard(t);
  await api(`qr/${t.id}`, await new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("blob"))), "image/png")));
};
async function tableQr(t) {
  if (!t) return [empty("Stol topilmadi", "U o'chirilgan bo'lishi mumkin.", null, "tables")];
  return [h("div", { className: "qrcard" }, await qrCard(t)),
    button("Chatimga yuborish", "primary block", async () => { await sendQr(t); toast("QR karta bot chatiga yuborildi, uni chop eting."); }),
    h("p", { className: "muted" }, "Mehmon kodni skanerlaydi, botda «Start» va «Menyuni ochish»ni bosadi. Buyurtma sizga stol nomi bilan keladi.")];
}
async function tables(id) {
  const list = await api("a.tables");
  if (id) return tableQr(list.find((t) => t.id === Number(id)));
  let seats = 4;
  return [
    list.length ? h("ul", { className: "list glass" }, list.map((t) => h("li", { className: "dish promo" }, h("div", { className: "info" }, h("h3", { className: "wrap" }, t.name), h("p", { className: "small muted" }, `${t.seats} o'rin`)),
      button("QR kod", "quiet", () => go(`tables/${t.id}`)), button("O'chirish", "danger", async () => { if (await ask(`«${t.name}» o'chirilsinmi? Uning QR kodi ham ishlamay qoladi.`)) await act("a.deleteTable", { id: t.id }); }))))
      : empty("Stol qo'shilmagan", "Stollarni kiriting, shunda bronda bo'sh stolni tanlaysiz va bir stolga ikki bron tushmaydi.", null, "tables"),
    list.length > 1 && button("Hamma QR kodlarni chatimga yuborish", "block", async () => { for (const t of list) await sendQr(t); toast(`${list.length} ta QR karta bot chatiga yuborildi.`); }),
    h("section", { className: "form glass" }, h("div", { className: "split" }, h("span", null, "O'rinlar soni"), stepper(seats, (v) => { seats = v; }, { min: 1, max: 100, label: "O'rinlar" })),
      nameForm("Stol nomi", "Stol qo'shish", async (name) => { await api("a.addTable", { name, seats }); await render(true); })),
  ];
}

const GROUPS = [["Kafe", ["name", "phone", "address"]], ["Ish vaqti", ["open_time", "close_time"]], ["Yetkazish va to'lov", ["delivery_fee", "free_from", "min_order", "card"]], ["Bron", ["booking_minutes"]]];
async function settings() {
  const s = await api("a.settings");
  const byKey = Object.fromEntries(s.fields.map((f) => [f.key, { ...f, input: h("input", { type: f.kind === "time" ? "time" : "text", name: f.key, inputMode: ["money", "minutes"].includes(f.kind) ? "numeric" : null, maxLength: 200, value: f.value }) }]));
  return [
    ...GROUPS.map(([title, keys]) => h("section", { className: "form glass" }, h("h2", null, title), h("div", { className: title === "Ish vaqti" ? "pair" : "stack" },
      keys.map((k) => byKey[k]).map((f) => field(f.kind === "money" ? `${f.label}, so'm (0 bo'lsa yo'q)` : f.label, f.input))))),
    h("div", { className: "dock" }, button("Saqlash", "primary block", async () => { await api("a.saveSettings", Object.fromEntries(s.fields.map((f) => [f.key, byKey[f.key].input.value]))); await reload(); toast("Saqlandi."); })),
  ];
}

async function stats() {
  const { periods: p, daily, customers } = await api("a.stats");
  const row = (label, f) => h("tr", null, h("th", { scope: "row" }, label), p.map((x) => h("td", null, f(x))));
  const plain = (n) => money(n).replace(/\u00a0so'm$/, "");
  const top = p.at(-1).top, max = Math.max(1, ...daily.map((d) => d.revenue));
  return [
    h("section", { className: "form glass" }, h("table", { className: "stats" }, h("thead", null, h("tr", null, h("td", null), p.map((x) => h("th", { scope: "col" }, x.label)))),
      h("tbody", null, row("Tushum, so'm", (x) => plain(x.revenue)), row("Buyurtma", (x) => x.total), row("Yakunlangan", (x) => x.done), row("Bekor, rad", (x) => x.lost), row("Bron", (x) => x.bookings))),
      h("p", { className: "small muted" }, `Botdan foydalanganlar: ${customers}`)),
    h("section", { className: "form glass" }, h("h2", null, "Kunlik tushum, so'm"), h("dl", { className: "bars" }, daily.map((d) => {
      const bar = h("div", { className: "bar", ariaHidden: "true" }); bar.style.transform = `scaleX(${d.revenue / max})`;
      return h("div", null, h("dt", { className: "small num" }, d.label), h("dd", { ariaHidden: "true" }, bar), h("dd", { className: "small" }, plain(d.revenue)));
    }))),
    h("section", { className: "section" }, h("h2", null, "Eng ko'p sotilgan, 30 kun"),
      top.length ? h("ul", { className: "list glass" }, top.map((t) => h("li", { className: "dish" }, h("span", { className: "wrap" }, t.name), h("span", { className: "num" }, `${t.qty} ta`))))
        : h("p", { className: "muted" }, "Yakunlangan buyurtmalar paydo bo'lganda chiqadi.")),
  ];
}

async function history() {
  const out = h("div", { className: "stack" });
  let wait, last = 0;
  const load = async (q) => {
    const n = ++last, list = await api("a.history", { q });
    if (n === last) out.replaceChildren(...(list.length ? list.map((o) => orderCard(o)) : [empty("Topilmadi", q ? "Raqam, ism yoki telefon bilan qidiring." : "Yakunlangan buyurtmalar shu yerda saqlanadi.", null, "history")]));
  };
  await load("");
  return [h("div", { className: "search" }, h("input", { type: "search", name: "q", maxLength: 60, ariaLabel: "Buyurtma qidirish", placeholder: "Buyurtma raqami, ism yoki telefon", oninput: (e) => {
    clearTimeout(wait); const q = e.target.value; wait = setTimeout(() => load(q).catch((err) => toast(err.message)), 300);
  } })), out];
}

async function reviews() {
  const r = await api("a.reviews");
  if (!r.n) return [empty("Baho hali yo'q", "Buyurtma yakunlangach, mijoz ilovada baho va fikr qoldira oladi.", null, "reviews")];
  return [h("p", null, `O'rtacha ${r.avg.toFixed(1)}, jami ${r.n} ta baho`), h("div", { className: "stack" }, r.list.map((x) => h("article", { className: "card glass" },
    h("header", null, h("h3", { className: "wrap" }, x.user_name), stars(x.stars)), x.text && h("p", { className: "wrap" }, x.text), h("p", { className: "small muted" }, `Buyurtma №${x.order_id}, ${x.at}`))))];
}

async function promos() {
  const list = await api("a.promos");
  const code = h("input", { type: "text", name: "code", maxLength: 20, autocomplete: "off", placeholder: "SEZON10" });
  const min = h("input", { type: "text", name: "min", inputMode: "numeric", value: "0" });
  let percent = 10, shown = true;
  return [
    list.length ? h("ul", { className: "list glass" }, list.map((p) => h("li", { className: "dish promo" }, h("div", { className: "info" }, h("h3", null, `${p.code}, ${p.percent}%`),
      h("p", { className: "small muted" }, `${p.min_order ? `${money(p.min_order)} dan` : "Har qanday summa"}, ${p.used} marta ishlatilgan`)),
      toggle(`${p.code}: mijozlar profilida ko'rinsin`, !!p.visible, () => api("a.togglePromo", { code: p.code })), button("O'chirish", "danger", async () => { if (await ask(`${p.code} o'chirilsinmi?`)) await act("a.deletePromo", { code: p.code }); }))))
      : empty("Promokod yo'q", "Kod yarating va mijozlarga tarqating. Har bir mijoz kodni bir marta ishlatadi.", null, "promos"),
    list.length > 0 && h("p", { className: "small muted" }, "Tugma yoqilgan kod hamma mijozlarning profilida ko'rinadi. O'chirilganini faqat kodni bilgan mijoz ishlatadi."),
    h("section", { className: "form glass" }, field("Kod", code), h("div", { className: "split" }, h("span", null, "Chegirma, %"), stepper(percent, (v) => { percent = v; }, { min: 1, max: 90, label: "Chegirma" })),
      field("Eng kam summa, so'm", min),
      h("label", { className: "switch" }, "Hamma mijozlar profilida ko'rinsin", toggle("Hamma mijozlar profilida ko'rinsin", true, (v) => { shown = v; })),
      button("Promokod yaratish", "primary block", async () => {
        const m = Number(min.value.replace(/[\s.,]/g, "") || 0);
        if (!Number.isInteger(m) || m < 0) { min.focus(); return toast("Summani raqam bilan yozing."); }
        await api("a.addPromo", { code: code.value, percent, min_order: m, visible: shown }); await render(true);
      })),
  ];
}

async function news() {
  const r = await api("a.broadcasts");
  const text = h("textarea", { name: "text", maxLength: 2000, placeholder: "Masalan: Bugun palovga 20% chegirma" });
  return [
    isOwner() ? h("section", { className: "form glass" }, field("Barcha mijozlarga xabar", text), button("Yuborish", "primary block", async () => {
      if (text.value.trim().length < 3) { text.focus(); return toast("Xabar matnini yozing."); }
      if (!(await ask(`Xabar ${r.customers} kishiga yuboriladi. Qaytarib bo'lmaydi. Yuborilsinmi?`))) return;
      await api("a.broadcast", { text: text.value }); toast("Yuborish boshlandi."); await render(true);
    })) : h("p", { className: "notice" }, "Xabarni faqat bot egasi yubora oladi."),
    r.list.length > 0 && h("ul", { className: "list glass" }, r.list.map((b) => h("li", { className: "dish" }, h("div", { className: "info" }, h("p", { className: "wrap clamp" }, b.text), h("p", { className: "small muted" }, `${b.at}, ${b.sent} kishiga ${b.done ? "yetdi" : "yuborildi, davom etmoqda"}`))))),
  ];
}

async function admins(owner) {
  const { list, waiting } = await api("a.admins");
  const user = h("input", { type: "text", name: "username", maxLength: 64, autocapitalize: "none", autocomplete: "off", spellcheck: false, placeholder: "@ali_valiyev" });
  const link = h("p", { className: "notice small wrap", hidden: true });
  return [
    owner && h("section", { className: "form glass" }, field("Yangi adminning Telegram username'i", user), button("Admin qilish", "primary block", async () => {
      if (!user.value.trim()) return user.focus();
      const r = await api("a.addAdmin", { username: user.value });
      document.activeElement?.blur();
      await render(true);
      toast(r.status === "added" ? `${r.name} endi admin.` : r.status === "already" ? `${r.name} allaqachon admin.` : `${r.name} botni ochishi bilan admin bo'ladi.`);
    })),
    h("ul", { className: "list glass" }, list.map((a) => h("li", { className: "dish" }, h("div", { className: "info" }, h("p", { className: "wrap" }, a.name), h("p", { className: "small muted wrap" }, [a.username && `@${a.username}`, a.role === "owner" && "egasi"].filter(Boolean).join(", "))),
      owner && a.role !== "owner" && button("Olib tashlash", "danger", async () => { if (await ask(`${a.name} adminlikdan olinsinmi?`)) await act("a.removeAdmin", { id: a.id }); })))),
    owner && waiting.length > 0 && h("section", { className: "section" }, h("h2", null, "Kutilmoqda"),
      h("p", { className: "small muted" }, "Ular @sezonkafebot ni ochishi bilan admin bo'ladi."),
      h("ul", { className: "list glass" }, waiting.map((g) => h("li", { className: "dish" }, h("div", { className: "info" }, h("p", { className: "wrap" }, `@${g.username}`), h("p", { className: "small muted" }, `Muddati ${g.until} gacha`)),
        button("Bekor qilish", "danger", () => act("a.dropGrant", { username: g.username })))))),
    owner && button("Username'i yo'q odamga havola yuborish", "quiet block", async () => {
      const url = `https://t.me/sezonkafebot?start=inv_${await api("a.invite")}`;
      link.textContent = `Havola 24 soat ichida bir marta ishlaydi: ${url}`; link.hidden = false;
      tg?.openTelegramLink?.(`https://t.me/share/url?url=${encodeURIComponent(url)}`);
    }),
    owner && link,
  ];
}

export async function adminScreen(section, ...rest) {
  if (!section || !Object.hasOwn(TITLES, section)) return home();
  const body = await { orders, bookings, menu, tables, settings, stats, history, reviews, promos, news, chats, clients, map: mapScreen, story: storyForm, admins: () => admins(isOwner()) }[section](...rest);
  const title = section === "tables" && rest[0] ? "Stol QR kodi" : rest[0] === "combo" ? "Yangi kombo" : rest[0] === "new" ? "Yangi taom" : rest[0] === "item" ? "Taomni tahrirlash" : rest[0] === "cafe" ? "Kafe joylashuvi" : rest[0] === "cat" ? "Bo'limni tahrirlash" : TITLES[section];
  return [
    h("header", { className: "subhead" }, h("button", { type: "button", className: "iconbtn glass", ariaLabel: "Orqaga", onclick: () => { location.hash = rest.length ? `/admin/${section}` : "/admin"; } }, icon("back")),
      h("h1", { className: "wrap" }, title), pic(ART[section] ?? section, 48)),
    ...body.flat().filter(Boolean),
  ];
}
