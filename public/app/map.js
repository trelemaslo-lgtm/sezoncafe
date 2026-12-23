import { button, calm, h, icon, tg, toast } from "./lib.js";

/** Kafe joyi hali belgilanmaganda xarita ochiladigan nuqta. */
export const TASHKENT = { lat: 41.3111, lon: 69.2797 };
export const at = (g) => [g.lon, g.lat];
const color = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/** Ikki nuqta orasi, metr. */
export function metres(a, b) {
  const r = Math.PI / 180, x = (b.lon - a.lon) * r * Math.cos(((a.lat + b.lat) / 2) * r), y = (b.lat - a.lat) * r;
  return Math.hypot(x, y) * 6371000;
}

/** OpenFreeMap uslubi ilova ranglariga bo'yaladi. Birinchi mos kelgan qoida ishlaydi. */
const PAINT = [
  [/^(background|road_area_pier|road_pier)$/, "--map-land"], [/^(park|landcover_wood)$/, "--map-green"], [/^water/, "--map-water"], [/^landuse_residential$/, "--map-block"],
  [/^building$/, "--map-building"], [/motorway.*inner/, "--map-main"], [/(casing|subtle)$/, "--map-casing"], [/^(highway|tunnel|aeroway)/, "--map-road"], [/^railway.*dashline$/, "--map-land"], [/^(railway|boundary)/, "--map-casing"],
];
const KIND = { background: "background-color", fill: "fill-color", line: "line-color" };
const NAME = ["coalesce", ["get", "name:uz"], ["get", "name:latin"], ["get", "name"]];
function restyle(style) {
  const layers = style.layers.filter((l) => !/shield|disputed/.test(l.id) && l.source !== "ne2_shaded").map((l) => {
    if (l.type === "symbol") return { ...l, layout: { ...l.layout, "text-field": NAME }, paint: { ...l.paint, "text-color": color("--map-text"), "text-halo-color": color("--map-halo"), "text-halo-width": 1.4 } };
    const rule = PAINT.find(([re]) => re.test(l.id));
    if (!rule || !KIND[l.type]) return l;
    const { "fill-outline-color": _, ...paint } = l.paint ?? {};
    return { ...l, paint: { ...paint, [KIND[l.type]]: color(rule[1]) } };
  });
  const top = layers.findIndex((l) => l.type === "symbol");
  layers.splice(top < 0 ? layers.length : top, 0, {
    id: "building-3d", type: "fill-extrusion", source: "openmaptiles", "source-layer": "building", minzoom: 15,
    paint: { "fill-extrusion-color": color("--map-building"), "fill-extrusion-opacity": 0.85, "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
      "fill-extrusion-height": ["interpolate", ["linear"], ["zoom"], 15, 0, 16, ["coalesce", ["get", "render_height"], 4]] },
  });
  return { ...style, light: { anchor: "viewport", intensity: 0.15 }, layers };
}

let ready;
/** Kutubxona va uslub faqat xarita birinchi marta ochilganda yuklanadi. */
const load = () => (ready ??= (async () => {
  document.head.prepend(h("link", { rel: "stylesheet", href: "./vendor/maplibre-gl.css" }));
  const [gl, style] = await Promise.all([import("./vendor/maplibre-gl.mjs"), fetch("https://tiles.openfreemap.org/styles/positron").then((r) => (r.ok ? r.json() : Promise.reject(new Error(`style ${r.status}`))))]);
  gl.setWorkerUrl(new URL("./vendor/maplibre-gl-worker.mjs", import.meta.url).href);
  return { gl, style };
})().catch((e) => { ready = null; throw e; }));

/** Xarita qutisi. setup(map, gl) uslub tayyor bo'lgach chaqiriladi; ekran almashsa xarita o'zi yopiladi. */
export function mapBox(cls, view, setup, options = {}) {
  const box = h("div", { className: `map ${cls}` }, h("div", { className: "mapwait skel", ariaHidden: "true" }));
  const failed = (e) => { console.warn("map", e); box.replaceChildren(h("p", { className: "muted" }, "Xarita ochilmadi. Internetni tekshirib, sahifani qayta oching. Manzilni matn bilan yozsa ham bo'ladi.")); };
  load().then(({ gl, style }) => {
    let map;
    const ro = new ResizeObserver(() => {
      if (!box.isConnected) { map?.remove(); ro.disconnect(); return; }
      if (map || !box.clientWidth) return;
      try {
        map = new gl.Map({ container: box, style: restyle(style), center: at(view.center), zoom: view.zoom, maxPitch: 60, attributionControl: { compact: false }, ...options,
          locale: { "NavigationControl.ZoomIn": "Yaqinlashtirish", "NavigationControl.ZoomOut": "Uzoqlashtirish", "NavigationControl.ResetBearing": "Shimolga qaratish", "AttributionControl.ToggleAttribution": "Xarita manbasi" } });
      } catch (e) { ro.disconnect(); return failed(e); } // eski telefonda WebGL bo'lmasligi mumkin
      map.once("style.load", () => { box.querySelector(".mapwait")?.remove(); setup?.(map, gl); });
    });
    ro.observe(box);
  }).catch(failed);
  return box;
}

/** Xaritadagi belgi. tone: new, work, done yoki cafe. */
export function marker(gl, geo, text, tone, title, onClick) {
  const pin = h("span", { className: `pin ${tone}` }, h("b", null, text));
  const el = onClick ? h("button", { type: "button", className: "pinbox", ariaLabel: title, onclick: (e) => { e.stopPropagation(); onClick(); } }, pin) : h("div", { className: "pinbox", title }, pin);
  return new gl.Marker({ element: el, anchor: "bottom" }).setLngLat(at(geo));
}

