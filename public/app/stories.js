import { go, item, S } from "./app.js";
import { shrink } from "./admin.js";
import { api, ask, button, field, h, icon, money, pic, tg, toast } from "./lib.js";

const SHOW = 6000; // bitta istoriya ekranda turadigan vaqt
const draft = { text: "", item: null, file: null };
let fetched = Date.now();
const fresh = () => S.boot.stories.filter((s) => s.until > Date.now());

/** Menyuda logo ostidagi doirachalar. Ko'rilmagani rangli halqada; admin birinchi doiracha bilan yangisini qo'yadi. */
export function storyRow() {
  const row = h("ul", { className: "storyrow", ariaLabel: "Istoriyalar" });
  const draw = () => {
    const list = fresh();
    row.hidden = !list.length && !S.boot.admin;
    row.replaceChildren(...[
      S.boot.admin && h("li", null, h("button", { type: "button", className: "story", onclick: () => go("admin/story") }, h("span", { className: "ring add" }, icon("plus")), h("span", { className: "one" }, "Qo'shish"))),
      ...list.map((s, n) => h("li", null, h("button", { type: "button", className: "story", ariaLabel: `${s.seen ? "" : "Yangi "}istoriya: ${label(s)}`, onclick: () => view(list, n, draw) },
        h("span", { className: `ring ${s.seen ? "seen" : ""}` }, h("img", { src: s.photo, alt: "", width: 50, height: 50 })), h("span", { className: "one" }, label(s))))),
    ].filter(Boolean));
  };
  draw();
  if (Date.now() - fetched > 60_000) {
    fetched = Date.now();
    api("stories").then((l) => { S.boot.stories = l; draw(); }, () => {});
  }
  return row;
}
const label = (s) => (s.item && item(s.item)?.name) || s.at;

/** To'liq ekranli ko'rish: chapga yoki o'ngga bosish, ushlab turib to'xtatish, pastga surib yopish. */
function view(list, n, done) {
  let run, held = false, from = null, after = done, timer;
  const bars = h("div", { className: "ticks", ariaHidden: "true" }), img = h("img", { className: "frame", alt: "" }), back = h("img", { className: "haze", alt: "" });
  const when = h("span", { className: "small" }), foot = h("div", { className: "storyfoot" });
  const box = h("dialog", { className: "viewer", ariaLabel: "Istoriya" }, back, img,
    h("div", { className: "storytop" }, bars, h("div", null, h("strong", { className: "one" }, S.boot.cafe.name), when, h("button", { type: "button", className: "iconbtn", ariaLabel: "Yopish", onclick: () => close() }, icon("close")))), foot);
  const hold = (on) => { held = on; if (!run) return; on || document.hidden ? run.pause() : run.play(); };
  const show = (to) => {
    if (to >= list.length) return close();
    n = Math.max(0, to);
    const s = list[n], dish = s.item && item(s.item);
    run?.cancel(); run = null;
    bars.replaceChildren(...list.map((_, i) => h("i", null, h("b", { className: i < n ? "full" : "" }))));
    when.textContent = s.at;
    foot.replaceChildren(...[
      s.text && h("p", null, s.text),
      dish && h("button", { type: "button", className: "line", onclick: () => close(() => go(`item/${dish.id}`)) }, dish.photo ? h("img", { src: dish.photo, alt: "", width: 48, height: 48 }) : pic("menu", 48),
        h("span", null, h("strong", { className: "wrap" }, dish.name), h("span", { className: "small" }, dish.available ? money(dish.price) : "Vaqtincha tugagan")), icon("next")),
      S.boot.admin && h("div", { className: "split" }, h("span", { className: "small" }, `${s.views} kishi ko'rdi`), h("button", { type: "button", className: "btn", onclick: async () => {
        hold(true);
        if (!(await ask("Istoriya o'chirilsinmi?"))) return hold(false);
        try { S.boot.stories = await api("a.deleteStory", { id: s.id }); close(() => { done(); toast("Istoriya o'chirildi."); }); } catch (e) { hold(false); close(() => { done(); toast(e.message); }); }
      } }, "O'chirish")),
    ].filter(Boolean));
    img.alt = s.text || label(s);
    clearTimeout(timer);
    const ready = () => {
      if (list[n] !== s || !box.isConnected) return;
      if (!s.seen) { s.seen = true; api("seeStory", { id: s.id }).catch(() => {}); }
      run = bars.children[n].firstChild.animate([{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }], { duration: SHOW, fill: "forwards" });
      run.onfinish = () => show(n + 1);
      if (held || document.hidden) run.pause();
      if (list[n + 1]) new Image().src = list[n + 1].photo;
    };
    img.src = back.src = s.photo;
    // Rasm ochilmasa (masalan, istoriya hozirgina o'chirilgan), keyingisiga o'tiladi.
    img.decode().then(ready, () => { if (list[n] === s && box.isConnected) timer = setTimeout(() => show(n + 1), 800); });
  };
  const end = () => {
    removeEventListener("popstate", end); document.removeEventListener("visibilitychange", wake);
    clearTimeout(timer); run?.cancel(); box.close(); box.remove();
    if (tg?.BackButton) tg.BackButton.hide();
    after();
  };
  /** "Orqaga" tugmasi ham istoriyani yopadi, shuning uchun yopish doim tarix orqali o'tadi. */
  const close = (then = done) => { if (!box.isConnected) return; after = then; history.back(); };
  const wake = () => hold(held);
  box.addEventListener("cancel", (e) => { e.preventDefault(); close(); });
  box.addEventListener("keydown", (e) => { if (e.key === "ArrowRight") show(n + 1); if (e.key === "ArrowLeft") show(n - 1); });
  box.addEventListener("pointerdown", (e) => { if (e.target.closest("button")) return; from = { x: e.clientX, y: e.clientY, t: Date.now() }; hold(true); });
  box.addEventListener("pointerup", (e) => {
    if (!from) return;
    const dx = e.clientX - from.x, dy = e.clientY - from.y, quick = Date.now() - from.t < 300;
    from = null; hold(false);
    if (dy > 80 && dy > Math.abs(dx)) close();
    else if (Math.abs(dx) > 50) show(dx < 0 ? n + 1 : n - 1);
    else if (quick && Math.abs(dy) < 12) show(e.clientX < innerWidth / 3 ? n - 1 : n + 1);
  });
  box.addEventListener("pointercancel", () => { from = null; hold(false); });
  box.addEventListener("contextmenu", (e) => e.preventDefault());
  document.addEventListener("visibilitychange", wake);
  document.body.append(box);
  history.pushState({ story: true }, "");
  addEventListener("popstate", end);
  tg?.BackButton?.show();
  box.showModal();
  show(n);
}

