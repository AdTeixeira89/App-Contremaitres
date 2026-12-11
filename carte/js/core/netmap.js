// Analyse du réseau BT : moteur de règles sur lignes et points (portage du moteur Python app/netmap/vector.py ; mêmes règles, mêmes résultats sur les mêmes données).
// Les coordonnées sont en mètres autour du poste (repère local). Les décisions techniques restent humaines : tout est une PROPOSITION avec ses raisons et ses points à vérifier.
export const LINE_KINDS = ["bt_aerien", "hta_aerien", "bt_souterrain", "hta_souterrain"];
export const CANDIDAT = "candidat", A_VERIFIER = "a_verifier", NON_RETENU = "non_retenu";
export const familyOf = (kind) => kind.split("_")[0];   // bt | hta

export const defaultTolerances = () => ({ snap: 1.0, on_line: 3.0, min_leg: 4.0, ref: 15.0, edge: 3.0, hairpin_deg: 45.0 });   // épingle : 45° = hypothèse à calibrer sur vos exemples

export function makeLine(id, kind, coords) {
  if (!LINE_KINDS.includes(kind)) throw new Error(`type de ligne inconnu : ${kind}`);
  if (coords.length < 2) throw new Error(`ligne ${id} : au moins 2 points requis`);
  return { id, kind, coords, family: familyOf(kind) };
}

export function distPtSeg(p, a, b) {
  const [ax, ay] = a, [bx, by] = b, [px, py] = p, dx = bx - ax, dy = by - ay;
  if (dx === 0 && dy === 0) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}
export const distPtLine = (p, line) => { let m = Infinity; for (let i = 0; i + 1 < line.coords.length; i++) m = Math.min(m, distPtSeg(p, line.coords[i], line.coords[i + 1])); return m; };

/** Intersection stricte (à l'intérieur des deux segments), null sinon ou si parallèles. */
export function segIntersection(a, b, c, d) {
  const r = [b[0] - a[0], b[1] - a[1]], s = [d[0] - c[0], d[1] - c[1]], den = r[0] * s[1] - r[1] * s[0];
  if (Math.abs(den) < 1e-12) return null;
  const t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / den, u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den;
  return t > 0 && t < 1 && u > 0 && u < 1 ? [a[0] + t * r[0], a[1] + t * r[1]] : null;
}

/** Angle en degrés entre deux vecteurs (0 = même sens, 180 = sens opposés). */
export function angleBetween(v1, v2) {
  const n1 = Math.hypot(...v1), n2 = Math.hypot(...v2);
  if (n1 === 0 || n2 === 0) return 180;
  const c = Math.max(-1, Math.min(1, (v1[0] * v2[0] + v1[1] * v2[1]) / (n1 * n2)));
  return (Math.acos(c) * 180) / Math.PI;
}

class UF {
  constructor() { this.p = new Map(); }
  find(a) { if (!this.p.has(a)) this.p.set(a, a); while (this.p.get(a) !== a) { this.p.set(a, this.p.get(this.p.get(a))); a = this.p.get(a); } return a; }
  union(a, b) { this.p.set(this.find(a), this.find(b)); }
}

class Network {
  constructor(lines, poles = [], tol = defaultTolerances()) {
    this.lines = new Map(lines.map((l) => [l.id, l]));
    if (this.lines.size !== lines.length) throw new Error("identifiants de ligne en double");
    this.poles = poles; this.tol = tol; this.buildNodes(); this.links();
  }

