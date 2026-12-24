export const tg = window.Telegram?.WebApp;
export const inTelegram = !!tg?.initData;

/** DOM elementi yaratadi. Matn doim matn bo'lib qo'yiladi, HTML sifatida emas. */
export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k in el && !["list", "form", "type"].includes(k)) el[k] = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  el.append(...kids.flat(Infinity).filter((x) => x != null && x !== false));
  return el;
}

const PATHS = {
  back: "M15 5l-7 7 7 7", next: "M9 5l7 7-7 7", target: "M12 3v3M12 18v3M3 12h3M18 12h3M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10z", edit: "M5 19h3L19 8l-3-3L5 16z",
  heart: "M12 20s-7.500-4.600-7.500-10.200A4.200 4.200 0 0 1 12 7.300a4.200 4.200 0 0 1 7.500 2.500C19.500 15.400 12 20 12 20z",
  star: "M12 4l2.500 5.200 5.700.8-4.100 4 1 5.700-5.100-2.700-5.100 2.700 1-5.700-4.100-4 5.700-.8z",
  send: "M12 19V5M6 11l6-6 6 6", chat: "M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-8l-5 4v-4H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z", photo: "M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM3.500 17l5-5 4 4 3-3 5 4.500M15.500 9.500h.01",
  list: "M5 7h14M5 12h14M5 17h9", full: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5", combo: "M4 13h16M6 13a6 6 0 0 1 12 0M5 17h14M12 7V5", close: "M6 6l12 12M18 6L6 18",
  flame: "M12 3c1 3.500 5 5.500 5 10.500a5 5 0 0 1-10 0c0-2 .8-3.300 2-4.500.2 1.500.9 2.300 1.700 2.600C10.500 8.500 11 5.500 12 3z", spark: "M12 3l2 7 7 2-7 2-2 7-2-7-7-2 7-2z", crown: "M4 18h16M4.500 15L4 7l4.500 3.500L12 5l3.500 5.500L20 7l-.5 8z",
  plus: "M12 6v12M6 12h12", minus: "M6 12h12", pin: "M12 21s7-6 7-11a7 7 0 0 0-14 0c0 5 7 11 7 11zM12 8v4M10 10h4",
};
export function icon(name) {
  const NS = "http://www.w3.org/2000/svg";
  const s = document.createElementNS(NS, "svg");
  s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("class", "ico"); s.setAttribute("aria-hidden", "true");
  const p = document.createElementNS(NS, "path");
  p.setAttribute("d", PATHS[name]); s.append(p);
  return s;
}

/**
 * Sahifa surilganda tepadan chiqib ketayotgan bloklar kesilmasdan, silliq xiralashib kichrayadi.
 * Shisha panelning o'zi xiralashadi, uni o'ragan blok emas: aks holda shisha ortidagi xiralik yo'qolib qoladi.
 */
export function fadeTop(view) {
  // Ekranning eng tepasida fon rangidagi parda: blok chetga tiqilib emas, erib yo'qoladi.
  const veil = h("div", { className: "veil", ariaHidden: "true" }), still = calm();
  document.body.append(veil);
  const FIXED = ".chips, .dock, .who, .map, dialog";
  let faded = new Set(), frame = 0;
  const run = () => {
    frame = 0;
    veil.style.opacity = Math.min(1, scrollY / 48).toFixed(3);
    if (still) return;
    const next = [], bar = view.querySelector(".chips, .who")?.getBoundingClientRect();
    // Yuqoriga yopishgan panel bo'lsa, bloklar uning ostiga kirib yo'qoladi.
    const edge = bar && bar.top < 24 ? bar.top + bar.height / 2 : 0;
    const walk = (box) => {
      for (const el of box.children) {
        const r = el.getBoundingClientRect();
        if (r.top >= edge) { if (r.left < innerWidth && r.top > innerHeight) break; continue; }
        if (r.bottom <= edge - 40 || r.right <= 0 || r.left >= innerWidth || !r.height || el.matches(FIXED)) continue;
        const tall = r.height > innerHeight * 0.55, wraps = !el.matches(".glass") && el.querySelector(".glass, .chips");
        if (el.children.length && (tall || wraps)) { walk(el); continue; }
        next.push([el, Math.max(0, Math.min(1, ((r.bottom - edge) / el.offsetHeight) * 1.2))]);
      }
    };
    walk(view);
    const now = new Set(next.map(([el]) => el));
    for (const el of faded) if (!now.has(el)) el.style.opacity = el.style.scale = el.style.transformOrigin = "";
    for (const [el, k] of next) {
      el.style.opacity = k.toFixed(3); el.style.scale = (0.9 + 0.1 * k).toFixed(4);
      el.style.transformOrigin = "50% 100%"; // pastki chet joyida qoladi, o'lchov kadrdan kadrga o'zgarmaydi
    }
    faded = now;
  };
  addEventListener("scroll", () => { frame ||= requestAnimationFrame(run); }, { passive: true });
}

