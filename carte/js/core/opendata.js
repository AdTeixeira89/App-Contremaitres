// Client des jeux ouverts Enedis (opendata.enedis.fr, data-fair). Accès public SANS clé d'API. Port de app/netmap/opendata.py.
// Sources et licences à citer : Enedis, Licence Ouverte 2.0 (lignes, postes) ; ODbL 1.0 (poteaux).
import { LocalFrame } from "./geo.js";
import { makeLine } from "./netmap.js";

export const BASE = "https://opendata.enedis.fr/data-fair/api/v1/datasets";
export const LINE_DATASETS = { bt_aerien: "reseau-bt", hta_aerien: "reseau-hta", bt_souterrain: "reseau-souterrain-bt", hta_souterrain: "reseau-souterrain-hta" };
export const POSTES = "poste-electrique";
export const POTEAUX = "position-geographique-des-poteaux-hta-et-bt";
export const ATTRIBUTION = "Source : Enedis (opendata.enedis.fr) — lignes et postes : Licence Ouverte 2.0 ; poteaux : ODbL 1.0";
export const PAGE = 1000;
export const MAX_RADIUS_M = 1000;
export const MAX_RADIUS_EXTENDED_M = 2000;   // plafond relevé, réservé aux appelants qui le demandent (carte réseau : échelles 1500 et 2000 m)

export class OpenDataUnavailable extends Error {}

const geom = (raw) => (typeof raw === "string" ? JSON.parse(raw) : raw);

/** fetchFn(url) -> {status, json()} (fetch standard). Retourne {center, radiusM, frame, lines, poles, postes, counts, warnings, fetchedAt, attribution}. */
export async function fetchArea(lat, lon, radiusM = 250, fetchFn = globalThis.fetch.bind(globalThis), maxRadiusM = MAX_RADIUS_M) {
  if (!(lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180)) throw new RangeError("coordonnées hors limites");
  if (!(radiusM > 0 && radiusM <= maxRadiusM)) throw new RangeError(`rayon attendu : 0 < r ≤ ${maxRadiusM} m`);
  const frame = new LocalFrame(lat, lon);
  const out = { center: [lat, lon], radiusM, frame, lines: [], poles: [], postes: [], counts: {}, warnings: [], fetchedAt: new Date().toISOString(), attribution: ATTRIBUTION };
  const get = async (ds) => {
    let r;
    try { r = await fetchFn(`${BASE}/${ds}/lines?geo_distance=${lon}:${lat}:${radiusM}&size=${PAGE}&sort=_id`); }
    catch (e) { throw new OpenDataUnavailable(`Jeu de données Enedis « ${ds} » injoignable`); }
    if (r.status !== 200) throw new OpenDataUnavailable(`Jeu de données Enedis « ${ds} » : réponse HTTP ${r.status}`);
    let rows, total;
    try { const d = await r.json(); rows = d.results; total = Number(d.total); if (!Array.isArray(rows) || !Number.isFinite(total)) throw 0; }
    catch { throw new OpenDataUnavailable(`Jeu de données Enedis « ${ds} » : réponse inattendue`); }
    out.counts[ds] = total;
    if (total > rows.length) out.warnings.push(`${ds} : ${total} éléments dans la zone, ${rows.length} lus (résultat tronqué) : réduire le rayon.`);
    return rows;
  };
  const sets = [...Object.entries(LINE_DATASETS).map(([k, ds]) => [k, ds]), ["poteaux", POTEAUX], ["postes", POSTES]];
  const rowsets = await Promise.all(sets.map(([, ds]) => get(ds)));
  sets.forEach(([kind], i) => {
    for (const row of rowsets[i]) {
      const g = geom(row.geometry);
      if (kind in LINE_DATASETS) {
        const parts = g.type === "LineString" ? [g.coordinates] : g.type === "MultiLineString" ? g.coordinates : [];
        parts.forEach((part, j) => {
          if (part.length < 2) return;
          out.lines.push(makeLine(`${kind}:${row._id}` + (j ? `#${j}` : ""), kind, part.map((c) => frame.toXY(c[0], c[1]))));
        });
      } else if (g.type === "Point") {
        const [x, y] = frame.toXY(g.coordinates[0], g.coordinates[1]);
        if (kind === "poteaux") out.poles.push({ id: `poteau:${row._id}`, x, y, kind: "poteau", prec: row.prec ?? null });
        else out.postes.push({ id: `poste:${row._id}`, x, y, kind: "poste" });
      }
    }
  });
  return out;
}
