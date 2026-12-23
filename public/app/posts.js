import { drawTabs, go, item, logo, render, S } from "./app.js";
import { shrink } from "./admin.js";
import { api, ask, button, empty, field, h, icon, money, pic, pop, tg, tick, toast } from "./lib.js";

/** Yuklangan lenta. Izohlardan qaytilganda ro'yxat va turgan joy saqlanadi. */
const feed = { list: [], more: false, y: 0, back: false };
/** Hali joylanmagan post; ekran almashsa ham yo'qolmaydi. */
const draft = { text: "", item: null, file: null };

const cafeFace = () => h("span", { className: "ava" }, logo());
const open = (p) => { feed.y = scrollY; feed.back = true; go(`posts/${p.id}`); };

function likeButton(p) {
  const n = h("span"), b = h("button", { type: "button", className: "act", onclick: async () => {
    const was = { liked: p.liked, likes: p.likes };
    p.liked = !p.liked; p.likes += p.liked ? 1 : -1; draw();
    if (p.liked) pop(b.firstChild, 0.3);
    tg?.HapticFeedback?.impactOccurred?.("light");
    b.disabled = true;
    try { p.likes = await api("likePost", { id: p.id, on: p.liked }); } catch (e) { Object.assign(p, was); toast(e.message); }
    b.disabled = false; draw();
  } }, icon("heart"), n);
  const draw = () => { n.textContent = p.likes || ""; b.setAttribute("aria-pressed", String(p.liked)); b.ariaLabel = `Layk, ${p.likes} ta`; };
  draw();
  return b;
}
function dish(p) {
  const i = p.item && item(p.item);
  return i && h("button", { type: "button", className: "line", onclick: () => go(`item/${i.id}`) }, i.photo ? h("img", { src: i.photo, alt: "", width: 52, height: 52, loading: "lazy" }) : pic("menu", 52),
    h("span", null, h("strong", { className: "wrap" }, i.name), h("span", { className: "small muted" }, i.available ? money(i.price) : "Vaqtincha tugagan")), icon("next"));
}
/** full: post alohida ochilgan, matn va rasm to'liq ko'rinadi. */
function card(p, full, onComment = () => open(p)) {
  const body = [p.text && h("p", { className: `said ${full ? "" : "clip"}` }, p.text),
    p.photo && h("img", { className: "snap", src: p.photo, alt: p.text ? "" : "Post rasmi", width: 640, height: 480, loading: full ? "eager" : "lazy" })];
  return h("article", { className: `post glass ${full ? "full" : ""}` },
    h("div", { className: "by" }, cafeFace(), h("p", null, h("strong", { className: "wrap" }, S.boot.cafe.name), h("br"), h("span", { className: "small muted" }, p.at))),
    full ? body : h("button", { type: "button", className: "open", onclick: () => open(p) }, body),
    dish(p),
    h("div", { className: "acts" }, likeButton(p), h("button", { type: "button", className: "act", ariaLabel: `Izohlar, ${p.comments} ta`, onclick: onComment }, icon("chat"), h("span", null, p.comments || "")),
      p.left && h("span", { className: "small muted" }, `${p.left} kundan keyin o'chadi`)),
    full && p.left && h("div", { className: "row" }, button("Tahrirlash", "quiet", () => go(`posts/edit/${p.id}`)), button("O'chirish", "danger", async () => {
      if (!(await ask("Post layk va izohlari bilan o'chirilsinmi? Qaytarib bo'lmaydi."))) return;
      await api("a.deletePost", { id: p.id });
      feed.back = false; go("posts");
    })));
}

/** Admin uchun post yozish. post: tahrirlanayotgan post. */
function compose(post) {
  const d = post ? { text: post.text, item: post.item, file: null } : draft;
  let photo; // undefined: rasm o'zgarmagan, null: olib tashlangan
  const text = h("textarea", { name: "post", maxLength: 1000, ariaLabel: "Post matni", placeholder: "Bugun oshxonada nima yangilik?", value: d.text, oninput: (e) => { d.text = e.target.value; } });
  const img = h("img", { className: "snap", alt: "Tanlangan rasm", width: 640, height: 480 }), off = button("Rasmni olib tashlash", "quiet", () => { d.file = null; photo = null; show(null); });
  const show = (src) => { img.hidden = off.hidden = !src; if (src) img.src = src; };
  show(d.file ? URL.createObjectURL(d.file) : post?.photo);
  const file = h("input", { type: "file", name: "photo", accept: "image/*", ariaLabel: "Rasm tanlash", onchange: async () => {
    if (!file.files[0]) return;
    try { d.file = await shrink(file.files[0]); photo = undefined; show(URL.createObjectURL(d.file)); } catch { toast("Bu rasm ochilmadi, boshqasini tanlang."); }
    file.value = "";
  } });
  const pick = h("select", { className: "pick", name: "item", onchange: () => { d.item = Number(pick.value) || null; } }, h("option", { value: "" }, "Taom biriktirilmagan"),
    S.boot.menu.map((c) => h("optgroup", { label: c.name }, c.items.map((i) => h("option", { value: String(i.id), selected: i.id === d.item }, i.name)))));
  return h("section", { className: "form glass compose" }, text, img,
    h("div", { className: "row" }, h("label", { className: "btn quiet file" }, icon("photo"), "Rasm", file), off), S.boot.menu.length > 0 && field("Qaysi taom haqida", pick),
    button(post ? "Saqlash" : "Joylash", "primary block", async () => {
      if (!d.text.trim() && !d.file && !(post?.photo && photo !== null)) { text.focus(); return toast("Matn yozing yoki rasm qo'shing."); }
      if (d.file) photo = await api("postphoto/new", d.file);
      await api("a.savePost", { id: post?.id ?? null, text: d.text, item: d.item, photo });
      Object.assign(draft, post ? {} : { text: "", item: null, file: null });
      feed.back = false;
      toast(post ? "Saqlandi." : "Post joylandi, bir oydan keyin o'zi o'chadi.");
      if (post) return go(`posts/${post.id}`);
      document.activeElement?.blur();
      await render(true);
    }));
}