const locate = () => new Promise((ok, no) => {
  const fail = () => no(new Error("no location"));
  const lm = tg?.isVersionAtLeast?.("8.0") && tg.LocationManager;
  const viaBrowser = () => navigator.geolocation
    ? navigator.geolocation.getCurrentPosition((p) => ok({ lat: p.coords.latitude, lon: p.coords.longitude }), fail, { enableHighAccuracy: true, timeout: 10000 }) : fail();
  if (!lm) return viaBrowser();
  const get = () => (lm.isLocationAvailable ? lm.getLocation((l) => (l ? ok({ lat: l.latitude, lon: l.longitude }) : fail())) : viaBrowser());
  lm.isInited ? get() : lm.init(get);
});

/** Nuqtaga eng yaqin ko'cha nomi, 90 metrgacha; yuklangan xarita ma'lumotidan olinadi. */
function street(map, g) {
  const k = Math.cos((g.lat * Math.PI) / 180), P = ([lon, lat]) => [(lon - g.lon) * 111320 * k, (lat - g.lat) * 110540];
  let best = 90, name = "";
  for (const f of map.querySourceFeatures("openmaptiles", { sourceLayer: "transportation_name" })) {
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

/**
 * Joy tanlash: belgi o'rtada turadi, xarita uning ostida suriladi. onPick faqat joy chindan tanlanganda
 * (surilganda yoki joylashuv topilganda) chaqiriladi, shunda boshlang'ich nuqta bexosdan saqlanmaydi.
 * onStreet: belgi yaqinidagi ko'cha nomi.
 */
export function picker(geo, fallback, onPick, onStreet) {
  let map, moved = false;
  const start = geo ?? fallback ?? TASHKENT;
  const aim = h("span", { className: "pin work aim", ariaHidden: "true" }, h("b")), hint = h("p", { className: "street small", role: "status", hidden: true });
  const show = (g) => { moved = true; onPick(g); map?.flyTo({ center: at(g), zoom: 17, duration: 1200 }); };
  const find = async (quiet) => {
    try {
      const g = await locate();
      // Kutish paytida mijoz xaritani o'zi surgan bo'lsa, tanlovi buzilmaydi.
      if (!quiet || !moved) show(g);
    } catch { if (!quiet) toast("Joylashuvni olib bo'lmadi. Xaritani surib belgilang."); }
  };
  const box = mapBox("tall", { center: start, zoom: geo ? 17 : fallback ? 14 : 11 }, (m, gl) => {
    map = m;
    m.removeLayer("building-3d"); // hajmli uylar aniq nuqtani to'sadi
    m.addControl(new gl.NavigationControl({ showCompass: false }), "bottom-right");
    const centre = () => { const c = m.getCenter(); return { lat: c.lat, lon: c.lng }; };
    m.on("movestart", () => { aim.classList.add("lift"); hint.hidden = true; });
    m.on("moveend", () => {
      aim.classList.remove("lift");
      moved ||= metres(start, centre()) > 5;
      if (moved) onPick(centre());
    });
    m.on("idle", () => {
      if (!moved && !geo) return;
      const name = m.getZoom() >= 14 ? street(m, centre()) : "";
      hint.textContent = name; hint.hidden = !name;
      if (name) onStreet?.(name);
    });
    if (!geo) find(true);
  }, { dragRotate: false, pitchWithRotate: false, touchPitch: false });
  return h("div", { className: "picker" }, box, aim, hint, button([icon("target"), "Men turgan joy"], "locate", () => find(false)));
}

/** Tanlangan joyning kichik, surilmaydigan ko'rinishi. */
export const preview = (geo) => mapBox("small", { center: geo, zoom: 16 }, (m, gl) => marker(gl, geo, "", "work", "Tanlangan joy").addTo(m), { interactive: false });

/** Kafe bilan buyurtma orasidagi yoy va ko'p buyurtma tushgan joylar qatlami. */
export function orderLayers(map) {
  const none = { type: "FeatureCollection", features: [] };
  map.addSource("way", { type: "geojson", data: none });
  map.addSource("heat", { type: "geojson", data: none });
  map.addLayer({ id: "heat", type: "heatmap", source: "heat", maxzoom: 16, paint: {
    "heatmap-radius": ["interpolate", ["linear"], ["zoom"], 9, 36, 15, 90], "heatmap-intensity": 1.3, "heatmap-opacity": ["interpolate", ["linear"], ["zoom"], 13, 0.8, 16, 0],
    "heatmap-color": ["interpolate", ["linear"], ["heatmap-density"], 0, color("--heat-0"), 0.25, color("--heat-1"), 0.6, color("--heat-2"), 1, color("--heat-3")] } });
  map.addLayer({ id: "way", type: "line", source: "way", layout: { "line-cap": "round" }, paint: { "line-color": color("--color-accent"), "line-width": 4, "line-dasharray": [0.1, 2] } });
  return {
    way(a, b) {
      const pts = a && b ? Array.from({ length: 33 }, (_, i) => {
        const t = i / 32, bend = 4 * t * (1 - t) * 0.12;
        return [a.lon + (b.lon - a.lon) * t - (b.lat - a.lat) * bend, a.lat + (b.lat - a.lat) * t + (b.lon - a.lon) * bend];
      }) : null;
      map.getSource("way").setData(pts ? { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: pts } } : none);
    },
    heat(list) { map.getSource("heat").setData({ type: "FeatureCollection", features: list.map((g) => ({ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: at(g) } })) }); },
  };
}
export const glide = () => (calm() ? "auto" : "smooth");
