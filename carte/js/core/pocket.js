// Poche : 5 postes (dont le point de départ) reliés entre eux UNIQUEMENT par le réseau HTA souterrain continu.
// Le réseau aérien n'est jamais emprunté, et un tronçon souterrain qui croise une ligne aérienne n'est jamais traversé : la poche s'arrête à cette limite.
// Fonctions pures en mètres dans le repère local de fetchArea (x, y) ; aucune donnée n'est inventée.
export const POCKET_SIZE = 5;
export const JOIN_M = 5;           // deux lignes souterraines se rejoignent si leurs extrémités sont à ≤ 5 m (données réelles : écarts de 3,5 m entre deux tronçons d'un même câble)
export const POSTE_ON_LINE_M = 10; // un poste est relié au réseau s'il est à ≤ 10 m d'une ligne souterraine
export const START_SNAP_M = 100;   // un point saisi se recale sur le poste Enedis le plus proche s'il est à ≤ 100 m (même règle que le recalage existant)

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function projectOnSeg(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy;
  const t = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L)) : 0;
  const q = [a[0] + t * dx, a[1] + t * dy];
  return { t, q, d: dist(p, q) };
}

/** Position t (0..1 le long de [p1,p2]) où [p1,p2] coupe [q1,q2] à l'intérieur des deux segments, à plus de `tol` de chacune des 4 extrémités ; sinon null (une jonction n'est pas un croisement). */
export function crossingAt(p1, p2, q1, q2, tol = JOIN_M) {
  const d1 = [p2[0] - p1[0], p2[1] - p1[1]], d2 = [q2[0] - q1[0], q2[1] - q1[1]], den = d1[0] * d2[1] - d1[1] * d2[0];
  if (Math.abs(den) < 1e-12) return null;
  const w = [q1[0] - p1[0], q1[1] - p1[1]], t = (w[0] * d2[1] - w[1] * d2[0]) / den, u = (w[0] * d1[1] - w[1] * d1[0]) / den;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  const x = [p1[0] + t * d1[0], p1[1] + t * d1[1]];
  return [p1, p2, q1, q2].every((e) => dist(x, e) > tol) ? t : null;
}
export const segmentsCross = (p1, p2, q1, q2, tol = JOIN_M) => crossingAt(p1, p2, q1, q2, tol) !== null;

class Heap {
  constructor() { this.a = []; }
  push(k, v) { const a = this.a; a.push([k, v]); let i = a.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (a[p][0] <= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; } }
  pop() { const a = this.a, top = a[0], last = a.pop(); if (a.length) { a[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < a.length && a[l][0] < a[m][0]) m = l; if (r < a.length && a[r][0] < a[m][0]) m = r; if (m === i) break; [a[m], a[i]] = [a[i], a[m]]; i = m; } } return top; }
  get size() { return this.a.length; }
}

