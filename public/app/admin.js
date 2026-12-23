import { isOwner, reload, render, S } from "./app.js";
import { mapBox, marker, picker, TASHKENT } from "./map.js";
import { api, ask, BADGE_LABELS, billLines, button, empty, field, h, icon, money, pic, radios, stars, stepper, tag, tg, toast, toggle } from "./lib.js";

const TITLES = Object.fromEntries([["orders", "Buyurtmalar"], ["bookings", "Bronlar"], ["menu", "Menyu"], ["stats", "Hisobot"], ["history", "Tarix"], ["reviews", "Baholar"], ["promos", "Promokodlar"], ["tables", "Stollar"], ["settings", "Sozlamalar"], ["news", "Xabar"], ["admins", "Adminlar"], ["map", "Xarita"]]);
/** Ichki bo'lim nomi -> 3D ikonka. */
const ART = { orders: "mine", bookings: "book" };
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
const person = (o) => h("p", { className: "wrap" }, `${o.user}, `, h("a", { href: `tel:${o.phone}` }, o.phone));

/** Ikki nuqta orasi, km (to'g'ri chiziq bo'yicha). */
const km = (a, b) => {
  const r = Math.PI / 180, x = (b.lon - a.lon) * r * Math.cos(((a.lat + b.lat) / 2) * r), y = (b.lat - a.lat) * r;
  return (Math.hypot(x, y) * 6371).toFixed(1);
};
const route = (g) => h("p", { className: "small wrap" }, S.boot.cafe.geo && `Kafedan to'g'ri chiziqda ${km(S.boot.cafe.geo, g)} km. `, "Yo'l: ",
  h("a", { href: `https://www.google.com/maps/dir/?api=1&destination=${g.lat},${g.lon}`, target: "_blank", rel: "noreferrer" }, "Google"), ", ",
  h("a", { href: `https://yandex.com/maps/?rtext=~${g.lat},${g.lon}&rtt=auto`, target: "_blank", rel: "noreferrer" }, "Yandex"));
const orderCard = (o, after) => h("article", { className: "card glass" },
    h("header", null, h("h3", null, `№${o.id}`), tag(o)), o.due && h("p", { className: "notice" }, `${o.due} ga tayyor bo'lsin`), person(o), billLines(o.lines),
    h("p", { className: "wrap" }, o.type === "delivery" ? o.address : "Olib ketish"), o.geo && route(o.geo),
    o.comment && h("p", { className: "notice small wrap" }, o.comment), o.stars && stars(o.stars),
    h("dl", { className: "bill" }, o.discount > 0 && h("div", null, h("dt", null, `Chegirma, ${o.promo}`), h("dd", null, `−${money(o.discount)}`)),
      h("div", null, h("dt", null, `${o.at}, ${o.pay === "cash" ? "naqd" : "karta"}`), h("dd", null, h("strong", null, money(o.total))))),
    h("div", { className: "row" }, NEXT(o, `Buyurtma №${o.id}`, "a.moveOrder", after)));

// --- Bosh sahifa ---
async function home() {
  const d = await api("a.home");
  const big = (k, n, fresh) => h("button", { type: "button", className: "tile big glass", onclick: () => go(k) }, pic(ART[k], 76),
    h("span", { className: "count num" }, String(n)), h("span", null, TITLES[k]), fresh > 0 && h("span", { className: "tag new" }, `${fresh} ta yangi`));
  const open = (key, label, on) => h("label", { className: "switch" }, label, toggle(label, on, async (v) => { await api("a.toggle", { key, on: v }); await reload(); }));
  return [
    h("header", { className: "hero" }, h("p", null, "Bugungi tushum"), h("p", { className: "sum num" }, money(d.revenue)), h("p", null, d.total ? `${d.total} ta buyurtma tushdi` : "Bugun hali buyurtma yo'q")),
    h("div", { className: "tiles two" }, big("orders", d.orders, d.newOrders), big("bookings", d.bookings, d.newBookings)),
    h("div", { className: "panel glass" }, open("orders_open", "Buyurtma qabul qilish", d.orders_open), open("bookings_open", "Bron qabul qilish", d.bookings_open)),
    h("button", { type: "button", className: "tile wide glass", onclick: () => go("map") }, pic("map", 76), h("span", null, h("strong", null, TITLES.map), h("span", { className: "small muted" }, "Buyurtmachilar qayerda"))),
    h("div", { className: "tiles three" }, Object.entries(TITLES).filter(([k]) => !ART[k] && k !== "map").map(([k, l]) =>
      h("button", { type: "button", className: "tile glass", onclick: () => go(k) }, pic(k, 56), h("span", null, l)))),
  ];
}

