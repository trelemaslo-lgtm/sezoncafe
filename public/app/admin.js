import { isOwner, reload, render } from "./app.js";
import { api, ask, billLines, button, empty, field, h, money, stars, stepper, tag, tg, toast } from "./lib.js";

const SECTIONS = [["orders", "Buyurtmalar"], ["bookings", "Bronlar"], ["menu", "Menyu"], ["stats", "Hisobot"], ["history", "Tarix"], ["reviews", "Baholar"], ["promos", "Promokodlar"], ["tables", "Stollar"], ["settings", "Sozlamalar"], ["news", "Xabar yuborish"], ["admins", "Adminlar"]];
const go = (r) => { location.hash = `/admin/${r}`; };
/** Amalni bajarib, ekranni yangilaydi; xatoda ham yangi holat ko'rinadi. */
const act = async (method, args) => { try { return await api(method, args); } finally { await render(true); } };
const LOSING = ["rejected", "cancelled", "no_show"];
const NEXT = (o, what, method) => o.next.filter((n) => n.status !== "confirmed").map((n) => button(n.label, LOSING.includes(n.status) ? "danger" : "primary grow", async () => {
  if (LOSING.includes(n.status) && !(await ask(`${what}: ${n.label.toLowerCase()}?`))) return;
  await act(method, { id: o.id, status: n.status });
}));
const person = (o) => h("p", { className: "wrap" }, `${o.user}, `, h("a", { href: `tel:${o.phone}` }, o.phone));

const orderCard = (o) => h("article", { className: "card glass" },
    h("header", null, h("h3", null, `№${o.id}`), tag(o)), o.due && h("p", { className: "notice" }, `${o.due} ga tayyor bo'lsin`), person(o), billLines(o.lines),
    h("p", { className: "wrap" }, o.type === "delivery" ? o.address : "Olib ketish", o.map && [" ", h("a", { href: o.map, target: "_blank", rel: "noreferrer" }, "Xaritada ochish")]),
    o.comment && h("p", { className: "notice small wrap" }, o.comment), o.stars && stars(o.stars),
    h("dl", { className: "bill" }, o.discount > 0 && h("div", null, h("dt", null, `Chegirma, ${o.promo}`), h("dd", null, `−${money(o.discount)}`)),
      h("div", null, h("dt", null, `${o.at}, ${o.pay === "cash" ? "naqd" : "karta"}`), h("dd", null, h("strong", null, money(o.total))))),
    h("div", { className: "row" }, NEXT(o, `Buyurtma №${o.id}`, "a.moveOrder")));

async function orders() {
  const list = await api("a.orders");
  if (!list.length) return [empty("Faol buyurtma yo'q", "Yangi buyurtma kelganda shu yerda chiqadi va botdan xabar boradi.")];
  return [h("div", { className: "stack" }, list.map(orderCard))];
}

