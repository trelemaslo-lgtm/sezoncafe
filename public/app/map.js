import { button, calm, h, icon, tg, toast } from "./lib.js";
import { mapStyle } from "./map-style.js";

/** Kafe joyi hali belgilanmaganda xarita ochiladigan nuqta. */
export const TASHKENT = { lat: 41.3111, lon: 69.2797 };
export const at = (g) => [g.lon, g.lat];
const color = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/** Ikki nuqta orasi, metr. */
export function metres(a, b) {
  const r = Math.PI / 180, x = (b.lon - a.lon) * r * Math.cos(((a.lat + b.lat) / 2) * r), y = (b.lat - a.lat) * r;
  return Math.hypot(x, y) * 6371000;
}

const VERSION = "6.23.1"; // vendor/ yangilansa, shu ham o'zgaradi: fayllar telefonda bir yil saqlanadi
const LIB = `./vendor/maplibre-gl.mjs?v=${VERSION}`;
const SOURCE = "openmaptiles", HOUR = 3600_000;

const within = (ms, job) => Promise.race([job, new Promise((_, no) => setTimeout(() => no(new Error("timeout")), ms))]);
/** Xarita bo'laklarining joriy manzili. Bir kun telefonda saqlanadi, orqa fonda yangilanib turadi. */
const askTiles = async () => {
  const r = await fetch("https://tiles.openfreemap.org/planet", { signal: AbortSignal.timeout?.(12_000) });
  if (!r.ok) throw new Error(`tiles ${r.status}`);
  const tiles = (await r.json()).tiles.map((u) => u.replace("https://", "ofm://"));
  try { localStorage.setItem("map-tiles", JSON.stringify({ at: Date.now(), tiles })); } catch { /* xotira yopiq bo'lsa ham xarita ishlaydi */ }
  return tiles;
};
const savedTiles = () => { try { const v = JSON.parse(localStorage.getItem("map-tiles")); return Date.now() - v.at < 24 * HOUR ? v : null; } catch { return null; } };
const freshTiles = () => {
  const old = savedTiles();
  if (!old) return askTiles();
  if (Date.now() - old.at > HOUR) askTiles().then((tiles) => { if (tiles[0] !== old.tiles[0]) kept?.map.getSource(SOURCE)?.setTiles(tiles); }, () => {});
  return old.tiles;
};

/** Hozir internetni kutib turgan so'rovlar; bo'lsa, xarita ustida shuni aytib turadi. */
const stuck = new Set();
const showStuck = () => kept?.owner?.classList.toggle("weak", stuck.size > 0);
const pause = (ms, signal) => new Promise((ok) => {
  const end = () => { clearTimeout(t); removeEventListener("online", end); signal.removeEventListener("abort", end); ok(); };
  const t = setTimeout(end, ms);
  addEventListener("online", end); signal.addEventListener("abort", end);
});
/**
 * ofm:// manzillar (bo'lak va shriftlar) shu yerdan o'tadi. Internet uzilsa so'rov xato bermaydi, tarmoq qaytguncha
 * o'zi takrorlanadi: aks holda xaritada bo'sh katak qolib ketadi.
 */
async function fetchPart({ url }, { signal }) {
  const id = {}, real = url.replace("ofm://", "https://");
  try {
    for (let n = 0; ; n++) {
      if (signal.aborted) throw new DOMException("aborted", "AbortError");
      const slow = new AbortController(), t = setTimeout(() => slow.abort(), 15_000), stop = () => slow.abort();
      signal.addEventListener("abort", stop);
      try {
        const r = await fetch(real, { signal: slow.signal });
        if (r.ok) return { data: await r.arrayBuffer() };
        if (r.status < 500 && r.status !== 429) { if (r.status === 404) renew(); return { data: new ArrayBuffer(0) }; }
      } catch { /* quyida qayta uriniladi */ } finally { clearTimeout(t); signal.removeEventListener("abort", stop); }
      if (n > 0) { stuck.add(id); showStuck(); }
      await pause(Math.min(10_000, 600 * 2 ** n), signal);
    }
  } finally { if (stuck.delete(id)) showStuck(); }
}
let renewed = 0;
/** Bo'lak topilmadi: xaritaning eski nashri o'chirilgan bo'lishi mumkin, yangi manzil so'raladi. */
const renew = () => {
  if (Date.now() - renewed < HOUR) return;
  renewed = Date.now();
  askTiles().then((tiles) => kept?.map.getSource(SOURCE)?.setTiles(tiles), () => {});
};