// --- Xarita: buyurtmachilar joylashuvi ---
const seen = { period: "active", open: null };
const TONE = (o) => (o.status === "new" ? "new" : o.status === "done" ? "done" : "work");
async function mapScreen(mode) {
  if (mode === "cafe") return cafePlace();
  let data = await api("a.map", { period: seen.period }), map, L, layer;
  const info = h("div", { className: "stack" });
  /** Bir joydagi buyurtmalar bitta belgi bo'ladi. */
  const spots = () => {
    const by = new Map();
    for (const o of data.orders) {
      const key = `${o.geo.lat.toFixed(5)},${o.geo.lon.toFixed(5)}`;
      by.set(key, [...(by.get(key) ?? []), o]);
    }
    return [...by];
  };
  const drawInfo = () => {
    const hit = spots().find(([k]) => k === seen.open)?.[1];
    info.replaceChildren(...[
      hit ? hit.map((o) => orderCard(o, load)) : h("p", { className: "muted" }, data.orders.length ? "Buyurtmani ochish uchun xaritadagi raqamni bosing." : "Bu davrda joylashuvi belgilangan buyurtma yo'q."),
      data.missing > 0 && h("p", { className: "notice small" }, `Yana ${data.missing} ta buyurtmada manzil faqat matn bilan yozilgan, shuning uchun u xaritada ko'rinmaydi.`),
    ].flat().filter(Boolean));
  };
  const drawPins = () => {
    if (!map) return;
    layer.clearLayers();
    if (data.cafe) marker(L, data.cafe, "", "cafe", "Kafe").addTo(layer);
    for (const [key, list] of spots()) {
      const first = list.find((o) => o.status === "new") ?? list[0];
      const title = list.map((o) => `Buyurtma №${o.id}, ${o.label}`).join("; ");
      marker(L, first.geo, list.length > 1 ? `${list.length} ta` : String(first.id), `${TONE(first)} ${key === seen.open ? "picked" : ""}`, title)
        .setZIndexOffset(key === seen.open ? 1000 : 0).on("click", () => { seen.open = key; drawPins(); drawInfo(); }).addTo(layer);
    }
  };
  const fit = () => {
    const all = [...data.orders.map((o) => o.geo), data.cafe].filter(Boolean).map((g) => [g.lat, g.lon]);
    if (map && all.length) map.fitBounds(all, { padding: [48, 56], maxZoom: 15, animate: false });
  };
  const load = async () => { data = await api("a.map", { period: seen.period }); drawPins(); drawInfo(); };
  const box = mapBox("tall", { center: data.cafe ?? TASHKENT, zoom: 11 }, (m, lib) => {
    map = m; L = lib; layer = L.layerGroup().addTo(m); L.control.zoom({ position: "topright", zoomInTitle: "Yaqinlashtirish", zoomOutTitle: "Uzoqlashtirish" }).addTo(m);
    drawPins(); fit();
  });
  // Butun ekran qayta chizilmaydi: xaritaning turgan joyi va kattaligi saqlanadi.
  const timer = setInterval(() => { if (!box.isConnected) clearInterval(timer); else if (!document.hidden) load().catch(() => {}); }, 15000);
  drawInfo();
  return [
    radios("", "period", [["active", "Faol"], ["today", "Bugun"], ["month", "30 kun"]], seen.period, async (v) => {
      seen.period = v; seen.open = null;
      try { await load(); fit(); } catch (e) { toast(e.message); }
    }),
    box,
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
  if (mode === "item" || mode === "new") return itemForm(cats, mode, Number(id));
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
/** Rasmni telefonda 1280px JPEG'gacha kichraytiradi. */
async function shrink(file) {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  const k = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
  const c = h("canvas", { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) });
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("blob"))), "image/jpeg", 0.85));
}
function itemForm(cats, mode, id) {
  const i = mode === "item" ? cats.flatMap((c) => c.items).find((x) => x.id === id) : { category_id: id, name: "", price: "", description: "", photo: null, badges: [] };
  if (!i) return [empty("Taom topilmadi", "U o'chirilgan bo'lishi mumkin.")];
  let file = null, drop = false, saved = i.id ?? null;
  const name = h("input", { type: "text", name: "name", maxLength: 60, value: i.name });
  const price = h("input", { type: "text", name: "price", inputMode: "numeric", placeholder: "25000", value: String(i.price) });
  const desc = h("textarea", { name: "description", maxLength: 700, placeholder: "Tarkibi, og'irligi", value: i.description });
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
    button("Saqlash", "primary block", async () => {
      const p = Number(price.value.replace(/[\s.,]/g, ""));
      if (!name.value.trim()) { name.focus(); return toast("Nomini yozing."); }
      if (!Number.isInteger(p) || p < 1) { price.focus(); return toast("Narxini raqam bilan yozing."); }
      // Rasm yuklanmay qolsa, qayta bosish yangi taom ochmasin: birinchi saqlangan id ishlatiladi.
      saved = await api("a.saveItem", { id: saved, category: i.category_id, name: name.value, price: p, description: desc.value, badges: [...marks], dropPhoto: drop });
      if (file) await api(`photo/${saved}`, file);
      await reload(); toast("Saqlandi."); go("menu");
    }),
    i.id && button("Taomni o'chirish", "danger block", async () => {
      if (!(await ask(`«${i.name}» o'chirilsinmi? Qaytarib bo'lmaydi.`))) return;
      await api("a.deleteItem", { id: i.id }); await reload(); go("menu");
    }),
  ];
}