async function bookings() {
  const list = await api("a.bookings");
  if (!list.length) return [empty("Faol bron yo'q", "Mijoz so'rov yuborganda shu yerda chiqadi.")];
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
async function menu(mode, id) {
  const cats = await api("a.menu");
  if (mode === "item" || mode === "new") return itemForm(cats, mode, Number(id));
  if (mode === "cat") return catForm(cats.find((c) => c.id === Number(id)));
  return [
    ...cats.map((c) => h("section", { className: "section" }, h("h2", { className: "wrap" }, c.name, !c.visible && " (yashirilgan)"),
      h("ul", { className: "list glass" }, c.items.map((i) => h("li", { className: `dish ${i.available ? "" : "off"}` },
        h("button", { type: "button", className: "open info", onclick: () => go(`menu/item/${i.id}`) }, h("h3", { className: "wrap" }, i.name), h("p", { className: "price small" }, money(i.price))),
        button(i.available ? "Tugadi" : "Sotuvga qaytarish", "quiet", async () => { await act("a.toggleItem", { id: i.id }); await reload(); })))),
      h("div", { className: "row", style: "margin-top: var(--space-sm)" }, button("Taom qo'shish", "", () => go(`menu/new/${c.id}`)), button("Bo'limni tahrirlash", "quiet", () => go(`menu/cat/${c.id}`))))),
    !cats.length && empty("Menyu bo'sh", "Avval bo'lim oching, masalan Salatlar, keyin unga taom qo'shing."),
    nameForm("Yangi bo'lim nomi", "Bo'lim qo'shish", async (name) => { await api("a.saveCategory", { name }); await render(true); }),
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
  const i = mode === "item" ? cats.flatMap((c) => c.items).find((x) => x.id === id) : { category_id: id, name: "", price: "", description: "", photo: null };
  if (!i) return [empty("Taom topilmadi", "U o'chirilgan bo'lishi mumkin.")];
  let file = null, drop = false, saved = i.id ?? null;
  const name = h("input", { type: "text", name: "name", maxLength: 60, value: i.name });
  const price = h("input", { type: "text", name: "price", inputMode: "numeric", placeholder: "25000", value: String(i.price) });
  const desc = h("textarea", { name: "description", maxLength: 700, placeholder: "Tarkibi, og'irligi", value: i.description });
  const img = h("img", { className: "photo", alt: "Taom rasmi", width: 640, height: 480, hidden: !i.photo });
  if (i.photo) img.src = i.photo;
  const input = h("input", { type: "file", name: "photo", accept: "image/*", onchange: async () => {
    if (!input.files[0]) return;
    try { file = await shrink(input.files[0]); } catch { file = null; return toast("Bu rasm ochilmadi, boshqasini tanlang."); }
    drop = false; img.src = URL.createObjectURL(file); img.hidden = false;
  } });
  return [
    h("h1", null, i.id ? "Taomni tahrirlash" : "Yangi taom"), img, field("Rasm", input),
    i.photo && button("Rasmni olib tashlash", "quiet", () => { file = null; drop = true; img.hidden = true; }),
    field("Nomi", name), field("Narxi, so'm", price), field("Tavsif", desc),
    button("Saqlash", "primary block", async () => {
      const p = Number(price.value.replace(/[\s.,]/g, ""));
      if (!name.value.trim()) { name.focus(); return toast("Nomini yozing."); }
      if (!Number.isInteger(p) || p < 1) { price.focus(); return toast("Narxini raqam bilan yozing."); }
      // Rasm yuklanmay qolsa, qayta bosish yangi taom ochmasin: birinchi saqlangan id ishlatiladi.
      saved = await api("a.saveItem", { id: saved, category: i.category_id, name: name.value, price: p, description: desc.value, dropPhoto: drop });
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
      : empty("Stol qo'shilmagan", "Stollarni kiriting, shunda bronda bo'sh stolni tanlaysiz va bir stolga ikki bron tushmaydi."),
    h("div", { className: "panel glass split" }, h("span", null, "O'rinlar soni"), stepper(seats, (v) => { seats = v; }, { min: 1, max: 100, label: "O'rinlar" })),
    nameForm("Stol nomi", "Stol qo'shish", async (name) => { await api("a.addTable", { name, seats }); await render(true); }),
  ];
}

async function settings() {
  const s = await api("a.settings");
  const toggle = (key, label, on) => h("label", { className: "switch" }, label, h("input", { type: "checkbox", checked: on, onchange: async (e) => {
    const box = e.currentTarget;
    try { await api("a.toggle", { key, on: box.checked }); await reload(); } catch (err) { box.checked = !box.checked; toast(err.message); }
  } }));
  const inputs = s.fields.map((f) => h("input", { type: f.kind === "time" ? "time" : "text", name: f.key, inputMode: ["money", "minutes"].includes(f.kind) ? "numeric" : null, maxLength: 200, value: f.value }));
  return [
    h("div", { className: "panel glass" }, toggle("orders_open", "Buyurtma qabul qilish", s.orders_open), toggle("bookings_open", "Bron qabul qilish", s.bookings_open)),
    h("div", { className: "form glass" }, s.fields.map((f, n) => field(f.kind === "money" ? `${f.label}, so'm (0 bo'lsa yo'q)` : f.label, inputs[n]))),
    button("Saqlash", "primary block", async () => { await api("a.saveSettings", Object.fromEntries(inputs.map((i) => [i.name, i.value]))); await reload(); toast("Saqlandi."); }),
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
    if (n === last) out.replaceChildren(...(list.length ? list.map(orderCard) : [empty("Topilmadi", q ? "Raqam, ism yoki telefon bilan qidiring." : "Yakunlangan buyurtmalar shu yerda saqlanadi.")]));
  };
  await load("");
  return [h("div", { className: "search" }, h("input", { type: "search", name: "q", maxLength: 60, ariaLabel: "Buyurtma qidirish", placeholder: "Buyurtma raqami, ism yoki telefon", oninput: (e) => {
    clearTimeout(wait); const q = e.target.value; wait = setTimeout(() => load(q).catch((err) => toast(err.message)), 300);
  } })), out];
}

async function reviews() {
  const r = await api("a.reviews");
  if (!r.n) return [empty("Baho hali yo'q", "Buyurtma yakunlangach, mijoz ilovada baho va fikr qoldira oladi.")];
  return [h("p", null, `O'rtacha ${r.avg.toFixed(1)}, jami ${r.n} ta baho`), h("div", { className: "stack" }, r.list.map((x) => h("article", { className: "card glass" },
    h("header", null, h("h3", { className: "wrap" }, x.user_name), stars(x.stars)), x.text && h("p", { className: "wrap" }, x.text), h("p", { className: "small muted" }, `Buyurtma №${x.order_id}, ${x.at}`))))];
}

async function promos() {
  const list = await api("a.promos");
  const code = h("input", { type: "text", name: "code", maxLength: 20, autocomplete: "off", placeholder: "SEZON10" });
  const min = h("input", { type: "text", name: "min", inputMode: "numeric", value: "0" });
  let percent = 10;
  return [
    list.length ? h("ul", { className: "list glass" }, list.map((p) => h("li", { className: "dish" }, h("div", { className: "info" }, h("h3", null, `${p.code}, ${p.percent}%`),
      h("p", { className: "small muted" }, `${p.min_order ? `${money(p.min_order)} dan` : "Har qanday summa"}, ${p.used} marta ishlatilgan`)),
      button("O'chirish", "danger", async () => { if (await ask(`${p.code} o'chirilsinmi?`)) await act("a.deletePromo", { code: p.code }); }))))
      : empty("Promokod yo'q", "Kod yarating va mijozlarga tarqating. Har bir mijoz kodni bir marta ishlatadi."),
    h("section", { className: "form glass" }, field("Kod", code), h("div", { className: "split" }, h("span", null, "Chegirma, %"), stepper(percent, (v) => { percent = v; }, { min: 1, max: 90, label: "Chegirma" })),
      field("Eng kam summa, so'm", min),
      button("Promokod yaratish", "primary block", async () => {
        const m = Number(min.value.replace(/[\s.,]/g, "") || 0);
        if (!Number.isInteger(m) || m < 0) { min.focus(); return toast("Summani raqam bilan yozing."); }
        await api("a.addPromo", { code: code.value, percent, min_order: m }); await render(true);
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

export async function adminScreen(section = "orders", ...rest) {
  const chips = h("div", { className: "chips glass lens" }, SECTIONS.map(([k, l]) => h("button", { type: "button", className: "chip", "aria-current": String(k === section), onclick: () => go(k) }, l)));
  const body = await ({ orders, bookings, menu, tables, settings, stats, history, reviews, promos, news, admins: () => admins(isOwner()) }[section] ?? orders)(...rest);
  return [chips, ...body.flat().filter(Boolean)];
}
