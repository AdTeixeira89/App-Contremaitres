// Géométrie locale en mètres (projection équirectangulaire autour d'un point). Suffisant pour quelques dizaines de mètres.
const M_PER_DEG_LAT = 111132.0;

export class LocalFrame {
  constructor(lat0, lon0) { this.lat0 = lat0; this.lon0 = lon0; this.kx = 111320.0 * Math.cos((lat0 * Math.PI) / 180); }
  toXY(lon, lat) { return [(lon - this.lon0) * this.kx, (lat - this.lat0) * M_PER_DEG_LAT]; }
  toLonLat(x, y) { return [this.lon0 + x / this.kx, this.lat0 + y / M_PER_DEG_LAT]; }
}

export function circlePolygon(lat, lon, radiusM, sides = 16) {
  const f = new LocalFrame(lat, lon);
  const ring = [];
  for (let k = 0; k < sides; k++) ring.push(f.toLonLat(radiusM * Math.cos((2 * Math.PI * k) / sides), radiusM * Math.sin((2 * Math.PI * k) / sides)));
  ring.push(ring[0]);
  return { type: "Polygon", coordinates: [ring] };
}

function polygons(geom) {
  if (geom?.type === "Polygon") return [geom.coordinates];
  if (geom?.type === "MultiPolygon") return geom.coordinates;
  throw new Error(`géométrie non surfacique : ${geom?.type}`);
}
function inRing(x, y, ring) {
  let inside = false;
  for (let i = 0, n = ring.length; i < n; i++) {
    const [x1, y1] = ring[i], [x2, y2] = ring[(i + 1) % n];
    if ((y1 > y) !== (y2 > y) && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1) inside = !inside;
  }
  return inside;
}
function segDist(px, py, a, b) {
  const [ax, ay] = a, [bx, by] = b, dx = bx - ax, dy = by - ay;
  if (dx === 0 && dy === 0) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** [le point est dans la parcelle, distance en m à sa limite]. Trous respectés. */
export function locate(lat, lon, geom) {
  const f = new LocalFrame(lat, lon);
  let inside = false, best = Infinity;
  for (const poly of polygons(geom)) {
    const rings = poly.map((ring) => ring.map((c) => f.toXY(c[0], c[1])));
    if (!rings.length || rings[0].length < 3) continue;
    if (inRing(0, 0, rings[0]) && !rings.slice(1).some((h) => inRing(0, 0, h))) inside = true;
    for (const ring of rings) for (let i = 0; i < ring.length; i++) best = Math.min(best, segDist(0, 0, ring[i], ring[(i + 1) % ring.length]));
  }
  if (best === Infinity) throw new Error("géométrie vide ou invalide");
  return [inside, best];
}

/** Distance minimale (m) entre les limites de deux parcelles (0 = elles se touchent) ; Infinity si une géométrie est inexploitable. Repère local centré sur (lat, lon). */
export function polygonGap(geomA, geomB, lat, lon) {
  try {
    const f = new LocalFrame(lat, lon), rings = (g) => polygons(g).flatMap((poly) => poly.map((ring) => ring.map((c) => f.toXY(c[0], c[1])))), A = rings(geomA), B = rings(geomB);
    let best = Infinity;
    const scan = (P, Q) => { for (const rp of P) for (const [x, y] of rp) for (const rq of Q) for (let i = 0; i < rq.length; i++) best = Math.min(best, segDist(x, y, rq[i], rq[(i + 1) % rq.length])); };
    scan(A, B); scan(B, A);
    return best;
  } catch { return Infinity; }
}