/** Admin: yangi istoriya. */
export function storyForm() {
  const img = h("img", { className: "snap", alt: "Tanlangan rasm", width: 480, height: 640 });
  const show = () => { img.hidden = !draft.file; if (draft.file) img.src = URL.createObjectURL(draft.file); };
  show();
  const file = h("input", { type: "file", name: "photo", accept: "image/*", ariaLabel: "Rasm tanlash", onchange: async () => {
    if (!file.files[0]) return;
    try { draft.file = await shrink(file.files[0]); show(); } catch { toast("Bu rasm ochilmadi, boshqasini tanlang."); }
    file.value = "";
  } });
  const pick = h("select", { className: "pick", name: "item", onchange: () => { draft.item = Number(pick.value) || null; } }, h("option", { value: "" }, "Taom biriktirilmagan"),
    S.boot.menu.map((c) => h("optgroup", { label: c.name }, c.items.map((i) => h("option", { value: String(i.id), selected: i.id === draft.item }, i.name)))));
  return [h("section", { className: "form glass compose" }, img, h("label", { className: "btn quiet file" }, icon("photo"), "Rasm tanlash", file),
    h("textarea", { name: "story", rows: 2, maxLength: 200, ariaLabel: "Yozuv", placeholder: "Rasm ustidagi yozuv, shart emas", value: draft.text, oninput: (e) => { draft.text = e.target.value; } }),
    S.boot.menu.length > 0 && field("Qaysi taom haqida", pick),
    button("Istoriyaga qo'yish", "primary block", async () => {
      if (!draft.file) return toast("Avval rasm tanlang.");
      const photo = await api("postphoto/new", draft.file);
      S.boot.stories = await api("a.addStory", { photo, text: draft.text, item: draft.item });
      Object.assign(draft, { text: "", item: null, file: null });
      toast("Istoriya qo'yildi, 24 soatdan keyin o'zi o'chadi.");
      go("menu");
    }))];
}
