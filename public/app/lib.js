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
  menu: "M5 4v7a2 2 0 0 0 4 0V4M7 4v16M17 4c-2 1-3 4-3 7h3m0-7v16",
  book: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
  mine: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6",
  admin: "M4 7h10M18 7h2M4 17h2M10 17h10M14 5v4M8 15v4",
  heart: "M12 20s-7.500-4.600-7.500-10.200A4.200 4.200 0 0 1 12 7.300a4.200 4.200 0 0 1 7.500 2.500C19.500 15.400 12 20 12 20z",
  star: "M12 4l2.500 5.200 5.700.8-4.100 4 1 5.700-5.100-2.700-5.100 2.700 1-5.700-4.100-4 5.700-.8z",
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
    out.textContent = String(value); sync(); onChange(value);
  };
  const minus = h("button", { type: "button", ariaLabel: `${label}: kamaytirish`, onclick: () => set(-1) }, icon("minus"));
  const plus = h("button", { type: "button", ariaLabel: `${label}: ko'paytirish`, onclick: () => set(1) }, icon("plus"));
  const sync = () => { minus.disabled = value <= min; plus.disabled = value >= max; box.classList.toggle("zero", value === 0); };
  const box = h("div", { className: "step" }, minus, out, plus);
  sync();
  return box;
}

export const field = (label, control) => h("label", { className: "field" }, h("span", null, label), control);
export const radios = (legend, name, options, value, onChange, cls = "seg") =>
  h("fieldset", null, h("legend", null, legend), h("div", { className: cls }, options.map(([v, l]) =>
    h("label", { className: "opt" }, h("input", { type: "radio", name, value: v, checked: v === value, onchange: () => onChange(v) }), l))));

export const empty = (title, text, action) => h("div", { className: "empty" }, h("h2", null, title), h("p", null, text), action);
export const skeleton = (n = 4) => h("div", { className: "stack", ariaBusy: "true", ariaLabel: "Yuklanmoqda" }, Array.from({ length: n }, () => h("div", { className: "skel" })));

const GOOD = ["confirmed", "done"], LOST = ["rejected", "cancelled", "no_show"];
export const tag = (o) => h("span", { className: `tag ${o.status === "new" ? "new" : GOOD.includes(o.status) ? "good" : LOST.includes(o.status) ? "lost" : ""}` }, o.label);
export const billLines = (lines) => h("ul", null, lines.map((l) => h("li", null, h("span", { className: "wrap" }, `${l.name} × ${l.qty}`), h("span", { className: "price" }, money(l.price * l.qty)))));

export const stars = (n) => h("span", { className: "rated", role: "img", ariaLabel: `${n} yulduz` }, Array.from({ length: n }, () => icon("star")));