let ready;
/** Kutubxona bir marta yuklanadi. Xarita kerak bo'ladigan ekranlar uni oldindan chaqirib qo'yadi. */
const load = () => (ready ??= within(30_000, (async () => {
  if (!document.getElementById("map-css")) document.head.prepend(h("link", { id: "map-css", rel: "stylesheet", href: `./vendor/maplibre-gl.css?v=${VERSION}` }));
  const [gl, tiles] = await Promise.all([import(LIB), freshTiles()]);
  gl.setWorkerUrl(new URL(`./vendor/maplibre-gl-worker.mjs?v=${VERSION}`, import.meta.url).href);
  gl.addProtocol("ofm", fetchPart);
  return { gl, tiles };
})()).catch((e) => { ready = null; throw e; }));
export const warmMap = () => { (window.requestIdleCallback ?? setTimeout)(() => load().catch(() => {})); };

/**
 * Bitta xarita hamma ekranda ishlatiladi: qayta ochilganda kutilmaydi va telefon xotirasi tejaladi.
 * owner: xarita hozir turgan quti, undo: u ketganda qaytariladigan ishlar.
 */
let kept = null;
const HANDS = ["scrollZoom", "boxZoom", "dragPan", "dragRotate", "keyboard", "doubleClickZoom", "touchZoomRotate", "touchPitch"];
const scheme = () => document.documentElement.dataset.scheme;
function make(gl, tiles, view) {
  const host = h("div", { className: "maphost" });
  const map = new gl.Map({
    container: host, style: mapStyle(tiles), center: at(view.center), zoom: view.zoom, maxPitch: 60, attributionControl: { compact: false }, renderWorldCopies: false, fadeDuration: 120,
    pixelRatio: Math.min(devicePixelRatio || 1, 2), // 3x ekranda ikki barobar ko'p ish, ko'zga farqi yo'q
    locale: { "NavigationControl.ZoomIn": "Yaqinlashtirish", "NavigationControl.ZoomOut": "Uzoqlashtirish", "NavigationControl.ResetBearing": "Shimolga qaratish", "AttributionControl.ToggleAttribution": "Xarita manbasi" },
  });
  const k = { map, host, scheme: scheme(), owner: null, undo: [], styled: new Promise((ok) => { map.once("style.load", ok); }) };
  map.on("error", (e) => console.warn("map", e.error?.message));
  k.drop = () => { if (kept === k) kept = null; map.remove(); };
  return k;
}
function leave(k) {
  for (const f of k.undo.splice(0).reverse()) try { f(); } catch { /* xarita xotirasi tortib olingan bo'lsa, qatlamlar allaqachon yo'q */ }
  k.owner = null; k.map.stop(); k.host.remove();
}

/**
 * Xarita qutisi. setup(map, gl, tie) xarita tayyor bo'lgach chaqiriladi. tie.on, tie.control va tie.undo orqali
 * qo'shilgan hamma narsa ekran almashganda o'zi olib tashlanadi. flat: burib va egib bo'lmaydi, still: umuman surilmaydi.
 */
export function mapBox(cls, view, setup, { flat, still } = {}) {
  const box = h("div", { className: `map ${cls}` });
  const start = () => {
    box.replaceChildren(h("div", { className: "mapwait skel", ariaHidden: "true" }), h("p", { className: "mapweak small", role: "status" }, "Internet sekin, xarita yuklanmoqda"));
    load().then(({ gl, tiles }) => {
      let mine;
      const ro = new ResizeObserver(() => {
        if (!box.isConnected) { ro.disconnect(); if (mine?.owner === box) leave(mine); return; }
        if (mine || !box.clientWidth) return;
        try {
          if (kept?.owner) leave(kept);
          if (kept && kept.scheme !== scheme()) kept.drop();
          kept ??= make(gl, tiles, view);
        } catch (e) { ro.disconnect(); return failed(e); } // eski telefonda WebGL bo'lmasligi mumkin
        const k = mine = kept, { map } = k;
        k.owner = box; showStuck(); box.append(k.host);
        map.resize(); map.jumpTo({ center: at(view.center), zoom: view.zoom, pitch: 0, bearing: 0 });
        for (const n of HANDS) map[n][still || (flat && (n === "dragRotate" || n === "touchPitch")) ? "disable" : "enable"]();
        if (!still) map.touchZoomRotate[flat ? "disableRotation" : "enableRotation"]();
        const lost = () => setTimeout(() => {
          if (k.owner !== box || !map.getCanvas().getContext("webgl2")?.isContextLost()) return;
          ro.disconnect(); leave(k); k.drop(); start(); // telefon xarita xotirasini tortib oldi, qaytadan ochiladi
        }, 1500);
        map.getCanvas().addEventListener("webglcontextlost", lost);
        k.undo.push(() => map.getCanvas().removeEventListener("webglcontextlost", lost));
        const tie = {
          on: (type, f) => { map.on(type, f); k.undo.push(() => map.off(type, f)); },
          control: (c, where) => { map.addControl(c, where); k.undo.push(() => map.removeControl(c)); },
          undo: (f) => k.undo.push(f),
        };
        k.styled.then(() => { if (k.owner !== box) return; box.querySelector(".mapwait")?.remove(); setup?.(map, gl, tie); });
      });
      ro.observe(box);
    }).catch(failed);
  };
  const failed = (e) => {
    console.warn("map", e);
    box.replaceChildren(h("div", { className: "mapfail" }, h("p", null, "Xarita ochilmadi. Manzilni matn bilan yozsangiz ham bo'ladi."), h("button", { type: "button", className: "btn", onclick: start }, "Qayta urinish")));
  };
  start();
  return box;
}

