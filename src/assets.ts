// Mini App fayllari. public/app ga yangi fayl qo'shsangiz, shu yerga ham yozing.
// @ts-expect-error: fayl kod emas, bayt sifatida olinadi
import f0 from "../public/app/admin.js";
import f1 from "../public/app/app.css";
// @ts-expect-error: fayl kod emas, bayt sifatida olinadi
import f2 from "../public/app/app.js";
import f3 from "../public/app/base.css";
import f4 from "../public/app/fonts/onest-cyrillic-wght-normal.woff2";
import f5 from "../public/app/fonts/onest-latin-wght-normal.woff2";
import f6 from "../public/app/index.html";
// @ts-expect-error: fayl kod emas, bayt sifatida olinadi
import f7 from "../public/app/lib.js";
import f8 from "../public/app/logo-dark.png";
import f9 from "../public/app/logo.png";
import f10 from "../public/app/tokens.css";
import f11 from "../public/app/wreath.png";
// @ts-expect-error: fayl kod emas, bayt sifatida olinadi
import f12 from "../public/app/map.js";
// @ts-expect-error: fayl kod emas, bayt sifatida olinadi
import f13 from "../public/app/profile.js";
import f14 from "../public/app/vendor/maplibre-gl.css";
import f15 from "../public/app/vendor/maplibre-gl.mjs";
import f16 from "../public/app/vendor/maplibre-gl-worker.mjs";
// @ts-expect-error: fayl kod emas, bayt sifatida olinadi
import f21 from "../public/app/map-style.js";
// @ts-expect-error: fayl kod emas, bayt sifatida olinadi
import f20 from "../public/app/stories.js";
// @ts-expect-error: fayl kod emas, bayt sifatida olinadi
import f19 from "../public/app/chat.js";
// @ts-expect-error: fayl kod emas, bayt sifatida olinadi
import f18 from "../public/app/posts.js";
import f17 from "../public/app/vendor/qrcode.mjs";
import i0 from "../public/app/icons/admin.webp";
import i1 from "../public/app/icons/admins.webp";
import i2 from "../public/app/icons/book.webp";
import i3 from "../public/app/icons/cart.webp";
import i4 from "../public/app/icons/done.webp";
import i5 from "../public/app/icons/history.webp";
import i6 from "../public/app/icons/menu.webp";
import i7 from "../public/app/icons/mine.webp";
import i8 from "../public/app/icons/news.webp";
import i9 from "../public/app/icons/promos.webp";
import i10 from "../public/app/icons/reviews.webp";
import i11 from "../public/app/icons/settings.webp";
import i12 from "../public/app/icons/stats.webp";
import i13 from "../public/app/icons/tables.webp";
import i14 from "../public/app/icons/map.webp";
import i17 from "../public/app/icons/chat.webp";
import i16 from "../public/app/icons/posts.webp";
import i15 from "../public/app/icons/profile.webp";

const TYPES: Record<string, string> = {
  html: "text/html; charset=utf-8",
  css: "text/css; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  mjs: "text/javascript; charset=utf-8",
  webp: "image/webp",
  png: "image/png",
  woff2: "font/woff2",
};
const FILES: Record<string, ArrayBuffer> = {
  "icons/admin.webp": i0,
  "icons/admins.webp": i1,
  "icons/book.webp": i2,
  "icons/cart.webp": i3,
  "icons/done.webp": i4,
  "icons/history.webp": i5,
  "icons/menu.webp": i6,
  "icons/mine.webp": i7,
  "icons/news.webp": i8,
  "icons/promos.webp": i9,
  "icons/reviews.webp": i10,
  "icons/settings.webp": i11,
  "icons/stats.webp": i12,
  "icons/tables.webp": i13,
  "icons/map.webp": i14,
  "icons/profile.webp": i15,
  "icons/posts.webp": i16,
  "icons/chat.webp": i17,
  "admin.js": f0,
  "app.css": f1,
  "app.js": f2,
  "base.css": f3,
  "fonts/onest-cyrillic-wght-normal.woff2": f4,
  "fonts/onest-latin-wght-normal.woff2": f5,
  "index.html": f6,
  "lib.js": f7,
  "logo-dark.png": f8,
  "logo.png": f9,
  "tokens.css": f10,
  "wreath.png": f11,
  "map.js": f12,
  "profile.js": f13,
  "vendor/maplibre-gl.css": f14,
  "vendor/maplibre-gl.mjs": f15,
  "vendor/maplibre-gl-worker.mjs": f16,
  "vendor/qrcode.mjs": f17,
  "posts.js": f18,
  "chat.js": f19,
  "stories.js": f20,
  "map-style.js": f21,
};
const etags = new Map<string, string>();

export async function serveApp(path: string, req: Request): Promise<Response> {
  const name = path || "index.html";
  const body = Object.hasOwn(FILES, name) ? FILES[name] : undefined;
  if (!body) return new Response("not found", { status: 404 });
  let etag = etags.get(name);
  if (!etag) {
    const h = new Uint8Array(await crypto.subtle.digest("SHA-256", body));
    etag = `"${[...h.slice(0, 12)].map((b) => b.toString(16).padStart(2, "0")).join("")}"`;
    etags.set(name, etag);
  }
  const ext = name.split(".").pop()!;
  const headers = {
    etag, "content-type": TYPES[ext]!, "x-content-type-options": "nosniff",
    // vendor/ fayllari manzilida versiyasi bor (?v=), shuning uchun qayta so'ralmaydi.
    "cache-control": name.startsWith("vendor/") && new URL(req.url).searchParams.has("v") ? "public, max-age=31536000, immutable" : ext === "woff2" ? "public, max-age=2592000" : "no-cache",
  };
  const seen = req.headers.get("if-none-match")?.replace(/^W\//, "");
  return seen === etag ? new Response(null, { status: 304, headers }) : new Response(body, { headers });
}