/** Graphe du seul HTA souterrain. lines : [{kind, coords:[[x,y]…]}] ; postes : [{id,x,y}]. */
export function buildGraph(lines, postes, { joinM = JOIN_M, attachM = POSTE_ON_LINE_M } = {}) {
  const airSegs = [];
  for (const l of lines) if (l.kind === "hta_aerien") for (let i = 0; i < l.coords.length - 1; i++) airSegs.push([l.coords[i], l.coords[i + 1]]);
  const crossingsWithAir = (a, b) => {   // positions t où le segment [a,b] coupe une ligne aérienne
    const x0 = Math.min(a[0], b[0]) - joinM, x1 = Math.max(a[0], b[0]) + joinM, y0 = Math.min(a[1], b[1]) - joinM, y1 = Math.max(a[1], b[1]) + joinM, ts = [];
    for (const [c, d] of airSegs) {
      if (Math.max(c[0], d[0]) < x0 || Math.min(c[0], d[0]) > x1 || Math.max(c[1], d[1]) < y0 || Math.min(c[1], d[1]) > y1) continue;
      const t = crossingAt(a, b, c, d, joinM); if (t !== null) ts.push(t);
    }
    return ts.sort((m, n) => m - n);
  };
  const crossesAir = (a, b) => crossingsWithAir(a, b).length > 0;
  const nodes = [], grid = new Map(), key = (x, y) => `${Math.floor(x / joinM)},${Math.floor(y / joinM)}`;
  const nodeAt = (x, y) => {
    const cx = Math.floor(x / joinM), cy = Math.floor(y / joinM);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const id of grid.get(`${cx + i},${cy + j}`) || []) if (Math.hypot(nodes[id].x - x, nodes[id].y - y) <= joinM) return id;
    nodes.push({ x, y, posteId: null }); const id = nodes.length - 1, k = key(x, y); (grid.get(k) || grid.set(k, []).get(k)).push(id); return id;
  };
  const newNode = (x, y, posteId = null) => { nodes.push({ x, y, posteId }); return nodes.length - 1; };   // hors grille : points de découpe et postes
  let edges = [], blockedEdges = 0; const endpoints = [];
  lines.forEach((l, li) => {
    if (l.kind !== "hta_souterrain") return;
    const ids = l.coords.map(([x, y]) => nodeAt(x, y));
    for (let i = 0; i < ids.length - 1; i++) {
      if (ids[i] === ids[i + 1]) continue;
      const A = l.coords[i], B = l.coords[i + 1], ts = crossingsWithAir(A, B);
      if (!ts.length) { edges.push({ a: ids[i], b: ids[i + 1], line: li }); continue; }
      // le tronçon croise une ligne aérienne : on le coupe au croisement, les deux côtés ne sont JAMAIS reliés entre eux
      blockedEdges += ts.length; let prev = ids[i];
      for (const t of ts) { const x = newNode(A[0] + t * (B[0] - A[0]), A[1] + t * (B[1] - A[1])); edges.push({ a: prev, b: x, line: li }); prev = newNode(nodes[x].x, nodes[x].y); }
      edges.push({ a: prev, b: ids[i + 1], line: li });
    }
    endpoints.push({ node: ids[0], line: li }, { node: ids[ids.length - 1], line: li });
  });
  const ends = (e) => [[nodes[e.a].x, nodes[e.a].y], [nodes[e.b].x, nodes[e.b].y]];
  const nearestEdge = (p, tol, skipLine = null) => {
    let best = null;
    for (let i = 0; i < edges.length; i++) {
      const e = edges[i]; if (e.line === skipLine) continue;
      const [a, b] = ends(e);
      if (p[0] < Math.min(a[0], b[0]) - tol || p[0] > Math.max(a[0], b[0]) + tol || p[1] < Math.min(a[1], b[1]) - tol || p[1] > Math.max(a[1], b[1]) + tol) continue;
      const pr = projectOnSeg(p, a, b);
      if (pr.d <= tol && (!best || pr.d < best.d)) best = { i, ...pr };
    }
    return best;
  };
  // points à rattacher sur un tronçon : jonctions en T (extrémité d'une ligne qui finit sur le côté d'une autre) puis postes
  const inserts = new Map(), extra = [];
  const addInsert = (hit, p, link) => { const s = newNode(hit.q[0], hit.q[1]); (inserts.get(hit.i) || inserts.set(hit.i, []).get(hit.i)).push({ t: hit.t, node: s }); link(s); };
  for (const { node, line } of endpoints) {
    const p = [nodes[node].x, nodes[node].y], hit = nearestEdge(p, joinM, line);
    if (hit && hit.t > 0 && hit.t < 1) addInsert(hit, p, (s) => extra.push({ a: node, b: s, line: -1 }));
  }
  const posteNode = new Map();
  for (const q of postes) {
    const p = [q.x, q.y], hit = nearestEdge(p, attachM);
    if (!hit || crossesAir(p, hit.q)) continue;
    const pn = newNode(q.x, q.y, q.id); posteNode.set(q.id, pn);
    if (hit.t > 0 && hit.t < 1) addInsert(hit, p, (s) => extra.push({ a: pn, b: s, line: -1 }));
    else extra.push({ a: pn, b: hit.t <= 0 ? edges[hit.i].a : edges[hit.i].b, line: -1 });
  }
  const out = [];
  edges.forEach((e, i) => {
    const list = (inserts.get(i) || []).sort((x, y) => x.t - y.t);
    let prev = e.a; for (const s of list) { out.push({ a: prev, b: s.node }); prev = s.node; }
    out.push({ a: prev, b: e.b });
  });
  for (const e of extra) out.push({ a: e.a, b: e.b });
  const adj = nodes.map(() => []);
  for (const e of out) { const w = Math.hypot(nodes[e.a].x - nodes[e.b].x, nodes[e.a].y - nodes[e.b].y); adj[e.a].push([e.b, w]); adj[e.b].push([e.a, w]); }
  return { nodes, adj, posteNode, blockedEdges };
}