async function tables() {
  const list = await api("a.tables");
  let seats = 4;
  return [
    list.length ? h("ul", { className: "list glass" }, list.map((t) => h("li", { className: "dish" }, h("div", { className: "info" }, h("h3", { className: "wrap" }, t.name), h("p", { className: "small muted" }, `${t.seats} o'rin`)),
      button("O'chirish", "danger", async () => { if (await ask(`«${t.name}» o'chirilsinmi?`)) await act("a.deleteTable", { id: t.id }); }))))
      : empty("Stol qo'shilmagan", "Stollarni kiriting, shunda bronda bo'sh stolni tanlaysiz va bir stolga ikki bron tushmaydi.", null, "tables"),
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
  const list = await api("a.admins");
  const link = h("p", { className: "notice small wrap", hidden: true });
  return [
    h("ul", { className: "list glass" }, list.map((a) => h("li", { className: "dish" }, h("span", { className: "wrap" }, a.name, a.role === "owner" && h("span", { className: "muted" }, " (egasi)")),
      owner && a.role !== "owner" && button("Olib tashlash", "danger", async () => { if (await ask(`${a.name} adminlikdan olinsinmi?`)) await act("a.removeAdmin", { id: a.id }); })))),
    owner && button("Admin taklif qilish", "primary block", async () => {
      const url = `https://t.me/sezonkafebot?start=inv_${await api("a.invite")}`;
      link.textContent = `Havola 24 soat ichida bir marta ishlaydi: ${url}`; link.hidden = false;
      tg?.openTelegramLink?.(`https://t.me/share/url?url=${encodeURIComponent(url)}`);
    }),
    owner && link,
  ];
}

export async function adminScreen(section, ...rest) {
  if (!section || !Object.hasOwn(TITLES, section)) return home();
  const body = await { orders, bookings, menu, tables, settings, stats, history, reviews, promos, news, map: mapScreen, admins: () => admins(isOwner()) }[section](...rest);
  const title = rest[0] === "new" ? "Yangi taom" : rest[0] === "item" ? "Taomni tahrirlash" : rest[0] === "cafe" ? "Kafe joylashuvi" : rest[0] === "cat" ? "Bo'limni tahrirlash" : TITLES[section];
  return [
    h("header", { className: "subhead" }, h("button", { type: "button", className: "iconbtn glass", ariaLabel: "Orqaga", onclick: () => { location.hash = rest.length ? `/admin/${section}` : "/admin"; } }, icon("back")),
      h("h1", { className: "wrap" }, title), pic(ART[section] ?? section, 48)),
    ...body.flat().filter(Boolean),
  ];
}