async function feedScreen() {
  if (feed.back) requestAnimationFrame(() => scrollTo(0, feed.y));
  else Object.assign(feed, await api("posts"));
  feed.back = false;
  S.boot.newPosts = 0; drawTabs();
  const list = h("ul", { className: "feed" }, feed.list.map((p) => h("li", null, card(p))));
  const more = button("Yana ko'rsatish", "quiet block", async () => {
    const next = await api("posts", { before: feed.list.at(-1).id });
    feed.list.push(...next.list); feed.more = next.more; more.hidden = !next.more;
    list.append(...next.list.map((p) => h("li", null, card(p))));
  }, { hidden: !feed.more });
  return [
    h("header", { className: "split" }, h("h1", null, "Postlar"), pic("posts", 72, "float")),
    S.boot.admin && compose(),
    feed.list.length ? list : empty("Hali post yo'q", S.boot.admin ? "Birinchi postni yozing, mijozlar uni shu yerda ko'radi." : "Yangi taom va yangiliklar shu yerda chiqadi.", null, "posts"),
    more,
  ];
}

const head = (title) => h("header", { className: "subhead" }, h("button", { type: "button", className: "iconbtn glass", ariaLabel: "Orqaga", onclick: () => history.back() }, icon("back")), h("h1", null, title), pic("posts", 48));

async function threadScreen(id) {
  const { thread, ...fresh } = await api("post", { id });
  const p = Object.assign(feed.list.find((x) => x.id === id) ?? {}, fresh);
  const talk = h("ul", { className: "talk" }), title = h("h2");
  let last = 0;
  const text = h("textarea", { name: "comment", maxLength: 500, ariaLabel: "Izoh", placeholder: "Izoh yozing" });
  const post = h("div");
  const drawPost = () => { title.textContent = p.comments ? `Izohlar, ${p.comments} ta` : "Hali izoh yo'q"; post.replaceChildren(card(p, true, () => text.focus())); };
  const row = (c) => {
    const li = h("li", null, c.official ? cafeFace() : h("span", { className: "ava", ariaHidden: "true" }, [...c.name][0]?.toUpperCase()),
      h("div", null, h("p", null, h("strong", null, c.name), c.verified && tick(), c.official && h("span", { className: "tag new" }, "Kafe"), h("br"), h("span", { className: "small muted" }, c.at)), h("p", null, c.text)),
      c.canDelete && h("button", { type: "button", className: "iconbtn", ariaLabel: "Izohni o'chirish", onclick: async () => {
        if (!(await ask("Izoh o'chirilsinmi?"))) return;
        try { await api("deleteComment", { id: c.id }); li.remove(); p.comments--; drawPost(); } catch (e) { toast(e.message); }
      } }, icon("close")));
    return li;
  };
  const more = button("Oldingi izohlar", "quiet block", async () => add(await api("comments", { id, before: last })));
  const add = (t, reset) => {
    if (reset) talk.replaceChildren();
    talk.append(...t.list.map(row)); more.hidden = !t.more; last = t.list.at(-1)?.id ?? last;
  };
  add(thread); drawPost();
  return [head("Post"), post,
    h("section", { className: "form glass reply" }, title, text, button("Yuborish", "primary block", async () => {
      if (!text.value.trim()) return text.focus();
      add(await api("comment", { id, text: text.value }), true);
      p.comments = (await api("post", { id })).comments; text.value = ""; text.blur(); drawPost();
    }), talk, more)];
}

export async function postsScreen(id, sub) {
  if (!id) return feedScreen();
  if (id !== "edit") return threadScreen(Number(id));
  return S.boot.admin ? [head("Postni tahrirlash"), compose(await api("post", { id: Number(sub) }))] : feedScreen();
}