  // nœuds : sommets confondus à `snap` près
  buildNodes() {
    const snap = this.tol.snap, centers = [], grid = new Map(); this.nodeOf = new Map();
    for (const ln of this.lines.values()) ln.coords.forEach(([x, y], i) => {
      const cx = Math.floor(x / snap), cy = Math.floor(y / snap); let found = null;
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const n of grid.get(`${cx + dx},${cy + dy}`) || []) if (Math.hypot(centers[n][0] - x, centers[n][1] - y) <= snap) found = n;
      if (found === null) { found = centers.length; centers.push([x, y]); const k = `${cx},${cy}`; (grid.get(k) || grid.set(k, []).get(k)).push(found); }
      this.nodeOf.set(`${ln.id}|${i}`, found);
    });
    this.centers = centers; this.nodeEdges = new Map();
    const add = (node, e) => (this.nodeEdges.get(node) || this.nodeEdges.set(node, []).get(node)).push(e);
    for (const ln of this.lines.values()) for (let i = 0, n = ln.coords.length; i < n; i++) {
      const node = this.nodeOf.get(`${ln.id}|${i}`);
      // un segment plus court que la tolérance n'est pas une branche : sinon un petit bout final masquerait la vraie fin de réseau
      if (i > 0 && this.nodeOf.get(`${ln.id}|${i - 1}`) !== node) add(node, [ln.id, i, -1]);
      if (i < n - 1 && this.nodeOf.get(`${ln.id}|${i + 1}`) !== node) add(node, [ln.id, i, 1]);
    }
  }

  links() {
    this.certain = new UF(); this.possible = new UF();
    for (const lid of this.lines.keys()) { this.certain.find(lid); this.possible.find(lid); }
    const byNode = new Map();
    for (const [k, node] of this.nodeOf) { const lid = k.slice(0, k.lastIndexOf("|")); (byNode.get(node) || byNode.set(node, new Set()).get(node)).add(lid); }
    for (const lids of byNode.values()) {   // sommet commun : liaison certaine (même famille BT/HTA)
      const ls = [...lids].sort();
      for (const a of ls) for (const b of ls) if (a < b && this.lines.get(a).family === this.lines.get(b).family) { this.certain.union(a, b); this.possible.union(a, b); }
    }
    this.crossings = []; this.tJunctions = [];
    const ids = [...this.lines.keys()].sort();
    ids.forEach((a, ai) => {
      const la = this.lines.get(a);
      for (const b of ids.slice(ai + 1)) {
        const lb = this.lines.get(b);
        for (let i = 0; i + 1 < la.coords.length; i++) for (let j = 0; j + 1 < lb.coords.length; j++) {
          const pt = segIntersection(la.coords[i], la.coords[i + 1], lb.coords[j], lb.coords[j + 1]);
          if (pt && !this.centers.some((c) => Math.hypot(pt[0] - c[0], pt[1] - c[1]) <= this.tol.snap)) this.crossings.push(pt);
        }
      }
      for (const endIdx of [0, la.coords.length - 1]) {   // extrémité posée sur le flanc d'une autre ligne
        const p = la.coords[endIdx], node = this.nodeOf.get(`${a}|${endIdx}`);
        for (const b of ids) {
          const lb = this.lines.get(b);
          if (b === a || lb.family !== la.family || lb.coords.some((_, j) => this.nodeOf.get(`${b}|${j}`) === node)) continue;
          let on = false; for (let k = 0; k + 1 < lb.coords.length; k++) if (distPtSeg(p, lb.coords[k], lb.coords[k + 1]) <= this.tol.snap) { on = true; break; }
          if (on) { this.tJunctions.push(p); this.possible.union(a, b); }
        }
      }
    });
  }

  /** Lignes BT passant à moins de `tol.ref` de la référence ; null si aucune référence. */
  departsFrom(ref) {
    if (!ref) return null;
    return [...this.lines.values()].filter((l) => l.family === "bt" && distPtLine(ref, l) <= this.tol.ref).map((l) => l.id).sort().map((id) => [id]);
  }
  reach(starts) {
    const c = new Set(starts.map((s) => this.certain.find(s))), p = new Set(starts.map((s) => this.possible.find(s)));
    const all = [...this.lines.keys()];
    return [new Set(all.filter((l) => c.has(this.certain.find(l)))), new Set(all.filter((l) => p.has(this.possible.find(l))))];
  }
}

/** Vecteur du sommet idx vers le point situé à au moins minLeg le long de la ligne dans le sens donné ; [vecteur, branche trop courte]. */
function legVector(line, idx, sense, minLeg) {
  const [ox, oy] = line.coords[idx]; let walked = 0, px = ox, py = oy, i = idx;
  while (i + sense >= 0 && i + sense < line.coords.length) {
    i += sense; const [nx, ny] = line.coords[i]; walked += Math.hypot(nx - px, ny - py); px = nx; py = ny;
    if (walked >= minLeg) return [[px - ox, py - oy], false];
  }
  return [[px - ox, py - oy], true];
}