/** Yon tomonga suriladigan qatorlarni sichqoncha bilan ham ushlab surish mumkin (barmoq bilan surishni brauzer o'zi bajaradi). */
export function dragRows() {
  let row, x, left, moved, last, speed;
  addEventListener("pointerdown", (e) => {
    moved = false;
    row = e.pointerType === "mouse" && e.button === 0 ? e.target.closest?.(".strip, .storyrow, .days, .chiprow, .mapcards") : null;
    if (row) { x = last = e.clientX; left = row.scrollLeft; speed = 0; }
  });
  addEventListener("pointermove", (e) => {
    if (!row) return;
    if (!moved && Math.abs(e.clientX - x) > 6) { moved = true; row.classList.add("held"); }
    if (moved) { row.scrollLeft = left - (e.clientX - x); speed = last - e.clientX; last = e.clientX; }
  });
  const drop = () => {
    if (row && moved) {
      const r = row;
      r.scrollBy({ left: speed * 12, behavior: calm() ? "auto" : "smooth" });
      setTimeout(() => r.classList.remove("held"), 450);
    }
    row = null;
  };
  addEventListener("pointerup", drop); addEventListener("pointercancel", drop);
  // Surish tugaganda ostidagi taom bexosdan ochilib yoki savatga tushib qolmaydi.
  addEventListener("click", (e) => { if (moved) { moved = false; e.preventDefault(); e.stopPropagation(); } }, true);
  addEventListener("dragstart", (e) => { if (row) e.preventDefault(); });
}

/** Sahifa pastidagi imzo: ikki tomonida barg shoxchasi. */
export function signature() {
  const sprig = () => {
    const NS = "http://www.w3.org/2000/svg", s = document.createElementNS(NS, "svg"), add = (d, turn, x, y) => {
      const p = document.createElementNS(NS, "path");
      p.setAttribute("d", d); if (turn != null) p.setAttribute("transform", `translate(${x} ${y}) rotate(${turn})`); else p.setAttribute("fill", "none");
      s.append(p);
    };
    s.setAttribute("viewBox", "0 0 34 50"); s.setAttribute("aria-hidden", "true");
    add("M30 47C14 42 6 26 13 4");
    for (const [x, y, t] of [[13, 5, 8], [10.500, 15, -48], [10.500, 17, 50], [11.500, 26, -62], [12.500, 28, 38], [16.500, 36, -76], [18, 38, 24]]) add("M0 0C-4.500-3.500-4-9 0-12C4-9 4.500-3.500 0 0Z", t, x, y);
    return s;
  };
  return h("footer", { className: "sign" }, h("span", { className: "muted" }, "Designed and created by"), h("span", { className: "mark" }, sprig(), h("strong", null, "711 GROUP"), sprig()));
}

