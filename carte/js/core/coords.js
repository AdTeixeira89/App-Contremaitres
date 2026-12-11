// Validation des coordonnées GPS (WGS84, degrés décimaux). Jamais de géolocalisation au hasard.
import { isBlank, parseDecimal } from "./numbers.js";

export const OK = "ok", MISSING = "missing", INVALID = "invalid";
const METRO = { latLo: 41.0, latHi: 51.6, lonLo: -5.6, lonHi: 10.0 };

function splitCombined(text) {
  text = text.trim().replace(/^[(\[]+|[)\]]+$/g, "");
  let parts;
  if (text.includes(";")) parts = text.split(";");
  else if (/,\s+/.test(text)) parts = text.split(/,\s+/);
  else if (text.split(/\s+/).filter(Boolean).length === 2) parts = text.split(/\s+/).filter(Boolean);
  else return null;
  parts = parts.map((p) => p.trim());
  return parts.length === 2 ? parts : null;
}
const clean = (p) => (typeof p === "string" ? p.replace(/°/g, "").trim() : p);

export function parseCoordinates(latRaw = null, lonRaw = null, combinedRaw = null) {
  if (isBlank(latRaw) && isBlank(lonRaw) && !isBlank(combinedRaw)) {
    const parts = splitCombined(String(combinedRaw));
    if (!parts) return { status: INVALID, lat: null, lon: null, message: `coordonnées illisibles : « ${combinedRaw} » (format attendu : latitude; longitude)`, warnings: [] };
    [latRaw, lonRaw] = parts;
  }
  const bad = (message) => ({ status: INVALID, lat: null, lon: null, message, warnings: [] });
  if (isBlank(latRaw) && isBlank(lonRaw)) return { status: MISSING, lat: null, lon: null, message: "coordonnées GPS absentes", warnings: [] };
  if (isBlank(latRaw) || isBlank(lonRaw)) return bad("latitude ou longitude manquante");
  for (const [label, raw] of [["latitude", latRaw], ["longitude", lonRaw]]) {
    if (typeof raw === "string" && /['′"″]|[NSEWO]\s*$/i.test(raw.trim()) && /\d\s*°?\s*\d+\s*['′]/.test(raw))
      return bad(`${label} en degrés/minutes/secondes non prise en charge (« ${raw} ») : convertir en degrés décimaux WGS84`);
  }
  const la = parseDecimal(clean(latRaw)); if (la.error) return bad(`latitude : ${la.error}`);
  const lo = parseDecimal(clean(lonRaw)); if (lo.error) return bad(`longitude : ${lo.error}`);
  const lat = Number(la.value), lon = Number(lo.value);
  if (Math.abs(lat) > 180 || Math.abs(lon) > 180) return bad("valeurs hors degrés : coordonnées projetées (ex. Lambert 93) non prises en charge, fournir du WGS84");
  if (Math.abs(lat) > 90) return bad(`latitude hors limites (±90) : ${la.value} — latitude et longitude inversées ?`);
  if (lat === 0 && lon === 0) return bad("coordonnées 0, 0 : valeur par défaut probable, non retenue");
  const warnings = [];
  if (!(lat >= METRO.latLo && lat <= METRO.latHi && lon >= METRO.lonLo && lon <= METRO.lonHi))
    warnings.push("hors France métropolitaine : vérifier l'ordre latitude/longitude et le système de coordonnées");
  return { status: OK, lat, lon, message: null, warnings };
}
