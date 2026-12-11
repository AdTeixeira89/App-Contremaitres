// Emplacements repérés d'une intervention : « RM » (terre des masses) ou « Neutre 1, 2, 3… » (terre du neutre).
// Fonctions pures : découpage en images, placement des étiquettes, parcelle contenant un emplacement.
import { toMercator, ringsOf } from "./plan-map.js";
import { locate } from "./geo.js";

/** Emplacements de l'intervention. RM : le poste du listing par défaut (jamais deviné pour une RNG). */
export function spotsOf(iv) {
  const own = Array.isArray(iv.spots) ? iv.spots.filter((s) => s && Number.isFinite(s.lat) && Number.isFinite(s.lon)) : [];
  if (own.length) return own;
  if (iv.earthType === "RM" && Number.isFinite(iv.lat) && Number.isFinite(iv.lon)) return [{ id: "rm", label: "RM", lat: iv.lat, lon: iv.lon, note: null, source: "listing" }];
  return [];
}

export const nextNeutralLabel = (spots) => { const used = new Set(spots.map((s) => s.label)); let n = 1; while (used.has(`Neutre ${n}`)) n++; return `Neutre ${n}`; };

/** Distance au sol (m) entre deux points, projection locale. */
export const groundDistance = (a, b) => { const k = Math.cos(((a.lat + b.lat) / 2) * Math.PI / 180); return Math.hypot((b.lon - a.lon) * 111320 * k, (b.lat - a.lat) * 111132); };

/** Regroupe des points pour que chaque groupe tienne dans un carré de maxSpanM mètres (étendue au sol). Retourne des listes d'indices, triées par premier indice. */
export function groupPoints(points, maxSpanM = 300) {
  const ext = (idx) => { const k = Math.cos((points[idx[0]].lat * Math.PI) / 180), xs = idx.map((i) => points[i].lon * 111320 * k), ys = idx.map((i) => points[i].lat * 111132); return Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)); };
  let groups = points.map((_, i) => [i]);
  for (;;) {
    let best = null;
    for (let a = 0; a < groups.length; a++) for (let b = a + 1; b < groups.length; b++) {
      const merged = [...groups[a], ...groups[b]]; if (ext(merged) > maxSpanM) continue;
      const d = Math.min(...groups[a].flatMap((i) => groups[b].map((j) => groundDistance(points[i], points[j]))));
      if (!best || d < best.d) best = { a, b, d, merged };
    }
    if (!best) break;
    groups = groups.filter((_, i) => i !== best.a && i !== best.b).concat([best.merged]);
  }
  return groups.map((g) => g.sort((x, y) => x - y)).sort((g1, g2) => g1[0] - g2[0]);
}

/** Parcelle (parmi celles ayant un contour) qui contient l'emplacement ; null sinon. */
export function containingParcel(spot, parcels) {
  for (const p of parcels) {
    const rings = ringsOf(p.geometryJson); if (!rings.length) continue;
    const geom = p.geometryJson && typeof p.geometryJson === "string" ? JSON.parse(p.geometryJson) : null;
    try { if (geom && locate(spot.lat, spot.lon, geom)[0]) return p; } catch { /* géométrie inexploitable */ }
  }
  return null;
}

/**
 * Placement des étiquettes (boîte w×h) autour de points en pixels, sans chevauchement entre elles ni avec les points, dans l'image.
 * items : [{ x, y }] ; retourne [{ x, y, w, h, side }] (coin haut-gauche de la boîte), choisi parmi 8 directions et 3 distances.
 */
export function placeLabels(items, widths, height, imgW, imgH, margin = 6) {
  const placed = [], out = [];
  const hit = (a, b) => !(a.x + a.w + 4 < b.x || b.x + b.w + 4 < a.x || a.y + a.h + 4 < b.y || b.y + b.h + 4 < a.y);
  const dirs = [[1, -1], [-1, -1], [1, 1], [-1, 1], [0, -1], [0, 1], [1, 0], [-1, 0]];
  items.forEach((it, i) => {
    const w = widths[i]; let chosen = null;
    outer: for (const dist of [60, 95, 140]) for (const [dx, dy] of dirs) {
      const cx = it.x + dx * dist, cy = it.y + dy * dist, box = { x: cx - w / 2, y: cy - height / 2, w, h: height };
      if (box.x < margin || box.y < margin || box.x + w > imgW - margin || box.y + height > imgH - margin) continue;
      if (placed.some((p) => hit(p, box)) || items.some((o) => o.x > box.x - 8 && o.x < box.x + w + 8 && o.y > box.y - 8 && o.y < box.y + height + 8)) continue;
      chosen = box; break outer;
    }
    if (!chosen) { const x = Math.min(Math.max(it.x + 40, margin), imgW - w - margin), y = Math.min(Math.max(it.y - 70, margin), imgH - height - margin); chosen = { x, y, w, h: height }; }
    placed.push(chosen); out.push(chosen);
  });
  return out;
}
export { toMercator };
