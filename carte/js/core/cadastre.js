// Cadastre : IGN API Carto (service public sans clé, appelé directement depuis le navigateur — CORS vérifié).
// Aucune parcelle n'est inventée : service indisponible ou réponse inattendue => CadastreUnavailable.
import { circlePolygon, locate, polygonGap } from "./geo.js";

export const APICARTO_URL = "https://apicarto.ign.fr/api/cadastre/parcelle";
const PAGE_LIMIT = 100;
export class CadastreUnavailable extends Error {}

export async function fetchParcels(area, { fetchFn = fetch, url = APICARTO_URL } = {}) {
  let resp;
  try { resp = await fetchFn(`${url}?geom=${encodeURIComponent(JSON.stringify(area))}&_limit=${PAGE_LIMIT}`); }
  catch (e) { throw new CadastreUnavailable(`Service cadastral IGN injoignable : ${e.message}`); }
  if (!resp.ok) throw new CadastreUnavailable(`Service cadastral IGN : réponse HTTP ${resp.status}`);
  let data;
  try { data = await resp.json(); if (!Array.isArray(data.features)) throw new Error("x"); }
  catch { throw new CadastreUnavailable("Service cadastral IGN : réponse inattendue (pas une FeatureCollection)"); }
  const warnings = data.features.length >= PAGE_LIMIT ? [`${PAGE_LIMIT} parcelles ou plus renvoyées : résultat peut-être tronqué`] : [];
  return { features: data.features, source: "IGN API Carto — cadastre/parcelle (Etalab)", fetchedAt: new Date().toISOString(), warnings };
}

/** Parcelle par identifiant cadastral (IDU) : sert à récupérer le contour d'une parcelle ajoutée à la main. null si introuvable ou service indisponible. */
export async function fetchParcelByIdu(idu, { fetchFn = fetch, url = APICARTO_URL } = {}) {
  try {
    const res = await fetchFn(`${url}?idu=${encodeURIComponent(idu)}&_limit=1`);
    if (!res.ok) return null;
    const data = await res.json();
    return Array.isArray(data.features) && data.features.length === 1 ? data.features[0] : null;
  } catch { return null; }
}

export function parcelFields(feature) {
  const p = feature.properties || {};
  return { idu: p.idu ?? null, section: p.section ?? null, numero: p.numero ?? null, commune: p.nom_com ?? null,
    insee: p.code_dep && p.code_com ? `${p.code_dep}${p.code_com}` : null };
}

export function normalizeParcelRef(section, numero) {
  if (!section || !numero || !/^\d+$/.test(String(numero).trim())) return null;
  return [String(section).trim().toUpperCase().replace(/^0+/, "") || "0", String(parseInt(numero, 10))];
}

/** Règle métier : la zone d'intervention s'étend au plus à 20 m autour du poteau (ou du poste) ; on ne retient qu'une ou deux parcelles par emplacement. */
export const MAX_WORK_ZONE_M = 20, MAX_PARCELS_PER_SPOT = 2;
export const DEFAULT_WORK_RADIUS_M = MAX_WORK_ZONE_M, DEFAULT_NEIGHBOR_RADIUS_M = MAX_WORK_ZONE_M;
/** Rayon effectif de la zone : réglage de l'administrateur, jamais au-delà de 20 m. */
export const zoneRadius = (v) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.min(n, MAX_WORK_ZONE_M) : MAX_WORK_ZONE_M; };

export const BOUNDARY_TOL_M = 3, ADJACENT_TOL_M = 1;
/**
 * Parcelles retenues pour un emplacement. Règle de terrain : on ne traverse jamais une route. Une seule parcelle, celle qui contient le point (à défaut, la plus proche : point sur la voie) ;
 * une seconde seulement si le point est à la limite des deux parcelles (à moins de 3 m de chacune) ET qu'elles se touchent (aucune route, aucun fossé entre elles). Au plus `max`.
 * ctx = { lat, lon } active cette règle ; sans ctx : ancien comportement (principale puis les plus proches). Retourne { kept, dropped }.
 */
export function pickParcels(hits, max = MAX_PARCELS_PER_SPOT, ctx = null) {
  const order = { principal: 0, zone: 1, neighbor: 2 };
  const sorted = [...hits].filter((h) => h.role !== "neighbor").sort((a, b) => order[a.role] - order[b.role] || a.edgeDistanceM - b.edgeDistanceM);
  if (!ctx) return { kept: sorted.slice(0, max), dropped: sorted.slice(max) };
  if (!sorted.length) return { kept: [], dropped: [] };
  const primary = sorted[0], kept = [primary];
  for (const q of sorted.slice(1)) {
    if (kept.length >= max) break;
    const atBoundary = primary.edgeDistanceM <= BOUNDARY_TOL_M && q.edgeDistanceM <= BOUNDARY_TOL_M;
    if (atBoundary && polygonGap(primary.geometry, q.geometry, ctx.lat, ctx.lon) <= ADJACENT_TOL_M) kept.push(q);
  }
  return { kept, dropped: sorted.filter((h) => !kept.includes(h)) };
}
export const searchArea = (lat, lon, neighborRadiusM) => circlePolygon(lat, lon, neighborRadiusM);

/** Classement des parcelles autour du point : principale (contient le point), zone (≤ rayon travaux), voisine (≤ rayon voisines). */
export function classify(lat, lon, result, workRadiusM, neighborRadiusM, subject = "Transformateur") {
  if (!(workRadiusM > 0 && workRadiusM <= neighborRadiusM)) throw new Error("rayon des travaux doit être > 0 et ≤ rayon de recherche des voisines");
  const out = { hits: [], boundaryAlert: false, messages: [], warnings: [...result.warnings] };
  for (const feat of result.features) {
    let inside, edge;
    try { [inside, edge] = locate(lat, lon, feat.geometry || {}); }
    catch { out.warnings.push(`parcelle ignorée (géométrie inexploitable) : ${feat.properties?.idu}`); continue; }
    let role, dist;
    if (inside) { role = "principal"; dist = 0; }
    else if (edge <= workRadiusM) { role = "zone"; dist = edge; }
    else if (edge <= neighborRadiusM) { role = "neighbor"; dist = edge; }
    else continue;
    out.hits.push({ fields: parcelFields(feat), role, distanceM: Math.round(dist * 100) / 100, edgeDistanceM: Math.round(edge * 100) / 100, geometry: feat.geometry });
  }
  const order = { principal: 0, zone: 1, neighbor: 2 };
  out.hits.sort((a, b) => order[a.role] - order[b.role] || a.distanceM - b.distanceM);
  const principals = out.hits.filter((h) => h.role === "principal"), zones = out.hits.filter((h) => h.role === "zone");
  if (principals.length > 1) out.warnings.push("le point tombe dans plusieurs parcelles (chevauchement dans les données) : vérifier");
  if (!principals.length) out.messages.push("Aucune parcelle ne contient ce point (voie, domaine non cadastré ou décalage de coordonnées possibles) : ne pas conclure, vérifier sur la carte.");
  out.boundaryAlert = zones.length > 0 || principals.some((h) => h.edgeDistanceM <= workRadiusM);
  if (out.boundaryAlert) out.messages.push(`${subject} à moins de ${workRadiusM} m d'une limite parcellaire : vérifier la parcelle principale ET la ou les parcelles voisines, et préparer les demandes correspondantes si les travaux les concernent.`);
  if (!out.hits.length) out.messages.push("Aucune parcelle dans le rayon de recherche.");
  return out;
}
