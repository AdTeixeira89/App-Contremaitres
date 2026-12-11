// Plan de situation : calculs de carte purs (projection Web Mercator, cadrage, échelle, URL des fonds IGN). Le dessin est dans plan-image.js.
import { zoneRadius } from "./cadastre.js";
const R = 6378137, MAX_LAT = 85.0511287798;
export const WMS = "https://data.geopf.fr/wms-r/wms";
export const LAYERS = { ortho: "ORTHOIMAGERY.ORTHOPHOTOS", cadastre: "CADASTRALPARCELS.PARCELLAIRE_EXPRESS", plan: "GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2" };

export const toMercator = (lon, lat) => { const la = Math.max(-MAX_LAT, Math.min(MAX_LAT, lat)); return [(R * lon * Math.PI) / 180, R * Math.log(Math.tan(Math.PI / 4 + (la * Math.PI) / 360))]; };

/** Anneaux (listes de [lon, lat]) d'une géométrie GeoJSON Polygon / MultiPolygon ; [] si absente ou invalide. */
export function ringsOf(geometry) {
  const g = typeof geometry === "string" ? (() => { try { return JSON.parse(geometry); } catch { return null; } })() : geometry;
  if (g?.type === "Polygon") return g.coordinates;
  if (g?.type === "MultiPolygon") return g.coordinates.flat();
  return [];
}

/** Arrondit les coordonnées (≈ 10 cm) et sérialise : un tableau de tableaux n'est pas stockable tel quel dans Firestore. */
export function geometryToJson(geometry, maxChars = 200000) {
  if (!geometry || !["Polygon", "MultiPolygon"].includes(geometry.type)) return null;
  const r = (n) => Math.round(n * 1e6) / 1e6, round = (c) => (typeof c[0] === "number" ? [r(c[0]), r(c[1])] : c.map(round));
  const json = JSON.stringify({ type: geometry.type, coordinates: round(geometry.coordinates) });
  return json.length <= maxChars ? json : null;
}

/**
 * Cadrage : englobe les anneaux (parcelle cible) et les points, avec marge, étendue minimale en mètres réels, ratio d'image fixé.
 * Retourne { bbox: [minx, miny, maxx, maxy] (mercator), width, height (pixels), mPerPx (mètres réels par pixel), lat }.
 */
export function frame({ rings = [], points = [], minSpanM = 90, margin = 0.3, aspect = 4 / 3, maxPx = 1100 }) {
  const pts = [...rings.flat(), ...points.map((p) => [p.lon, p.lat])];
  if (!pts.length) throw new Error("Aucun élément à cadrer.");
  const m = pts.map(([lo, la]) => toMercator(lo, la));
  let minx = Math.min(...m.map((p) => p[0])), maxx = Math.max(...m.map((p) => p[0])), miny = Math.min(...m.map((p) => p[1])), maxy = Math.max(...m.map((p) => p[1]));
  const lat = pts.reduce((s, p) => s + p[1], 0) / pts.length, k = 1 / Math.cos((lat * Math.PI) / 180);   // 1 m réel = k m en Mercator
  let w = (maxx - minx) * (1 + 2 * margin), h = (maxy - miny) * (1 + 2 * margin);
  w = Math.max(w, minSpanM * k); h = Math.max(h, (minSpanM / aspect) * k);
  if (w / h < aspect) w = h * aspect; else h = w / aspect;
  const cx = (minx + maxx) / 2, cy = (miny + maxy) / 2;
  const width = maxPx, height = Math.round(maxPx / aspect);
  return { bbox: [cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2], width, height, mPerPx: w / width / k, lat };
}

/** Projette (lon, lat) en pixels de l'image. */
export const projector = ({ bbox, width, height }) => (lon, lat) => { const [x, y] = toMercator(lon, lat); return [((x - bbox[0]) / (bbox[2] - bbox[0])) * width, ((bbox[3] - y) / (bbox[3] - bbox[1])) * height]; };

/** Longueur « ronde » de la barre d'échelle : { meters, px }. */
export function scaleBar(mPerPx, targetPx = 160) {
  const raw = mPerPx * targetPx, steps = [5, 10, 20, 25, 50, 100, 200, 250, 500, 1000];
  const meters = steps.reduce((best, s) => (Math.abs(s - raw) < Math.abs(best - raw) ? s : best), steps[0]);
  return { meters, px: meters / mPerPx };
}