const cand = (o) => ({ reasons: [], line_ids: [], depart: null, reach: "inconnu", checks: [], ...o });
const segLen = (l) => { let s = 0; for (let i = 0; i + 1 < l.coords.length; i++) s += Math.hypot(l.coords[i + 1][0] - l.coords[i][0], l.coords[i + 1][1] - l.coords[i][1]); return s; };

/** poles : [{id, x, y, kind}] ; reference : [x, y] ou null ; bbox : [xmin, ymin, xmax, ymax] de la zone lue (une extrémité à son bord est une coupure d'affichage). */
export function analyze(lines, poles = [], reference = null, tol = defaultTolerances(), bbox = null) {
  const net = new Network(lines, poles, tol), t = net.tol;
  const out = { candidates: [], crossings: net.crossings, tJunctions: net.tJunctions, departs: 0, notes: [], referenceAttached: null, networkType: null, aerialM: 0, undergroundM: 0 };
  const departs = net.departsFrom(reference), reachCert = [], reachPoss = [];
  if (departs !== null) {
    out.referenceAttached = departs.length > 0; out.departs = departs.length;
    if (!departs.length) out.notes.push("Point de référence non rattaché à une ligne BT (trop éloigné) : le bon départ ne peut pas être vérifié.");
    for (const st of departs) { const [c, p] = net.reach(st); reachCert.push(c); reachPoss.push(p); }
  }
  const reachOf = (lineIds) => {   // ['certain'|'incertain'|'injoignable'|'inconnu', numéro de départ, points à vérifier]
    if (departs === null || !departs.length) return ["inconnu", null, ["rattachement au départ non vérifié (pas de point de référence rattaché)"]];
    for (let d = 0; d < reachCert.length; d++) if (lineIds.some((l) => reachCert[d].has(l))) {
      const others = reachCert.map((cc, i) => (lineIds.some((l) => cc.has(l)) && i !== d ? i + 1 : null)).filter(Boolean);
      return ["certain", d + 1, others.map((o) => `atteint aussi par le départ ${o}`)];
    }
    for (let d = 0; d < reachPoss.length; d++) if (lineIds.some((l) => reachPoss[d].has(l))) return ["incertain", d + 1, ["liaison au départ seulement par une extrémité posée sur le flanc d'une ligne : analyse de continuité à faire"]];
    return ["injoignable", null, []];
  };
  if (departs && departs.length) {
    const all = new Set(reachCert.flatMap((s) => [...s]));
    for (const id of all) { const l = net.lines.get(id); if (l.kind === "bt_aerien") out.aerialM += segLen(l); else if (l.kind === "bt_souterrain") out.undergroundM += segLen(l); }
    // un tronçon de moins de 5 m n'est pas un changement de nature du réseau
    out.networkType = out.aerialM + out.undergroundM === 0 ? "aucun" : out.undergroundM < 5 ? "aerien" : out.aerialM < 5 ? "souterrain" : "mixte";
  } else if (departs !== null) out.networkType = "aucun";

  const nearCross = (pt) => net.crossings.some((c) => Math.hypot(pt[0] - c[0], pt[1] - c[1]) <= 2 * t.on_line);

  // ---------- réseau aérien : poteaux (points jaunes)
  for (const pole of net.poles) {
    if (pole.kind !== "poteau") continue;
    const p = [pole.x, pole.y], dmin = (kind) => Math.min(Infinity, ...[...net.lines.values()].filter((l) => l.kind === kind).map((l) => distPtLine(p, l)));
    const d = { bt_aerien: dmin("bt_aerien"), hta_aerien: dmin("hta_aerien"), bt_souterrain: dmin("bt_souterrain") };
    const onBt = d.bt_aerien <= t.on_line, onHta = d.hta_aerien <= t.on_line;
    const nearestBt = [...net.lines.values()].filter((l) => l.kind === "bt_aerien").sort((a, b) => distPtLine(p, a) - distPtLine(p, b));
    const c = cand({ id: pole.id, kind: "poteau_bt", x: pole.x, y: pole.y, network: "bt_aerien", status: NON_RETENU, confidence: "faible" });
    if (onBt && !onHta) {
      const line = nearestBt[0]; c.line_ids = [line.id];
      [c.reach, c.depart, c.checks] = reachOf(nearestBt.filter((l) => distPtLine(p, l) <= t.on_line).map((l) => l.id));
      c.reasons.push("point jaune sur une ligne BT aérienne (bleu clair)");
      if ([line.coords[0], line.coords[line.coords.length - 1]].some((e) => Math.hypot(p[0] - e[0], p[1] - e[1]) <= t.on_line)) c.reasons.push("extrémité de ligne BT aérienne (fin de réseau)");
      if (c.reach === "certain") { c.status = CANDIDAT; c.confidence = "elevee"; }
      else if (c.reach === "inconnu") { c.status = CANDIDAT; c.confidence = "moyenne"; }
      else if (c.reach === "incertain") { c.status = A_VERIFIER; c.confidence = "faible"; }
      else { c.status = NON_RETENU; c.reasons.push("ligne non reliée au point de référence : autre départ ou autre réseau"); }
    } else if (onHta && !onBt) { c.network = "hta_aerien"; c.reasons.push("point jaune sur une ligne HTA aérienne (rouge) : ignoré"); }
    else if (onBt && onHta) { c.status = A_VERIFIER; c.line_ids = [nearestBt[0].id]; c.reasons.push("point jaune à la fois sur une ligne BT et une ligne HTA : appartenance au réseau BT incertaine"); c.checks.push("vérifier si ce support porte bien le réseau BT"); }
    else if (Math.min(d.bt_aerien, d.hta_aerien) <= 3 * t.on_line) { c.status = A_VERIFIER; c.reasons.push("point jaune proche d'une ligne mais pas dessus : la proximité ne suffit pas"); c.checks.push("vérifier à quelle ligne appartient ce poteau"); }
    else if (d.bt_souterrain <= t.on_line) { c.network = "bt_souterrain"; c.status = A_VERIFIER; c.reasons.push("point jaune sur une ligne BT souterraine : remontée aéro-souterraine possible"); c.checks.push("vérifier la nature de l'équipement"); }
    else c.reasons.push("aucune ligne BT aérienne à proximité");
    if (c.status !== NON_RETENU && nearCross(p)) { c.checks.push("croisement de lignes à proximité : ne pas supposer de liaison électrique"); if (c.status === CANDIDAT) c.confidence = "moyenne"; }
    out.candidates.push(c);
  }

  // ---------- réseau souterrain : fins de réseau et épingles
  const ugNodes = [...new Set([...net.nodeOf].filter(([k]) => net.lines.get(k.slice(0, k.lastIndexOf("|"))).kind === "bt_souterrain").map(([, n]) => n))].sort((a, b) => a - b);
  for (const node of ugNodes) {
    const edges = net.nodeEdges.get(node) || [], [x, y] = net.centers[node], lids = [...new Set(edges.map((e) => e[0]))].sort();
    if (lids.some((l) => net.lines.get(l).kind !== "bt_souterrain")) continue;   // raccordement avec un autre type de ligne : jonction, pas une extrémité
    const [reach, depart, checks] = reachOf(lids), degree = edges.length;
    if (degree === 1) {
      const c = cand({ id: `fin-${node}`, kind: "fin_de_reseau", x, y, network: "bt_souterrain", status: CANDIDAT, confidence: "moyenne", line_ids: lids, reach, depart, checks: [...checks] });
      c.reasons.push("extrémité du réseau BT souterrain : emplacement de repli possible (toujours à confirmer sur place)");
      if (bbox && Math.min(Math.abs(x - bbox[0]), Math.abs(x - bbox[2]), Math.abs(y - bbox[1]), Math.abs(y - bbox[3])) <= t.edge) { c.status = NON_RETENU; c.confidence = "faible"; c.reasons = ["extrémité au bord de la zone affichée : le réseau continue probablement hors de la capture"]; }
      else if (reference && Math.hypot(x - reference[0], y - reference[1]) <= t.ref) { c.status = NON_RETENU; c.confidence = "faible"; c.reasons = ["départ du poste (point de référence), pas une fin de réseau"]; }
      else if (reach === "injoignable") { c.status = NON_RETENU; c.reasons.push("ligne non reliée au point de référence : autre départ ou autre réseau"); }
      else if (reach === "incertain") { c.status = A_VERIFIER; c.confidence = "faible"; }
      else if (reach === "certain") c.confidence = lids.length === 1 ? "elevee" : "moyenne";
      if (nearCross([x, y])) c.checks.push("croisement de lignes à proximité : ne pas supposer de liaison électrique");
      out.candidates.push(c);
    } else if (degree === 2) {
      const [[v1, short1], [v2, short2]] = edges.map(([lid, idx, sense]) => legVector(net.lines.get(lid), idx, sense, t.min_leg));
      const theta = angleBetween(v1, v2);
      if (theta <= t.hairpin_deg) {
        const tight = theta <= 25, gap = Math.hypot(v1[0] - v2[0], v1[1] - v2[1]), meanLeg = (Math.hypot(...v1) + Math.hypot(...v2)) / 2 || 1;
        const conf = tight && gap <= 0.8 * meanLeg && !(short1 || short2) ? "moyenne" : "faible";
        const c = cand({ id: `epingle-${node}`, kind: "epingle", x, y, network: "bt_souterrain", status: A_VERIFIER, confidence: conf, line_ids: lids, reach, depart,
          checks: [...checks, "indice géométrique seulement : confirmer la présence d'un boîtier (fausse coupure) sur place ou par une source fiable"] });
        c.reasons.push(`réseau BT souterrain qui repart en épingle (angle ${Math.round(theta)}°) : le câble arrive et repart, indice d'un boîtier`);
        if (short1 || short2) c.checks.push("branche courte : angle moins fiable");
        if (reach === "injoignable") { c.status = NON_RETENU; c.reasons.push("ligne non reliée au point de référence : autre départ ou autre réseau"); }
        if (nearCross([x, y])) c.checks.push("croisement de lignes à proximité : un tracé qui se recoupe n'est pas un boîtier");
        out.candidates.push(c);
      }
    }
    // degré >= 3 : branchement ; simple virage (> hairpin_deg) : jamais déclaré boîtier
  }
  if (net.crossings.length) out.notes.push(`${net.crossings.length} croisement(s) graphique(s) : lignes considérées comme NON reliées.`);
  if (net.tJunctions.length) out.notes.push(`${net.tJunctions.length} jonction(s) en T : continuité électrique incertaine, vérification humaine.`);
  return out;
}