/** Tasdiqlangan mijoz belgisi (kamida 5 ta yetkazilgan buyurtma yoki admin bergan). */
export function tick() {
  const NS = "http://www.w3.org/2000/svg", s = document.createElementNS(NS, "svg"), n = 9;
  const at = (i, r) => { const a = (i * Math.PI) / n - Math.PI / 2; return `${(12 + r * Math.cos(a)).toFixed(2)} ${(12 + r * Math.sin(a)).toFixed(2)}`; };
  const seal = document.createElementNS(NS, "path"), check = document.createElementNS(NS, "path");
  seal.setAttribute("d", `M${at(-1, 9.6)}${Array.from({ length: n }, (_, i) => `Q${at(i * 2, 13.2)} ${at(i * 2 + 1, 9.6)}`).join("")}Z`);
  check.setAttribute("d", "M7.800 12.400l2.900 2.900 5.600-6");
  s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("class", "tick"); s.setAttribute("role", "img"); s.setAttribute("aria-label", "Tasdiqlangan mijoz");
  s.append(seal, check);
  return s;
}

/** 3D ikonka (public/app/icons). */
export const pic = (name, size, cls = "") => h("img", { className: `pic3d ${cls}`, src: `./icons/${name}.webp`, alt: "", width: size, height: size });

export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const SPRING = "cubic-bezier(0.34, 1.56, 0.64, 1)";
export const pop = (el, from = 0.7) => { if (!calm()) el?.animate([{ transform: `scale(${from})` }, { transform: "scale(1)" }], { duration: 380, easing: SPRING }); };

/** Taom rasmi (yoki savat ikonkasi) bosilgan joydan savatga uchadi. */
export function fly(from, src) {
  const to = document.querySelector("#cartbar .btn");
  if (calm() || !to || !from.isConnected) return;
  const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
  const el = h("img", { className: "fly", src: src ?? "./icons/menu.webp", alt: "", width: 48, height: 48 });
  document.body.append(el);
  const x = a.left + a.width / 2 - 24, y = a.top + a.height / 2 - 24, dx = b.left + 32 - x - 24, dy = b.top + b.height / 2 - y - 24;
  el.style.translate = `${x}px ${y}px`;
  el.animate([{ transform: "scale(0.6)", opacity: 0.9 }, { transform: `translate(${dx * 0.45}px, ${Math.min(dy * 0.2, 0) - 70}px) scale(1.1)`, opacity: 1, offset: 0.4 },
    { transform: `translate(${dx}px, ${dy}px) scale(0.3)`, opacity: 0.4 }], { duration: 560, easing: "cubic-bezier(0.4, 0, 0.6, 1)" }).finished.finally(() => { el.remove(); pop(to, 0.95); });
}

/** Yakun ekrani: belgi, matn va logotip barglari yog'ishi. */
export function celebrate(title, text) {
  const box = h("div", { className: "cheer", role: "status" }, h("div", { className: "cheerbox glass" }, pic("done", 112), h("h2", null, title), h("p", { className: "muted" }, text)));
  document.body.append(box);
  if (!calm()) pop(box.querySelector("img"), 0.2);
  leaves(box);
  const close = () => box.isConnected && (calm() ? box.remove() : box.animate({ opacity: 0 }, { duration: 220 }).finished.finally(() => box.remove()));
  box.addEventListener("click", close);
  setTimeout(close, 2600);
}
/** Logotip barglari yog'ishi. */
function leaves(box) {
  if (calm()) return;
  for (let n = 0; n < 18; n++) {
    const l = h("i", { className: "leaf", ariaHidden: "true" });
    l.style.left = `${Math.random() * 100}%`;
    box.append(l);
    const turn = Math.random() * 360, side = Math.random() * 120 - 60;
    l.animate([{ transform: `translate(0, -40px) rotate(${turn}deg)` }, { transform: `translate(${side}px, 105vh) rotate(${turn + 400}deg)` }],
      { duration: 1700 + Math.random() * 1100, delay: Math.random() * 350, fill: "both", easing: "cubic-bezier(0.3, 0.2, 0.7, 1)" }).finished.then(() => l.remove(), () => {});
  }
}