export function wmsUrl(layer, { bbox, width, height }, format = "image/jpeg", transparent = false) {
  const q = new URLSearchParams({ SERVICE: "WMS", VERSION: "1.3.0", REQUEST: "GetMap", LAYERS: layer, STYLES: "", CRS: "EPSG:3857", BBOX: bbox.map((v) => v.toFixed(2)).join(","), WIDTH: width, HEIGHT: height, FORMAT: format });
  if (transparent) q.set("TRANSPARENT", "TRUE");
  return `${WMS}?${q}`;
}

/** Emplacement des travaux : saisi par l'utilisateur pour la parcelle, sinon le poste du listing pour une RM ; null sinon (rien n'est deviné pour une RNG). */
export function workPointOf(parcel, iv, spots = []) {
  const z = parcel.workZone;
  if (z && z.lat !== null && z.lat !== undefined && z.lon !== null && z.lon !== undefined) return { lat: z.lat, lon: z.lon, source: "saisi" };
  const own = spots.find((s) => (parcel.spotLabels || []).includes(s.label));   // emplacement repéré dans cette parcelle (« Neutre 2 »…)
  if (own) return { lat: own.lat, lon: own.lon, source: own.source === "listing" ? "listing" : "saisi", label: own.label };
  if (iv.earthType === "RM" && iv.lat !== null && iv.lat !== undefined) return { lat: iv.lat, lon: iv.lon, source: "listing" };
  return null;
}

/** Légende du plan (texte imprimé sous l'image). */
export function planLegend(parcel, iv, point, today = new Date()) {
  const z = parcel.workZone, out = [];
  if (ringsOf(parcel.geometryJson).length) out.push("Contour jaune : parcelle concernée par la demande (tracé uniquement dans la zone d'intervention).");
  if (point) {
    out.push(`Point rouge : ${iv.transformerRef ? `ouvrage ${iv.transformerRef}` : "emplacement des travaux"}${point.source === "listing" ? " (position GPS du listing, indicative)" : " (position indiquée par l'entreprise)"}.`);
    out.push(`Cercle rouge en tirets : zone d'intervention, ${zoneRadius(z?.radiusM)} m de rayon autour du point (20 m au maximum)${z?.trenchM ? `, tranchée d'environ ${z.trenchM} m` : ""}.`);
  } else out.push("L'emplacement exact des travaux sera précisé sur place avec vous.");
  if (z?.note) out.push(`Précision : ${z.note}`);
  out.push(`Plan établi le ${today.getUTCDate().toString().padStart(2, "0")}/${(today.getUTCMonth() + 1).toString().padStart(2, "0")}/${today.getUTCFullYear()} à partir de données IGN (photographie aérienne, parcellaire express). Positions indicatives : elles seront confirmées sur place avant tout travail.`);
  return out;
}

/** Centre de la partie d'une parcelle située dans le disque de la zone (échantillonnage) : sert à placer l'étiquette. null si la parcelle n'entre pas dans la zone. */
export function zoneCentroid(rings, center, radiusM, n = 24) {
  const kx = 111320 * Math.cos((center.lat * Math.PI) / 180), ky = 111132;
  const poly = rings.map((r) => r.map(([lo, la]) => [(lo - center.lon) * kx, (la - center.lat) * ky]));
  if (!poly.length) return null;
  const inRing = (x, y, ring) => { let ins = false; for (let i = 0, m = ring.length; i < m; i++) { const [x1, y1] = ring[i], [x2, y2] = ring[(i + 1) % m]; if ((y1 > y) !== (y2 > y) && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1) ins = !ins; } return ins; };
  let sx = 0, sy = 0, c = 0;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const x = ((i + 0.5) / n * 2 - 1) * radiusM, y = ((j + 0.5) / n * 2 - 1) * radiusM;
    if (x * x + y * y > radiusM * radiusM) continue;
    if (poly.reduce((a, r) => a + (inRing(x, y, r) ? 1 : 0), 0) % 2 === 1) { sx += x; sy += y; c++; }   // règle pair/impair : les trous sont exclus
  }
  return c ? { lon: center.lon + sx / c / kx, lat: center.lat + sy / c / ky, share: c / (Math.PI * n * n / 4) } : null;
}
