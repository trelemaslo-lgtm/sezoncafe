import { S } from "./app.js";
import { api, button, calm, h, icon, pic, tick, toast } from "./lib.js";

const newKey = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
/** Yuborilmagan matnlar: suhbat kaliti -> matn. */
const drafts = {};

/**
 * Suhbat oynasi, mijoz va admin uchun bitta. load({after|before}) xabarlarni beradi, say({text, key}) yuboradi.
 * mine(m): xabar shu tomonniki. hint: suhbat bo'sh bo'lganda chiqadigan matn.
 */
async function talk(id, load, say, mine, hint) {
  let { list, more, seen } = await load({});
  const box = h("ol", { className: "chat", ariaLabel: "Xabarlar" }), text = h("textarea", { name: "message", rows: 1, maxLength: 1000, ariaLabel: "Xabar", placeholder: "Xabar yozing", value: drafts[id] ?? "" });
  const low = () => innerHeight + scrollY > document.documentElement.scrollHeight - 160;
  const down = (smooth) => scrollTo({ top: document.documentElement.scrollHeight, behavior: smooth && !calm() ? "smooth" : "auto" });
  const older = button("Oldingi xabarlar", "quiet", async () => {
    const r = await load({ before: list[0].id }), tall = document.documentElement.scrollHeight;
    list = [...r.list, ...list]; more = r.more; draw();
    scrollBy(0, document.documentElement.scrollHeight - tall);
  });
  const draw = (fresh = 0) => {
    let day;
    const last = list.findLast?.(mine) ?? [...list].reverse().find(mine);
    box.replaceChildren(...(more ? [h("li", { className: "day" }, older)] : []), ...list.flatMap((m) => {
      const li = h("li", { className: `msg ${mine(m) ? "mine" : ""} ${m.id > fresh && fresh ? "fresh-in" : ""}` }, h("p", null, m.text),
        h("span", { className: "small" }, [m.by, m.at, m === last && (m.id <= seen ? "ko'rildi" : "yuborildi")].filter(Boolean).join(", ")));
      const sep = m.day !== day && h("li", { className: "day small muted" }, m.day);
      day = m.day;
      return sep ? [sep, li] : [li];
    }));
    if (!list.length) box.append(h("li", { className: "hello" }, pic("chat", 104, "float"), h("p", null, hint)));
  };
  const take = (r, always) => {
    const stick = always || low(), last = list.at(-1)?.id ?? 0, next = r.list.filter((m) => m.id > last);
    if (!next.length && r.seen === seen) return;
    seen = r.seen; list.push(...next); draw(last || 1);
    if (next.length && stick) down(true);
  };
  let key = newKey();
  const send = button(icon("send"), "primary round", async () => {
    if (!text.value.trim()) return text.focus();
    const r = await say({ text: text.value, key, after: list.at(-1)?.id ?? 0 });
    key = newKey(); text.value = drafts[id] = ""; take(r, true);
    if (r.delivered === false) toast("Mijoz botni to'xtatgan, xabar faqat ilovada ko'rinadi.");
  }, { ariaLabel: "Yuborish", onpointerdown: (e) => e.preventDefault() }); // bosilganda klaviatura yopilib, tugma siljib ketmasin
  const touch = matchMedia("(pointer: coarse)").matches;
  text.addEventListener("input", () => { drafts[id] = text.value; });
  text.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !touch && !e.isComposing) { e.preventDefault(); send.click(); } });
  // Klaviatura ochiqligida pastki panel joy egallamaydi.
  text.addEventListener("focus", () => { if (touch) document.body.classList.add("typing"); });
  text.addEventListener("blur", () => document.body.classList.remove("typing"));
  const timer = setInterval(async () => {
    if (!box.isConnected) { clearInterval(timer); document.body.classList.remove("typing"); return; }
    if (!document.hidden) try { take(await load({ after: list.at(-1)?.id ?? 0 })); } catch { /* keyingi safar qayta uriniladi */ }
  }, 4000);
  draw();
  // Ekran hali yig'ilayotgan bo'lishi mumkin: sahifaga qo'yilgach oxirgi xabarga tushiladi.
  let tries = 300;
  const settle = () => { if (box.isConnected) down(); else if (tries--) requestAnimationFrame(settle); };
  requestAnimationFrame(settle);
  return [box, h("div", { className: "dock say glass lens" }, text, send)];
}

export async function chatScreen() {
  const nodes = await talk("cafe", (a) => api("chat", a), (a) => api("say", a), (m) => !m.cafe, "Savol, taklif yoki buyurtmangiz haqida yozing. Javob shu yerga va botga keladi.");
  S.boot.unread = 0;
  return [h("header", { className: "split" }, h("h1", { className: "wrap" }, `${S.boot.cafe.name} bilan chat`), pic("chat", 64)), ...nodes];
}

/** Admin tomoni: bitta mijoz bilan suhbat. */
export const customerTalk = (id) => talk(id, (a) => api("a.chat", { id, ...a }), (a) => api("a.say", { id, ...a }), (m) => m.cafe, "Hali xabar yo'q. Birinchi bo'lib yozing, mijoz uni botdan oladi.");
export const nameOf = (u) => [u.name, u.verified && tick()];