/** Cherche la poche du poste `startId` : les `size` postes (lui compris) les plus proches PAR LE RÉSEAU souterrain continu. */
export function findPocket({ lines, postes, startId, size = POCKET_SIZE, joinM = JOIN_M, attachM = POSTE_ON_LINE_M }) {
  const g = buildGraph(lines, postes, { joinM, attachM }), byId = new Map(postes.map((q) => [q.id, q]));
  const base = { size, blockedEdges: g.blockedEdges };
  const s = g.posteNode.get(startId);
  if (s === undefined) return { ...base, ok: false, found: 0, members: [], reason: "hors_reseau", message: `Poste pas dans une poche : ce poste n'est relié à aucune ligne HTA souterraine (à moins de ${POSTE_ON_LINE_M} m).` };
  const d = new Array(g.nodes.length).fill(Infinity), prev = new Array(g.nodes.length).fill(-1), done = new Array(g.nodes.length).fill(false), heap = new Heap(), seen = [];
  d[s] = 0; heap.push(0, s);
  while (heap.size) {
    const [du, u] = heap.pop(); if (done[u]) continue; done[u] = true;
    if (g.nodes[u].posteId !== null) seen.push({ id: g.nodes[u].posteId, distM: du, node: u });
    for (const [v, w] of g.adj[u]) if (du + w < d[v]) { d[v] = du + w; prev[v] = u; heap.push(d[v], v); }
  }
  // tracé réel du câble entre le point de départ et chaque poste : [[x,y]…] (sert à dessiner la poche le long du réseau)
  const pathTo = (node) => { const pts = []; for (let n = node; n !== -1; n = prev[n]) pts.push([g.nodes[n].x, g.nodes[n].y]); return pts.reverse(); };
  const found = seen.length, all = seen.map((m) => ({ id: m.id, x: byId.get(m.id).x, y: byId.get(m.id).y, distM: Math.round(m.distM), path: pathTo(m.node) }));
  // pas de poche : on renvoie quand même les postes reliés trouvés (point de départ compris) pour les montrer
  if (found < size) return { ...base, ok: false, found, members: all, reason: "insuffisant", message: `Poste pas dans une poche : seulement ${found} poste${found > 1 ? "s" : ""} en souterrain continu depuis ce point, il en faut ${size}.` };
  return { ...base, ok: true, found, members: all.slice(0, size), reason: null, message: null };
}

/** Poste le plus proche de (x, y) à ≤ maxM, ou null. */
export function nearestPoste(postes, x, y, maxM = START_SNAP_M) {
  let best = null;
  for (const q of postes) { const d = Math.hypot(q.x - x, q.y - y); if (d <= maxM && (!best || d < best.d)) best = { poste: q, d }; }
  return best;
}

/** Contour arrondi (enveloppe convexe de cercles de rayon padM) autour des points : [[x,y]…] dans l'ordre. */
export function outline(points, padM = 25, steps = 16) {
  const cloud = []; for (const [x, y] of points) for (let k = 0; k < steps; k++) { const a = (2 * Math.PI * k) / steps; cloud.push([x + padM * Math.cos(a), y + padM * Math.sin(a)]); }
  cloud.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), lower = [], upper = [];
  for (const p of cloud) { while (lower.length >= 2 && cross(lower.at(-2), lower.at(-1), p) <= 0) lower.pop(); lower.push(p); }
  for (const p of [...cloud].reverse()) { while (upper.length >= 2 && cross(upper.at(-2), upper.at(-1), p) <= 0) upper.pop(); upper.push(p); }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}