export const money = (n) => `${String(n).replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0")}\u00a0so'm`;

export class ApiError extends Error { constructor(m, status) { super(m); this.status = status; } }
export async function api(method, args = {}) {
  const raw = args instanceof Blob;
  let r, body;
  try {
    r = await fetch(`/api/${method}`, { method: "POST", headers: { "x-init-data": tg?.initData ?? "" }, body: raw ? args : JSON.stringify(args) });
    body = await r.json();
  } catch {
    throw new ApiError("Internet bilan aloqa yo'q. Qayta urinib ko'ring.", 0);
  }
  if (!r.ok) throw new ApiError(body.error ?? "Xatolik yuz berdi.", r.status);
  return body.data;
}

let timer;
export function toast(text) {
  const t = document.getElementById("toast");
  t.textContent = text; t.classList.add("on");
  clearTimeout(timer);
  timer = setTimeout(() => t.classList.remove("on"), 3500);
}

export const ask = (text) => new Promise((ok) =>
  tg?.isVersionAtLeast?.("6.2") ? tg.showConfirm(text, ok) : ok(window.confirm(text)));

const BADGE = { best: ["Best", "crown"], hot: ["Hot", "flame"], zor: ["Zo'r", "star"], new: ["Yangilik", "spark"] };
export const BADGE_LABELS = Object.entries(BADGE).map(([k, [label]]) => [k, label]);
/** Taom rasmidagi belgilar. */
export const badges = (i) => (i.badges.length > 0 || i.parts.length > 0) && h("div", { className: "badges" }, i.parts.length > 0 && h("span", { className: "badge b-combo" }, icon("combo"), "Kombo"), i.badges.map((k) => h("span", { className: `badge b-${k}` }, icon(BADGE[k][1]), BADGE[k][0])));

/** Buyurtma qayerga: manzil, stol nomi yoki olib ketish. */
export const place = (o) => (o.type === "delivery" ? o.address : o.type === "table" ? o.table : "Olib ketish");

/** Chek oynasi: buyurtmadan keyin va buyurtma kartasidan ochiladi. fresh: yangi buyurtma, barglar yog'adi. */
export function receipt(o, cafe, logo, fresh) {
  const row = (a, b, cls = "") => h("div", { className: cls }, h("dt", null, a), h("dd", null, b));
  const sum = o.lines.reduce((n, l) => n + l.price * l.qty, 0);
  const box = h("dialog", { className: "receipt", ariaLabel: `Chek №${o.id}` },
    h("div", { className: "slip" }, h("div", { className: "paper" }, logo,
      h("h2", null, "Xaridingiz uchun rahmat!"), h("p", { className: "muted small" }, fresh ? "Buyurtmangiz yuborildi. Qabul qilinganda botdan xabar keladi." : "Bizni tanlaganingizdan xursandmiz."),
      h("dl", { className: "bill cut" }, row("Chek", `№${o.id}`), row("Vaqt", o.at), o.due && row("Tayyor bo'lsin", o.due), row("To'lov", o.pay === "cash" ? "naqd" : "karta")),
      h("div", { className: "cut goods" }, billLines(o.lines)),
      h("dl", { className: "bill cut" }, o.lines.length > 1 && row("Taomlar", money(sum)),
        o.type === "delivery" && row("Yetkazish", o.delivery_fee ? money(o.delivery_fee) : "bepul"), o.discount > 0 && row(`Chegirma, ${o.promo}`, `−${money(o.discount)}`), row("Jami", money(o.total), "total")),
      h("p", { className: "small muted wrap" }, o.type === "delivery" ? `Manzil: ${o.address}` : place(o)),
      h("p", { className: "wish" }, "Yoqimli ishtaha!"), h("p", { className: "small muted wrap" }, [cafe.name, cafe.phone].filter(Boolean).join(", ")))),
    h("div", { className: "row" }, button("Yopish", "primary", () => box.close())));
  box.addEventListener("click", (e) => e.target === box && box.close());
  box.addEventListener("close", () => box.remove());
  // Orqaga bosilsa yoki boshqa ekran ochilsa, chek ustida qolib ketmaydi.
  addEventListener("hashchange", () => box.open && box.close(), { once: true });
  document.body.append(box);
  box.showModal();
  if (fresh) leaves(box);
}

