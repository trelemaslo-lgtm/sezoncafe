/**
 * Xarita uslubi: faqat ilovaga kerakli qatlamlar, ranglar tokens.css dan.
 * Manba: OpenFreeMap (OpenMapTiles sxemasi, OpenStreetMap ma'lumoti).
 * tiles: joriy xarita bo'laklari manzili.
 */
export function mapStyle(tiles) {
  const css = getComputedStyle(document.documentElement), c = (name) => css.getPropertyValue(name).trim();
  const src = "openmaptiles", is = (...v) => ["match", ["get", "class"], v, true, false];
  const wide = (...stops) => ["interpolate", ["exponential", 1.4], ["zoom"], ...stops];
  const line = (id, filter, tone, width, more = {}) => ({
    id, type: "line", source: src, "source-layer": "transportation", filter, layout: { "line-cap": "round", "line-join": "round" }, ...more,
    paint: { "line-color": c(tone), "line-width": width, ...more.paint },
  });
  const text = (id, layer, size, more = {}) => ({
    id, type: "symbol", source: src, "source-layer": layer, ...more,
    layout: { "text-field": ["coalesce", ["get", "name:uz"], ["get", "name:latin"], ["get", "name"]], "text-font": ["Noto Sans Regular"], "text-size": size, "text-max-width": 8, ...more.layout },
    paint: { "text-color": c("--map-text"), "text-halo-color": c("--map-halo"), "text-halo-width": 1.4, ...more.paint },
  });
  const small = is("minor", "service"), main = is("primary", "secondary", "tertiary"), big = is("motorway", "trunk"), along = { "symbol-placement": "line", "text-rotation-alignment": "map" };
  return {
    version: 8,
    glyphs: "ofm://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
    light: { anchor: "viewport", intensity: 0.15 },
    sources: { [src]: { type: "vector", tiles, minzoom: 0, maxzoom: 14, attribution: '<a href="https://openfreemap.org" target="_blank" rel="noreferrer">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/" target="_blank" rel="noreferrer">OpenMapTiles</a> <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>' } },
    layers: [
      { id: "land", type: "background", paint: { "background-color": c("--map-land") } },
      { id: "block", type: "fill", source: src, "source-layer": "landuse", maxzoom: 16, filter: is("residential"), paint: { "fill-color": c("--map-block") } },
      { id: "green", type: "fill", source: src, "source-layer": "landcover", filter: is("wood", "grass"), paint: { "fill-color": c("--map-green"), "fill-opacity": 0.7 } },
      { id: "park", type: "fill", source: src, "source-layer": "park", paint: { "fill-color": c("--map-green") } },
      { id: "water", type: "fill", source: src, "source-layer": "water", paint: { "fill-color": c("--map-water") } },
      { id: "river", type: "line", source: src, "source-layer": "waterway", paint: { "line-color": c("--map-water"), "line-width": wide(10, 0.8, 16, 4) } },
      { id: "building", type: "fill", source: src, "source-layer": "building", minzoom: 14, paint: { "fill-color": c("--map-building"), "fill-outline-color": c("--map-casing"), "fill-opacity": ["interpolate", ["linear"], ["zoom"], 14, 0, 14.5, 1] } },
      line("path", is("path", "track"), "--map-casing", 1.2, { minzoom: 15, paint: { "line-dasharray": [2, 2] } }),
      line("rail", is("rail", "transit"), "--map-casing", 1.5, { minzoom: 12, paint: { "line-dasharray": [4, 2] } }),
      line("small-edge", small, "--map-casing", wide(13, 1.5, 16, 9, 18, 22), { minzoom: 13 }),
      line("main-edge", main, "--map-casing", wide(10, 1.6, 14, 6.5, 18, 32), { minzoom: 9 }),
      line("big-edge", big, "--map-casing", wide(6, 1.2, 10, 3.5, 14, 9, 18, 38), { minzoom: 5 }),
      line("small", small, "--map-road", wide(12, 0.6, 13, 0.9, 16, 7, 18, 19), { minzoom: 12 }),
      line("main", main, "--map-road", wide(10, 0.9, 14, 5, 18, 28), { minzoom: 9 }),
      line("big", big, "--map-main", wide(6, 0.7, 10, 2.4, 14, 7, 18, 33), { minzoom: 5 }),
      { id: "border", type: "line", source: src, "source-layer": "boundary", filter: ["<=", ["get", "admin_level"], 4], paint: { "line-color": c("--map-casing"), "line-width": 1.2, "line-dasharray": [3, 2] } },
      { id: "building-3d", type: "fill-extrusion", source: src, "source-layer": "building", minzoom: 14.5, layout: { visibility: "none" },
        paint: { "fill-extrusion-color": c("--map-building"), "fill-extrusion-opacity": 0.85, "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0], "fill-extrusion-height": ["interpolate", ["linear"], ["zoom"], 14.5, 0, 15.5, ["coalesce", ["get", "render_height"], 4]] } },
      // Uy raqami va mo'ljallar: belgini aniq eshik ustiga qo'yish uchun.
      text("house", "housenumber", 10, { minzoom: 17, layout: { "text-field": ["get", "housenumber"] }, paint: { "text-color": c("--color-muted") } }),
      text("landmark", "poi", 11, { minzoom: 15, filter: ["all", ["has", "name"], ["<=", ["get", "rank"], ["step", ["zoom"], 10, 16, 30, 17, 200]]], layout: { "symbol-sort-key": ["get", "rank"], "text-padding": 6 }, paint: { "text-color": c("--color-accent") } }),
      text("street-small", "transportation_name", 11, { minzoom: 14.5, filter: is("minor", "service"), layout: along }),
      text("street", "transportation_name", ["interpolate", ["linear"], ["zoom"], 12, 11, 17, 14], { minzoom: 12, filter: ["!", is("minor", "service", "path", "track")], layout: along }),
      text("district", "place", 12, { minzoom: 11, maxzoom: 16, filter: is("suburb", "quarter", "neighbourhood", "village", "hamlet"), layout: { "symbol-sort-key": ["coalesce", ["get", "rank"], 99] } }),
      text("town", "place", ["interpolate", ["linear"], ["zoom"], 5, 11, 11, 17], { maxzoom: 14, filter: is("city", "town"), layout: { "text-font": ["Noto Sans Bold"], "symbol-sort-key": ["coalesce", ["get", "rank"], 99] } }),
    ],
  };
}
