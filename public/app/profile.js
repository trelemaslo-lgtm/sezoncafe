import { customerOrder, go, item, phoneField, reload, render, S } from "./app.js";
import { api, ask, button, empty, field, h, icon, money, pic, tg, tick, toast } from "./lib.js";
import { picker, warmMap } from "./map.js";

const TITLES = { edit: "Profilni tahrirlash", places: "Manzillarim", promos: "Promokodlar", history: "Buyurtmalar tarixi" };
const replace = (r) => location.replace(`#/${r}`); // saqlangan formaga "orqaga" bilan qaytilmaydi

function home() {
  const b = S.boot, photo = tg?.initDataUnsafe?.user?.photo_url;
  const face = h("span", { className: "face", ariaHidden: "true" }, [...b.name][0]?.toUpperCase() ?? "");
  if (photo) { const img = h("img", { src: photo, alt: "", width: 72, height: 72, onerror: () => img.remove() }); face.append(img); }
  const line = (to, art, title, note) => h("li", null, h("button", { type: "button", className: "line", onclick: () => go(to) }, pic(art, 48),
    h("span", null, h("strong", null, title), h("span", { className: "small muted" }, note)), icon("next")));
  const favs = b.favorites.filter(item).length;
  return [
    h("header", { className: "hero me" }, face, h("div", null, h("h1", { className: "wrap" }, b.name, b.verified && tick()), h("p", { className: "num" }, b.phone || "Telefon raqami kiritilmagan"), h("p", { className: "small" }, b.verified ? "Tasdiqlangan mijoz" : `Galochkagacha yana ${b.toVerify} ta buyurtma`)),
      button([icon("edit"), "Tahrirlash"], "onhero", () => go("profile/edit"))),
    h("ul", { className: "list glass" },
      line("profile/history", "history", "Buyurtmalar tarixi", b.orderCount ? `${b.orderCount} ta buyurtma` : "Hali buyurtma yo'q"),
      line("profile/places", "map", "Manzillarim", b.places.length ? b.places.map((p) => p.label).join(", ") : "Xaritada belgilab saqlang"),
      line("profile/promos", "promos", "Promokodlar", "Chegirmalar va kod kiritish"),
      h("li", null, h("button", { type: "button", className: "line", onclick: () => { S.onlyFav = true; S.query = ""; go("menu"); } }, pic("reviews", 48),
        h("span", null, h("strong", null, "Sevimli taomlar"), h("span", { className: "small muted" }, favs ? `${favs} ta taom` : "Taomdagi yurakchani bosing")), icon("next")))),
  ];
}

function edit() {
  const f = { phone: S.boot.phone };
  const name = h("input", { type: "text", name: "name", maxLength: 60, autocomplete: "name", value: S.boot.name });
  return [h("section", { className: "form glass" }, field("Ismingiz", name), phoneField(f)),
    button("Saqlash", "primary block", async () => {
      if (!name.value.trim()) { name.focus(); return toast("Ismingizni yozing."); }
      await api("profile", { name: name.value, phone: f.phone });
      const cart = S.cart; await reload(); S.cart = cart;
      S.form.phone = S.boot.phone; S.book.phone = S.boot.phone;
      toast("Saqlandi."); replace("profile");
    })];
}

function places(id) {
  if (id) return placeForm(id === "new" ? null : S.boot.places.find((p) => p.id === Number(id)), id === "new");
  const list = S.boot.places;
  warmMap();
  return [
    list.length ? h("ul", { className: "list glass" }, list.map((p) => h("li", null, h("button", { type: "button", className: "line", onclick: () => go(`profile/places/${p.id}`) }, pic("map", 48),
      h("span", null, h("strong", { className: "wrap" }, p.label), h("span", { className: "small muted wrap" }, p.address || "Xaritada belgilangan")), icon("next")))))
      : empty("Manzil saqlanmagan", "Uy yoki ishxonangizni xaritada bir marta belgilang, keyin buyurtmada bitta bosishda tanlaysiz.", null, "map"),
    button([icon("plus"), "Manzil qo'shish"], "primary block", () => go("profile/places/new")),
  ];
}
/** Manzil bo'sh bo'lsa, xaritadagi ko'cha nomini yozib beradi; mijoz o'zi yozganiga tegmaydi. */
function suggest(input, on) {
  let last = "";
  return (street) => {
    if (input.value.trim() && input.value !== last) return;
    last = input.value = street ? `${street}, ` : ""; on?.(last);
  };
}
function placeForm(p, fresh) {
  if (!p && !fresh) return [empty("Manzil topilmadi", "U o'chirilgan bo'lishi mumkin.", null, "map")];
  let geo = p ? { lat: p.lat, lon: p.lon } : null;
  const label = h("input", { type: "text", name: "label", maxLength: 30, value: p?.label ?? ["Uy", "Ish"][S.boot.places.length] ?? "" });
  const address = h("input", { type: "text", name: "address", maxLength: 300, autocomplete: "street-address", placeholder: "Ko'cha, uy, qavat, mo'ljal", value: p?.address ?? "" });
  return [
    h("p", { className: "muted" }, "Xaritani suring, belgi eshigingiz ustida tursin."),
    picker(geo, S.boot.cafe.geo, (g) => { geo = g; }, suggest(address)),
    h("section", { className: "form glass" }, field("Nomi", label), field("Aniq manzil", address)),
    button("Saqlash", "primary block", async () => {
      if (!geo) return toast("Avval xaritada joyni belgilang.");
      if (!label.value.trim()) { label.focus(); return toast("Nomini yozing, masalan Uy."); }
      S.boot.places = await api("savePlace", { id: p?.id ?? null, label: label.value, address: address.value, ...geo });
      toast("Manzil saqlandi."); replace("profile/places");
    }),
    p && button("Manzilni o'chirish", "danger block", async () => {
      if (!(await ask(`«${p.label}» o'chirilsinmi?`))) return;
      S.boot.places = await api("deletePlace", { id: p.id }); replace("profile/places");
    }),
  ];
}