/** Xaritadagi belgi. tone: new, work, done yoki cafe. */
export function marker(gl, geo, text, tone, title, onClick) {
  const pin = h("span", { className: `pin ${tone}` }, h("b", null, text));
  const el = onClick ? h("button", { type: "button", className: "pinbox", ariaLabel: title, onclick: (e) => { e.stopPropagation(); onClick(); } }, pin) : h("div", { className: "pinbox", title }, pin);
  return new gl.Marker({ element: el, anchor: "bottom" }).setLngLat(at(geo));
}

/**
 * Joylashuv. Telefon avval taxminiy, keyin aniqroq nuqta beradi: har yaxshirog'i better(geo) ga beriladi
 * (geo.off: xatolik, metr), 20 metrdan aniq bo'lganda yoki 8 soniyadan keyin eng yaxshisi qaytadi.
 */
const GOOD = 20, WAIT = 8000;
function viaBrowser(better) {
  return new Promise((ok, no) => {
    const gps = navigator.geolocation;
    if (!gps) return no(new Error("none"));
    let best = null, timer;
    const end = (e) => { clearTimeout(timer); gps.clearWatch(id); best ? ok(best) : no(e ?? new Error("timeout")); };
    const id = gps.watchPosition((p) => {
      const g = { lat: p.coords.latitude, lon: p.coords.longitude, off: p.coords.accuracy };
      if (!best) { clearTimeout(timer); timer = setTimeout(end, WAIT); }
      if (!best || g.off < best.off) { best = g; better(g); }
      if (g.off <= GOOD) setTimeout(end);
    }, (e) => { if (e.code === 1 || !best) end(new Error(e.code === 1 ? "denied" : "none")); }, { enableHighAccuracy: true, maximumAge: 0, timeout: 15_000 });
    timer = setTimeout(end, 20_000);
  });
}
async function locate(better) {
  const lm = tg?.isVersionAtLeast?.("8.0") && tg.LocationManager;
  if (!lm) return viaBrowser(better);
  if (!lm.isInited) await within(5000, new Promise((ok) => lm.init(ok))).catch(() => {});
  if (!lm.isLocationAvailable) return viaBrowser(better);
  let best = null;
  for (let i = 0; i < 3; i++) {
    const l = await within(20_000, new Promise((ok) => lm.getLocation(ok))).catch(() => null);
    if (!l) break;
    const g = { lat: l.latitude, lon: l.longitude, off: l.horizontal_accuracy ?? 50 };
    if (!best || g.off < best.off) { best = g; better(g); }
    if (best.off <= GOOD) break;
    await new Promise((ok) => setTimeout(ok, 1500));
  }
  if (best) return best;
  throw new Error(lm.isAccessRequested && !lm.isAccessGranted ? "denied" : "none");
}