/**
 * Vérifie, pour chaque point (poteau choisi, en mètres locaux), qu'il est relié au réseau BT du poste de référence.
 * Retourne par point { status: "relie" | "incertain" | "non_relie" | "non_verifiable", reason }.
 * « non_relie » = aucune continuité dans les données lues : le raccordement peut passer hors de la zone lue, d'où le contrôle humain sur le réseau complet.
 */
export function checkConnectivity(lines, reference, points, tol = defaultTolerances(), pointTol = 8) {
  if (!reference) return points.map(() => ({ status: "non_verifiable", reason: "position du poste inconnue" }));
  const net = new Network(lines, [], tol), departs = net.departsFrom(reference);
  if (!departs.length) return points.map(() => ({ status: "non_verifiable", reason: "le poste n'est rattaché à aucune ligne BT dans les données" }));
  const [c, p] = net.reach(departs.flat());
  return points.map((pt) => {
    const near = [...net.lines.values()].filter((l) => l.family === "bt" && distPtLine(pt, l) <= pointTol).map((l) => l.id);
    if (!near.length) return { status: "non_verifiable", reason: `aucune ligne BT à moins de ${pointTol} m de ce point` };
    if (near.some((id) => c.has(id))) return { status: "relie", reason: "relié au poste par le réseau BT" };
    if (near.some((id) => p.has(id))) return { status: "incertain", reason: "liaison au poste incertaine (jonction en T ou croisement)" };
    return { status: "non_relie", reason: "aucune liaison avec le réseau BT du poste dans la zone lue : probablement un autre poste" };
  });
}