/** Savatdagi buyurtma uchun joyni xaritada belgilash. */
export function pinScreen() {
  let geo = S.form.geo;
  const f = S.form, address = h("input", { type: "text", name: "address", maxLength: 300, autocomplete: "street-address", placeholder: "Ko'cha, uy, qavat, mo'ljal", value: f.address, oninput: (e) => { f.address = e.target.value; } });
  return [
    h("h1", null, "Qayerga yetkazamiz?"), h("p", { className: "muted" }, "Xaritani suring, belgi eshigingiz ustida tursin."),
    picker(geo, S.boot.cafe.geo, (g) => { geo = g; }, suggest(address, (v) => { f.address = v; })),
    h("section", { className: "form glass" }, field("Uy raqami va mo'ljal", address)),
    button("Shu joyga yetkazilsin", "primary block", () => {
      if (!geo) return toast("Avval xaritada joyni belgilang.");
      S.form.geo = geo; S.form.key = null; replace("cart");
    }),
  ];
}

async function promos() {
  const list = await api("promos");
  const use = async (code) => {
    S.form.promo = await api("promo", { code }); S.form.key = null;
    toast(`${S.form.promo.code} savatga qo'llandi, ${S.form.promo.percent}% chegirma.`);
    go(Object.values(S.cart).some((n) => n > 0) ? "cart" : "menu");
  };
  const code = h("input", { type: "text", name: "code", maxLength: 20, autocomplete: "off" });
  return [
    h("section", { className: "form glass" }, field("Promokodingiz bormi?", code), button("Qo'llash", "primary block", () => (code.value.trim() ? use(code.value) : code.focus()))),
    list.length ? h("div", { className: "stack" }, list.map((p) => h("article", { className: `coupon glass ${p.used ? "spent" : ""}` },
      h("strong", { className: "num" }, `${p.percent}%`), h("div", null, h("h2", { className: "wrap" }, p.code), h("p", { className: "small muted" }, p.min_order ? `${money(p.min_order)} dan boshlab` : "Har qanday summaga")),
      p.used ? h("span", { className: "small muted" }, "Ishlatilgan") : button("Qo'llash", "quiet", () => use(p.code)))))
      : empty("Hozircha promokod yo'q", "Yangi chegirmalar shu yerda chiqadi.", null, "promos"),
  ];
}

async function history() {
  const first = await api("history");
  if (!first.list.length) return [empty("Hali buyurtma yo'q", "Barcha buyurtmalaringiz shu yerda saqlanadi.", button("Menyuni ochish", "primary", () => go("menu")), "history")];
  const list = h("div", { className: "stack" }, first.list.map(customerOrder));
  let last = first.list.at(-1).id;
  const more = button("Yana ko'rsatish", "quiet block", async () => {
    const page = await api("history", { before: last });
    list.append(...page.list.map(customerOrder));
    last = page.list.at(-1)?.id ?? last; more.hidden = !page.more;
  });
  more.hidden = !first.more;
  return [list, more];
}

export async function profileScreen(section, ...rest) {
  if (!section || !Object.hasOwn(TITLES, section)) return home();
  const body = await { edit, places, promos, history }[section](...rest);
  const title = rest[0] === "new" ? "Yangi manzil" : rest[0] ? "Manzilni tahrirlash" : TITLES[section];
  return [
    h("header", { className: "subhead" }, h("button", { type: "button", className: "iconbtn glass", ariaLabel: "Orqaga", onclick: () => go(rest.length ? `profile/${section}` : "profile") }, icon("back")),
      h("h1", { className: "wrap" }, title), pic({ edit: "profile", places: "map" }[section] ?? section, 48)),
    ...body.flat().filter(Boolean),
  ];
}
