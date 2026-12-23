import { button, h, icon, tg, toast } from "./lib.js";

/** Kafe joyi hali belgilanmaganda xarita ochiladigan nuqta. */
export const TASHKENT = { lat: 41.3111, lon: 69.2797 };
const at = (g) => [g.lat, g.lon];

let ready;
/** Leaflet faqat xarita birinchi marta ochilganda yuklanadi. */
const leaflet = () => (ready ??= new Promise((ok, no) => {
  document.head.prepend(h("link", { rel: "stylesheet", href: "./vendor/leaflet.css" }));
  document.head.append(h("script", { src: "./vendor/leaflet.js", onload: () => ok(window.L), onerror: () => { ready = null; no(new Error("leaflet")); } }));
}));

/** Xarita qutisi. setup(map, L) quti ekranga chiqqach chaqiriladi; ekran almashsa xarita o'zi yopiladi. */
export function mapBox(cls, view, setup, options = {}) {
  const box = h("div", { className: `map ${cls}` });
  leaflet().then((L) => {
    let map;
    const ro = new ResizeObserver(() => {
      if (!box.isConnected) { map?.remove(); ro.disconnect(); return; }
      if (map) return void map.invalidateSize();
      if (!box.clientWidth) return;
      map = L.map(box, { zoomControl: false, zoomAnimation: !matchMedia("(prefers-reduced-motion: reduce)").matches, ...options }).setView(at(view.center), view.zoom);
      map.attributionControl.setPrefix(false);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a>' }).addTo(map);
      setup?.(map, L);
    });
    ro.observe(box);
  }).catch(() => box.replaceChildren(h("p", { className: "muted" }, "Xarita yuklanmadi. Internetni tekshirib, sahifani qayta oching.")));
  return box;
}

/** Xaritadagi belgi. tone: new, work, done yoki cafe. */
export const marker = (L, geo, text, tone, title) => L.marker(at(geo), {
  title, alt: title, icon: L.divIcon({ className: "", iconSize: [44, 52], iconAnchor: [22, 50], html: h("span", { className: `pin ${tone}` }, h("b", null, text)) }),
});

export const locate = () => new Promise((ok, no) => {
  const fail = () => no(new Error("no location"));
  const lm = tg?.isVersionAtLeast?.("8.0") && tg.LocationManager;
  const viaBrowser = () => navigator.geolocation
    ? navigator.geolocation.getCurrentPosition((p) => ok({ lat: p.coords.latitude, lon: p.coords.longitude }), fail, { enableHighAccuracy: true, timeout: 10000 }) : fail();
  if (!lm) return viaBrowser();
  const get = () => (lm.isLocationAvailable ? lm.getLocation((l) => (l ? ok({ lat: l.latitude, lon: l.longitude }) : fail())) : viaBrowser());
  lm.isInited ? get() : lm.init(get);
});

/**
 * Joy tanlash: belgi o'rtada turadi, xarita uning ostida suriladi. onPick faqat joy chindan tanlanganda
 * (surilganda yoki joylashuv topilganda) chaqiriladi, shunda boshlang'ich nuqta bexosdan saqlanmaydi.
 */
export function picker(geo, fallback, onPick) {
  let map, moved = false;
  const show = (g) => { onPick(g); map?.setView(at(g), 17); };
  const find = async (quiet) => {
    try {
      const g = await locate();
      // Kutish paytida mijoz xaritani o'zi surgan bo'lsa, tanlovi buzilmaydi.
      if (!quiet || !moved) show(g);
    } catch { if (!quiet) toast("Joylashuvni olib bo'lmadi. Xaritani surib belgilang."); }
  };
  const start = geo ?? fallback ?? TASHKENT;
  const box = mapBox("tall", { center: start, zoom: geo ? 17 : fallback ? 14 : 11 }, (m) => {
    map = m;
    m.on("moveend", () => {
      const c = m.getCenter();
      moved ||= c.distanceTo(at(start)) > 5;
      if (moved) onPick({ lat: c.lat, lon: c.lng });
    });
    if (!geo) find(true);
  });
  return h("div", { className: "picker" }, box, h("span", { className: "pin work aim", ariaHidden: "true" }, h("b")),
    button([icon("target"), "Men turgan joy"], "locate", () => find(false)));
}

/** Tanlangan joyning kichik, surilmaydigan ko'rinishi. */
export const preview = (geo) => mapBox("small", { center: geo, zoom: 16 }, (m, L) => marker(L, geo, "", "work", "Tanlangan joy").addTo(m),
  { dragging: false, touchZoom: false, scrollWheelZoom: false, doubleClickZoom: false, boxZoom: false, keyboard: false });