/** Nuqtaga eng yaqin ko'cha nomi, 90 metrgacha; yuklangan xarita ma'lumotidan olinadi. */
function street(map, g) {
  const k = Math.cos((g.lat * Math.PI) / 180), P = ([lon, lat]) => [(lon - g.lon) * 111320 * k, (lat - g.lat) * 110540];
  let best = 90, name = "";
  for (const f of map.querySourceFeatures(SOURCE, { sourceLayer: "transportation_name" })) {
    const label = f.properties["name:uz"] ?? f.properties["name:latin"] ?? f.properties.name;
    if (!label) continue;
    for (const line of f.geometry.type === "LineString" ? [f.geometry.coordinates] : f.geometry.type === "MultiLineString" ? f.geometry.coordinates : []) {
      for (let i = 1; i < line.length; i++) {
        const [ax, ay] = P(line[i - 1]), [bx, by] = P(line[i]), dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy;
        const t = len ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len)) : 0, d = Math.hypot(ax + t * dx, ay + t * dy);
        if (d < best) { best = d; name = label; }
      }
    }
  }
  return name;
}

/** Belgi ustidagi yoki yonidagi uy raqami, 25 metrgacha. */
function house(map, g) {
  let best = 25, n = "";
  for (const f of map.querySourceFeatures(SOURCE, { sourceLayer: "housenumber" })) {
    if (f.geometry.type !== "Point") continue;
    const d = metres(g, { lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] });
    if (d < best) { best = d; n = String(f.properties.housenumber ?? ""); }
  }
  return n;
}
export const distance = (m) => (m < 1000 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${(m / 1000).toFixed(1)} km`);

/**
 * Joy tanlash: belgi o'rtada turadi, xarita uning ostida suriladi. onPick faqat joy chindan tanlanganda
 * (surilganda yoki joylashuv aniq topilganda) chaqiriladi, shunda taxminiy nuqta bexosdan saqlanmaydi.
 * onStreet: belgi yaqinidagi ko'cha nomi.
 */
const ROUGH = 120; // bundan noaniq joylashuv o'zi saqlanmaydi, mijoz belgini to'g'rilaydi
export function picker(geo, cafe, onPick, onStreet) {
  let map, ring, moved = false, hand = 0, busy = false, denied = false;
  const start = geo ?? cafe ?? TASHKENT;
  const aim = h("span", { className: "pin work aim", ariaHidden: "true" }, h("b"));
  const spot = h("strong", { className: "one" }), note = h("span", { className: "small muted" }), hint = h("div", { className: "street", role: "status", hidden: true }, spot, note);
  const say = (a, b) => { spot.textContent = a; note.textContent = b; spot.hidden = !a; note.hidden = !b; hint.hidden = !a && !b; };
  /** Topilgan nuqta: aniq bo'lsa tanlanadi, taxminiy bo'lsa faqat ko'rsatiladi. */
  const land = (g) => {
    ring?.(g);
    const sure = g.off <= ROUGH;
    if (sure) { moved = true; onPick({ lat: g.lat, lon: g.lon }); }
    map?.easeTo({ center: at(g), zoom: sure ? 17.5 : Math.log2((156543 * Math.cos((g.lat * Math.PI) / 180) * 110) / g.off), duration: calm() ? 0 : 700 });
    if (!map) say(sure ? "Joylashuvingiz olindi" : "", `Aniqligi ${distance(g.off)}`);
  };
  const find = async (quiet) => {
    if (busy) return;
    if (denied && !quiet && tg?.LocationManager?.openSettings) { denied = false; return tg.LocationManager.openSettings(); }
    busy = true; pinMe.classList.add("busy");
    // Kutish paytida mijoz xaritani o'zi surgan bo'lsa, tanlovi buzilmaydi.
    const from = hand, mine = () => hand === from && box.isConnected;
    try {
      const g = await locate((x) => { if (mine()) land(x); });
      if (mine() && g.off > ROUGH) toast(`Joylashuv taxminiy, xatosi ${distance(g.off)} gacha. Belgini eshigingiz ustiga suring.`);
    } catch (e) {
      denied = e.message === "denied";
      if (!quiet && box.isConnected) toast(denied ? "Joylashuvga ruxsat berilmagan. Telefon sozlamasida ruxsat bering yoki xaritani surib belgilang." : "Joylashuvni olib bo'lmadi. Xaritani surib belgilang.");
    }
    busy = false; pinMe.classList.remove("busy");
  };
  const box = mapBox("tall", { center: start, zoom: geo ? 17.5 : cafe ? 14 : 11 }, (m, gl, tie) => {
    map = m;
    tie.undo(() => { map = null; });
    tie.control(new gl.NavigationControl({ showCompass: false }), "bottom-right");
    const none = { type: "FeatureCollection", features: [] };
    m.addSource("me", { type: "geojson", data: none });
    m.addLayer({ id: "me", type: "fill", source: "me", paint: { "fill-color": color("--tick"), "fill-opacity": 0.16, "fill-outline-color": color("--tick") } });
    tie.undo(() => { m.removeLayer("me"); m.removeSource("me"); });
    /** Joylashuv xatoligi doirasi: mijoz shu doira ichida. */
    ring = (g) => m.getSource("me")?.setData({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [Array.from({ length: 49 }, (_, i) => {
      const a = (i / 48) * 2 * Math.PI;
      return [g.lon + (Math.sin(a) * g.off) / (111320 * Math.cos((g.lat * Math.PI) / 180)), g.lat + (Math.cos(a) * g.off) / 110540];
    })] } });
    const centre = () => { const c = m.getCenter(); return { lat: Number(c.lat.toFixed(6)), lon: Number(c.lng.toFixed(6)) }; };
    tie.on("movestart", (e) => { if (e.originalEvent) hand++; aim.classList.add("lift"); });
    tie.on("moveend", () => {
      aim.classList.remove("lift");
      if (hand && metres(start, centre()) > 3) moved = true;
      if (!moved || !hand) return;
      onPick(centre());
      // Yangi joyning ko'chasi hali noma'lum: eskisi manzilda qolib ketmasin.
      say("", cafe ? `Kafedan ${distance(metres(cafe, centre()))}` : ""); onStreet?.("");
    });
    tie.on("idle", () => {
      if (!moved && !geo) return;
      const g = centre(), near = m.getZoom() >= 14, name = near ? street(m, g) : "", no = near ? house(m, g) : "";
      say([name, no].filter(Boolean).join(", "), cafe ? `Kafedan ${distance(metres(cafe, g))}` : "");
      if (name && map.areTilesLoaded()) onStreet?.(name);
    });
    if (!geo) find(true);
  }, { flat: true });
  const pinMe = button([icon("target"), "Men turgan joy"], "locate", () => { find(false); });
  return h("div", { className: "picker" }, box, aim, hint, pinMe);
}

/** Tanlangan joyning kichik, surilmaydigan ko'rinishi. */
export const preview = (geo) => mapBox("small", { center: geo, zoom: 16 }, (m, gl, tie) => { const p = marker(gl, geo, "", "work", "Tanlangan joy").addTo(m); tie.undo(() => p.remove()); }, { still: true });

/** Kafe bilan buyurtma orasidagi yoy va ko'p buyurtma tushgan joylar qatlami. */
export function orderLayers(map, tie) {
  const none = { type: "FeatureCollection", features: [] };
  map.addSource("way", { type: "geojson", data: none });
  map.addSource("heat", { type: "geojson", data: none });
  map.addLayer({ id: "heat", type: "heatmap", source: "heat", maxzoom: 16, paint: {
    "heatmap-radius": ["interpolate", ["linear"], ["zoom"], 9, 36, 15, 90], "heatmap-intensity": 1.3, "heatmap-opacity": ["interpolate", ["linear"], ["zoom"], 13, 0.8, 16, 0],
    "heatmap-color": ["interpolate", ["linear"], ["heatmap-density"], 0, color("--heat-0"), 0.25, color("--heat-1"), 0.6, color("--heat-2"), 1, color("--heat-3")] } });
  map.addLayer({ id: "way", type: "line", source: "way", layout: { "line-cap": "round" }, paint: { "line-color": color("--color-accent"), "line-width": 4, "line-dasharray": [0.1, 2] } });
  tie.undo(() => { for (const id of ["heat", "way"]) { map.removeLayer(id); map.removeSource(id); } map.setLayoutProperty("building-3d", "visibility", "none"); });
  return {
    way(a, b) {
      const pts = a && b ? Array.from({ length: 33 }, (_, i) => {
        const t = i / 32, bend = 4 * t * (1 - t) * 0.12;
        return [a.lon + (b.lon - a.lon) * t - (b.lat - a.lat) * bend, a.lat + (b.lat - a.lat) * t + (b.lon - a.lon) * bend];
      }) : null;
      map.getSource("way").setData(pts ? { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: pts } } : none);
    },
    /** Hajmli uylar faqat 3D ko'rinishda chiziladi, oddiy ko'rinish yengil qoladi. */
    tall(on) { map.setLayoutProperty("building-3d", "visibility", on ? "visible" : "none"); },
    heat(list) { map.getSource("heat").setData({ type: "FeatureCollection", features: list.map((g) => ({ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: at(g) } })) }); },
  };
}
export const glide = () => (calm() ? "auto" : "smooth");