/** Tugmani so'rov tugaguncha bloklaydi va xatoni ko'rsatadi. */
export async function busy(btn, fn) {
  if (btn.disabled) return;
  btn.disabled = true;
  try {
    await fn();
  } catch (e) {
    console.error(e);
    toast(e instanceof ApiError ? e.message : "Xatolik yuz berdi, qayta urinib ko'ring.");
  } finally {
    btn.disabled = false;
  }
}

export const button = (label, cls, fn, props) =>
  h("button", { type: "button", className: `btn ${cls}`, onclick: (e) => busy(e.currentTarget, () => fn(e)), ...props }, label);

export function stepper(value, onChange, { min = 0, max = 50, label = "" } = {}) {
  const out = h("output", null, String(value));
  const set = (d) => {
    value = Math.min(max, Math.max(min, value + d));
    out.textContent = String(value); sync(); pop(out); onChange(value, d > 0 ? plus : null);
  };
  const minus = h("button", { type: "button", ariaLabel: `${label}: kamaytirish`, onclick: () => set(-1) }, icon("minus"));
  const plus = h("button", { type: "button", ariaLabel: `${label}: ko'paytirish`, onclick: () => set(1) }, icon("plus"), h("span", { className: "word" }, "Savatga"));
  const sync = () => { minus.disabled = value <= min; plus.disabled = value >= max; box.classList.toggle("zero", value === 0); };
  const box = h("div", { className: "step" }, minus, out, plus);
  sync();
  return box;
}

export const field = (label, control) => h("label", { className: "field" }, h("span", null, label), control);
export const radios = (legend, name, options, value, onChange, cls = "seg") =>
  h("fieldset", null, !!legend && h("legend", null, legend), h("div", { className: cls }, options.map(([v, l]) =>
    h("label", { className: "opt" }, h("input", { type: "radio", name, value: v, checked: v === value, onchange: () => onChange(v) }), l))));

export const empty = (title, text, action, art = "menu") => h("div", { className: "empty" }, pic(art, 112, "float"), h("h2", null, title), h("p", null, text), action);
export const toggle = (label, on, onChange) => h("input", { type: "checkbox", role: "switch", className: "toggle", ariaLabel: label, checked: on, onchange: async (e) => {
  const box = e.currentTarget;
  box.disabled = true;
  try { await onChange(box.checked); } catch (err) { box.checked = !box.checked; toast(err.message); } finally { box.disabled = false; }
} });
export const skeleton = (n = 4) => h("div", { className: "stack", ariaBusy: "true", ariaLabel: "Yuklanmoqda" }, Array.from({ length: n }, () => h("div", { className: "skel" })));

const GOOD = ["confirmed", "done"], LOST = ["rejected", "cancelled", "no_show"];
export const tag = (o) => h("span", { className: `tag ${o.status === "new" ? "new" : GOOD.includes(o.status) ? "good" : LOST.includes(o.status) ? "lost" : ""}` }, o.label);
export const billLines = (lines) => h("ul", null, lines.map((l) => h("li", null, h("span", { className: "wrap" }, `${l.name} × ${l.qty}`, l.with && h("span", { className: "with small muted" }, l.with)), h("span", { className: "price" }, money(l.price * l.qty)))));

export const stars = (n) => h("span", { className: "rated", role: "img", ariaLabel: `${n} yulduz` }, Array.from({ length: n }, () => icon("star")));
