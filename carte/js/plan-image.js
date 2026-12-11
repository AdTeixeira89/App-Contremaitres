// Plan de situation d'une parcelle : photo aérienne IGN + parcellaire cadastral, contour de la parcelle visée, emplacement des travaux, échelle, nord.
// Fonds : IGN Géoplateforme (données publiques, Licence Ouverte Etalab). Aucun fond n'est inventé : si l'IGN est injoignable, l'appelant est averti et aucun plan n'est produit.
import { frame, ringsOf, projector, scaleBar, wmsUrl, LAYERS, zoneCentroid } from "./core/plan-map.js";
import { zoneRadius } from "./core/cadastre.js";
import { placeLabels } from "./core/spots.js";

async function loadBitmap(url, fetchFn) {
  const res = await fetchFn(url);
  if (!res.ok) throw new Error(`Fond IGN indisponible (HTTP ${res.status}).`);
  const type = res.headers.get("content-type") || "";
  if (!type.startsWith("image/")) throw new Error("Réponse inattendue du service IGN (pas une image).");
  return await createImageBitmap(await res.blob());
}

const label = (ctx, text, x, y, { bg = "rgba(255,255,255,.92)", fg = "#1b2a3a", size = 15, bold = true } = {}) => {
  ctx.font = `${bold ? "600 " : ""}${size}px sans-serif`; const w = ctx.measureText(text).width + 12, h = size + 10;
  ctx.fillStyle = bg; ctx.fillRect(x, y, w, h); ctx.fillStyle = fg; ctx.textBaseline = "middle"; ctx.fillText(text, x + 6, y + h / 2 + 1); return w;
};

/**
 * parcel : { section, numero, commune, idu, geometryJson, workZone }, iv : { lat, lon, reference, transformerRef }.
 * workPoint : { lat, lon } ou null (emplacement des travaux ; rien n'est dessiné si inconnu).
 * mode : "overview" (toute la parcelle) ou "detail" (zoom d'une cinquantaine de mètres autour de l'emplacement des travaux ; nécessite workPoint).
 * Retourne { png, jpeg: Uint8Array, warnings: string[], width, height }.
 */
export async function renderPlan({ parcel, iv, workPoint, mode = "overview", fetchFn = fetch, document: doc = document }) {
  const rings = ringsOf(parcel.geometryJson), warnings = [], detail = mode === "detail";
  if (detail && !workPoint) throw new Error("Emplacement des travaux inconnu : pas de plan de détail.");
  if (!rings.length && !workPoint) throw new Error("Ni contour de parcelle ni emplacement des travaux connus : impossible de produire un plan.");
  if (!rings.length) warnings.push("Contour de la parcelle non disponible : seul l'emplacement indiqué est représenté.");
  const R = zoneRadius(parcel.workZone?.radiusM);   // zone d'intervention : 20 m au plus autour de l'ouvrage
  // cadrage resserré sur la zone (jamais sur toute la parcelle, parfois de plusieurs hectares) ; sans point connu, repli sur la parcelle
  const f = workPoint ? frame({ points: [workPoint], minSpanM: detail ? Math.max(50, R * 2.6) : Math.max(100, R * 5) }) : frame({ rings, minSpanM: 90 });
  const [ortho, cad] = await Promise.all([loadBitmap(wmsUrl(LAYERS.ortho, f, "image/jpeg"), fetchFn), loadBitmap(wmsUrl(LAYERS.cadastre, f, "image/png", true), fetchFn).catch(() => { warnings.push("Fond cadastral indisponible : plan sans limites voisines."); return null; })]);
  const canvas = doc.createElement("canvas"); canvas.width = f.width; canvas.height = f.height; const ctx = canvas.getContext("2d");
  ctx.drawImage(ortho, 0, 0, f.width, f.height); if (cad) { ctx.globalAlpha = 0.85; ctx.drawImage(cad, 0, 0, f.width, f.height); ctx.globalAlpha = 1; }
  const px = projector(f), [wx, wy] = workPoint ? px(workPoint.lon, workPoint.lat) : [0, 0], rpx = R / f.mPerPx;
  const tracePath = () => { ctx.beginPath(); for (const ring of rings) ring.forEach(([lo, la], i) => { const [x, y] = px(lo, la); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.closePath(); };
  // parcelle visée : mise en évidence limitée à la zone d'intervention
  if (rings.length) {
    ctx.save();
    if (workPoint) { ctx.beginPath(); ctx.arc(wx, wy, rpx, 0, 2 * Math.PI); ctx.clip(); }
    tracePath(); ctx.fillStyle = "rgba(255,196,0,.22)"; ctx.fill("evenodd"); ctx.lineWidth = 4; ctx.strokeStyle = "#ffc400"; ctx.lineJoin = "round"; ctx.stroke(); ctx.restore();
    const ref = [parcel.section && `Section ${String(parcel.section).replace(/^0+(?=\w)/, "")}`, parcel.numero && `n° ${parcel.numero}`].filter(Boolean).join(" ") || parcel.idu || "Parcelle";
    const c = workPoint ? zoneCentroid(rings, workPoint, R) : null;
    if (c || !workPoint) {
      const [cx, cy] = c ? px(c.lon, c.lat) : px(...rings[0].reduce((s, p, _, a) => [s[0] + p[0] / a.length, s[1] + p[1] / a.length], [0, 0]));
      ctx.font = "600 17px sans-serif"; const w = ctx.measureText(ref).width + 14;
      label(ctx, ref, Math.max(8, Math.min(f.width - w - 8, cx - w / 2)), Math.max(8, Math.min(f.height - 40, cy + (c ? 16 : -14))), { bg: "#ffc400", fg: "#1b2a3a", size: 17 });
    }
  }
  // zone d'intervention et emplacement des travaux
  if (workPoint) {
    ctx.beginPath(); ctx.arc(wx, wy, rpx, 0, 2 * Math.PI); ctx.fillStyle = "rgba(220,38,38,.10)"; ctx.fill(); ctx.setLineDash([10, 6]); ctx.lineWidth = 3; ctx.strokeStyle = "#dc2626"; ctx.stroke(); ctx.setLineDash([]);
    ctx.beginPath(); ctx.arc(wx, wy, 9, 0, 2 * Math.PI); ctx.fillStyle = "#dc2626"; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = "#fff"; ctx.stroke();
    label(ctx, workPoint.label ? workPoint.label : iv.transformerRef ? `Ouvrage ${iv.transformerRef}` : "Emplacement des travaux", wx + 14, wy - 28, { bg: "#dc2626", fg: "#fff" });
    label(ctx, `Zone d'intervention : ${R} m`, Math.max(8, wx - 80), Math.min(f.height - 60, wy + rpx + 8), { bg: "rgba(220,38,38,.9)", fg: "#fff", size: 13 });
  }
  // échelle, nord, source
  const sb = scaleBar(f.mPerPx), bx = 20, by = f.height - 62;
  ctx.fillStyle = "rgba(255,255,255,.9)"; ctx.fillRect(bx - 8, by - 22, sb.px + 56, 40); ctx.fillStyle = "#1b2a3a"; ctx.fillRect(bx, by, sb.px, 5); ctx.font = "600 14px sans-serif"; ctx.textBaseline = "alphabetic"; ctx.fillText(`${sb.meters} m`, bx, by - 6);
  const nx = f.width - 36, ny = 52; ctx.fillStyle = "rgba(255,255,255,.9)"; ctx.fillRect(nx - 22, ny - 38, 44, 70); ctx.fillStyle = "#1b2a3a"; ctx.beginPath(); ctx.moveTo(nx, ny - 28); ctx.lineTo(nx - 11, ny + 8); ctx.lineTo(nx, ny); ctx.lineTo(nx + 11, ny + 8); ctx.closePath(); ctx.fill(); ctx.fillText("N", nx - 5, ny + 26);
  ctx.fillStyle = "rgba(255,255,255,.92)"; ctx.fillRect(0, f.height - 20, f.width, 20); ctx.fillStyle = "#44546a"; ctx.font = "12px sans-serif"; ctx.fillText("Sources : IGN — orthophotographie et parcellaire express (Licence Ouverte Etalab). Positions indicatives, à confirmer sur place.", 8, f.height - 6);
  const bytes = async (type, q) => new Uint8Array(await (await new Promise((ok) => canvas.toBlob(ok, type, q))).arrayBuffer());
  return { png: await bytes("image/png"), jpeg: await bytes("image/jpeg", 0.88), warnings, width: f.width, height: f.height };   // PNG pour l'image seule, JPEG (léger) pour les annexes du courrier
}

// ---------------------------------------------------------------- repérage du dossier : emplacements (RM / Neutre n) avec flèches
const SPOT_COLORS = ["#dc2626", "#2563eb", "#059669", "#d97706", "#7c3aed", "#db2777", "#0891b2"];

/**
 * Une image de repérage : photo aérienne + cadastre, parcelles retenues en jaune, chaque emplacement désigné par une étiquette et une flèche.
 * points : [{ label, lat, lon, kind: "spot" | "poste", sub?: "A 1804" }] ; parcels : parcelles à contourner ; title : bandeau.
 */
export async function renderReperage({ points, parcels, title, zoneRadiusM, maxPx = 1100, fetchFn = fetch, document: doc = document }) {
  const f = frame({ points, minSpanM: 80, margin: 0.4, maxPx }), warnings = [];
  const [ortho, cad] = await Promise.all([loadBitmap(wmsUrl(LAYERS.ortho, f, "image/jpeg"), fetchFn), loadBitmap(wmsUrl(LAYERS.cadastre, f, "image/png", true), fetchFn).catch(() => { warnings.push("Fond cadastral indisponible : repérage sans limites voisines."); return null; })]);
  const canvas = doc.createElement("canvas"); canvas.width = f.width; canvas.height = f.height; const ctx = canvas.getContext("2d");
  ctx.drawImage(ortho, 0, 0, f.width, f.height); if (cad) { ctx.globalAlpha = 0.85; ctx.drawImage(cad, 0, 0, f.width, f.height); ctx.globalAlpha = 1; }
  const px = projector(f);
  const R = zoneRadius(zoneRadiusM), rpx = R / f.mPerPx, spotsPx = points.filter((p) => p.kind === "spot").map((p) => px(p.lon, p.lat));
  ctx.save();   // parcelles concernées : contours mis en évidence UNIQUEMENT dans la zone d'intervention de chaque emplacement (jamais toute la parcelle)
  ctx.beginPath(); for (const [x, y] of spotsPx) { ctx.moveTo(x + rpx, y); ctx.arc(x, y, rpx, 0, 2 * Math.PI); } ctx.clip();
  for (const p of parcels) {
    const rings = ringsOf(p.geometryJson); if (!rings.length) continue;
    ctx.beginPath(); for (const ring of rings) ring.forEach(([lo, la], i) => { const [x, y] = px(lo, la); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.closePath();
    ctx.fillStyle = "rgba(255,196,0,.18)"; ctx.fill("evenodd"); ctx.lineWidth = 3.5; ctx.strokeStyle = "#ffc400"; ctx.lineJoin = "round"; ctx.stroke();
  }
  ctx.restore();
  ctx.setLineDash([9, 6]); ctx.lineWidth = 2.5; ctx.strokeStyle = "rgba(255,255,255,.95)";   // limite de la zone d'intervention
  for (const [x, y] of spotsPx) { ctx.beginPath(); ctx.arc(x, y, rpx, 0, 2 * Math.PI); ctx.stroke(); }
  ctx.setLineDash([]);
  const pts = points.map((p) => ({ ...p, xy: px(p.lon, p.lat) }));
  ctx.font = "600 17px sans-serif";
  const widths = pts.map((p) => Math.max(ctx.measureText(p.label).width, p.sub ? ctx.measureText(p.sub).width * 0.8 : 0) + 22), H = 34;
  const boxes = placeLabels(pts.map((p) => ({ x: p.xy[0], y: p.xy[1] })), widths, H, f.width, f.height, 8);
  let colorIndex = 0;
  pts.forEach((p, i) => {
    const color = p.kind === "poste" ? "#1d4ed8" : SPOT_COLORS[colorIndex++ % SPOT_COLORS.length], b = boxes[i], [x, y] = p.xy, bx = b.x + b.w / 2, by = b.y + b.h / 2;
    const ang = Math.atan2(y - by, x - bx), tipX = x - Math.cos(ang) * 11, tipY = y - Math.sin(ang) * 11;
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(tipX, tipY); ctx.stroke();   // flèche : liseré blanc puis trait de couleur
    ctx.strokeStyle = color; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(tipX, tipY); ctx.stroke();
    ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(tipX + Math.cos(ang) * 6, tipY + Math.sin(ang) * 6); ctx.lineTo(tipX - Math.cos(ang - 0.45) * 15, tipY - Math.sin(ang - 0.45) * 15); ctx.lineTo(tipX - Math.cos(ang + 0.45) * 15, tipY - Math.sin(ang + 0.45) * 15); ctx.closePath(); ctx.fill();
    ctx.beginPath(); if (p.kind === "poste") ctx.rect(x - 7, y - 7, 14, 14); else ctx.arc(x, y, 7, 0, 2 * Math.PI); ctx.fillStyle = color; ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = "#fff"; ctx.stroke();
    ctx.fillStyle = color; ctx.fillRect(b.x, b.y, b.w, H); ctx.strokeStyle = "#fff"; ctx.lineWidth = 2; ctx.strokeRect(b.x, b.y, b.w, H);
    ctx.fillStyle = "#fff"; ctx.font = "700 17px sans-serif"; ctx.textBaseline = "middle"; ctx.fillText(p.label, b.x + 11, b.y + (p.sub ? 11 : H / 2)); if (p.sub) { ctx.font = "13px sans-serif"; ctx.fillText(p.sub, b.x + 11, b.y + 25); }
  });
  ctx.fillStyle = "rgba(27,42,58,.88)"; ctx.fillRect(0, 0, f.width, 34); ctx.fillStyle = "#fff"; ctx.font = "600 16px sans-serif"; ctx.textBaseline = "middle"; ctx.fillText(title, 12, 17);
  const sb = scaleBar(f.mPerPx), bx = 20, by = f.height - 62;
  ctx.fillStyle = "rgba(255,255,255,.9)"; ctx.fillRect(bx - 8, by - 22, sb.px + 56, 40); ctx.fillStyle = "#1b2a3a"; ctx.fillRect(bx, by, sb.px, 5); ctx.font = "600 14px sans-serif"; ctx.textBaseline = "alphabetic"; ctx.fillText(`${sb.meters} m`, bx, by - 6);
  const nx = f.width - 36, ny = 86; ctx.fillStyle = "rgba(255,255,255,.9)"; ctx.fillRect(nx - 22, ny - 38, 44, 70); ctx.fillStyle = "#1b2a3a"; ctx.beginPath(); ctx.moveTo(nx, ny - 28); ctx.lineTo(nx - 11, ny + 8); ctx.lineTo(nx, ny); ctx.lineTo(nx + 11, ny + 8); ctx.closePath(); ctx.fill(); ctx.fillText("N", nx - 5, ny + 26);
  ctx.fillStyle = "rgba(255,255,255,.92)"; ctx.fillRect(0, f.height - 20, f.width, 20); ctx.fillStyle = "#44546a"; ctx.font = "12px sans-serif"; ctx.fillText("Sources : IGN — orthophotographie et parcellaire express (Licence Ouverte Etalab). Positions indicatives, à confirmer sur place.", 8, f.height - 6);
  const bytes = async (type, q) => new Uint8Array(await (await new Promise((ok) => canvas.toBlob(ok, type, q))).arrayBuffer());
  return { png: await bytes("image/png"), jpeg: await bytes("image/jpeg", 0.88), width: f.width, height: f.height, warnings };
}

// ---------------------------------------------------------------- cartographie du réseau Enedis : lignes BT/HTA, poteaux, poste, avec flèches vers le poste et les supports
export const NET_STYLE = { bt_aerien: ["#0ea5e9", 3, []], bt_souterrain: ["#1e3a8a", 3, [8, 5]], hta_aerien: ["#ec4899", 2.5, []], hta_souterrain: ["#9d174d", 2.5, [8, 5]] };
const NET_SPOT_COLORS = ["#059669", "#7c3aed", "#0e7490", "#4d7c0f", "#a21caf", "#334155"];   // ni rouge ni orange : ces deux couleurs sont réservées aux alertes de liaison
const NET_LEGEND = [["bt_aerien", "BT aérien"], ["bt_souterrain", "BT souterrain"], ["hta_aerien", "HTA aérien"], ["hta_souterrain", "HTA souterrain"]];

/** area : résultat de fetchArea (lines/poles/postes en mètres locaux + frame) ; points : [{label, lat, lon, kind: "spot" | "poste"}]. */
export async function renderNetworkMap({ points, area, title, satellite = true, base = null, cadastre = false, showNetwork = true, layers = null, poles = true, postes = true, overview = false, framePoints = null, spanM = null, margin = null, maxPx = 1100, fetchFn = fetch, document: doc = document }) {
  const f = frame({ points: framePoints || points, minSpanM: spanM ?? (overview ? 300 : 80), margin: margin ?? (overview ? 0.6 : 0.4), maxPx }), px = projector(f);
  const canvas = doc.createElement("canvas"); canvas.width = f.width; canvas.height = f.height; const ctx = canvas.getContext("2d");
  const warnings = []; let ortho = null;
  const baseLayer = base ?? (satellite ? "ortho" : "none");   // fond : photo aérienne, plan IGN ou aucun ; cadastre et réseau se superposent à volonté
  if (baseLayer !== "none") ortho = await loadBitmap(wmsUrl(LAYERS[baseLayer], f, "image/jpeg"), fetchFn).catch(() => { warnings.push(`${baseLayer === "plan" ? "Plan IGN" : "Photo aérienne IGN"} indisponible : carte sur fond neutre.`); return null; });
  if (ortho) ctx.drawImage(ortho, 0, 0, f.width, f.height);
  else {   // fond neutre à quadrillage de 50 m
    ctx.fillStyle = "#eef1f4"; ctx.fillRect(0, 0, f.width, f.height);
    ctx.strokeStyle = "#dde3ea"; ctx.lineWidth = 1; const step = 50 / f.mPerPx;
    for (let x = 0; x < f.width; x += step) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, f.height); ctx.stroke(); }
    for (let y = 0; y < f.height; y += step) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(f.width, y); ctx.stroke(); }
  }
  const xy = (x, y) => px(...area.frame.toLonLat(x, y));
  if (cadastre) { const cad = await loadBitmap(wmsUrl(LAYERS.cadastre, f, "image/png", true), fetchFn).catch(() => { warnings.push("Cadastre IGN indisponible : parcelles non affichées."); return null; }); if (cad) { ctx.globalAlpha = 0.9; ctx.drawImage(cad, 0, 0, f.width, f.height); ctx.globalAlpha = 1; } }
  ctx.lineJoin = "round"; ctx.lineCap = "round";
  const shown = (k) => !layers || layers.includes(k);   // couches de lignes affichées (toutes par défaut)
  if (showNetwork) for (const kind of ["hta_souterrain", "hta_aerien", "bt_souterrain", "bt_aerien"].filter(shown)) {   // le BT par-dessus le HTA
    const [color, w, dash] = NET_STYLE[kind];
    for (const [stroke, lw] of ortho ? [["rgba(255,255,255,.85)", w + 3], [color, w]] : [[color, w]]) {   // liseré blanc pour rester lisible sur la photo
      ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.setLineDash(dash);
      for (const l of area.lines) if (l.kind === kind) { ctx.beginPath(); l.coords.forEach(([x, y], i) => { const [a, b] = xy(x, y); i ? ctx.lineTo(a, b) : ctx.moveTo(a, b); }); ctx.stroke(); }
    }
  }
  ctx.setLineDash([]);
  if (showNetwork && poles) for (const p of area.poles) { const [x, y] = xy(p.x, p.y); ctx.beginPath(); ctx.arc(x, y, 4.5, 0, 2 * Math.PI); ctx.fillStyle = "#facc15"; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = "#1b2a3a"; ctx.stroke(); }
  if (showNetwork && postes) for (const p of area.postes) { const [x, y] = xy(p.x, p.y); ctx.beginPath(); ctx.arc(x, y, 7, 0, 2 * Math.PI); ctx.fillStyle = "#2563eb"; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = "#fff"; ctx.stroke(); }
  // étiquettes + flèches (poste en bleu foncé, supports en couleurs distinctes)
  const pts = points.map((p) => ({ ...p, xy: px(p.lon, p.lat), text: p.label + (p.check === "non_relie" ? " — ⚠ NON RELIÉ au poste" : p.check === "sol" ? " — ⚠ sol revêtu" : p.check ? " — ⚠ liaison à vérifier" : "") })); ctx.font = "700 17px sans-serif";
  const widths = pts.map((p) => ctx.measureText(p.text).width + 22), H = 34, boxes = placeLabels(pts.map((p) => ({ x: p.xy[0], y: p.xy[1] })), widths, H, f.width, f.height, 8);
  let ci = 0;
  pts.forEach((p, i) => {
    const own = p.kind === "poste" ? "#1d4ed8" : NET_SPOT_COLORS[ci++ % NET_SPOT_COLORS.length], color = p.check === "non_relie" ? "#b91c1c" : p.check ? "#d97706" : own, b = boxes[i], [x, y] = p.xy, bx = b.x + b.w / 2, by = b.y + b.h / 2;
    const ang = Math.atan2(y - by, x - bx), tx = x - Math.cos(ang) * 12, ty = y - Math.sin(ang) * 12;
    for (const [c, w] of [["#fff", 7], [color, 3.5]]) { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(tx, ty); ctx.stroke(); }
    ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(tx + Math.cos(ang) * 6, ty + Math.sin(ang) * 6); ctx.lineTo(tx - Math.cos(ang - 0.45) * 15, ty - Math.sin(ang - 0.45) * 15); ctx.lineTo(tx - Math.cos(ang + 0.45) * 15, ty - Math.sin(ang + 0.45) * 15); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.arc(x, y, 9, 0, 2 * Math.PI); ctx.lineWidth = 3; ctx.strokeStyle = color; ctx.stroke();   // anneau autour du poteau / du poste visé
    ctx.fillStyle = color; ctx.fillRect(b.x, b.y, b.w, H); ctx.strokeStyle = "#fff"; ctx.lineWidth = 2; ctx.strokeRect(b.x, b.y, b.w, H);
    ctx.fillStyle = "#fff"; ctx.font = "700 17px sans-serif"; ctx.textBaseline = "middle"; ctx.fillText(p.text, b.x + 11, b.y + H / 2 + 1);
  });
  if (overview) {   // postes voisins repérés d'un petit libellé, pour voir d'où vient chaque réseau
    ctx.font = "600 13px sans-serif"; ctx.textBaseline = "middle";
    for (const q of area.postes) { const [x, y] = xy(q.x, q.y); if (x < 0 || y < 40 || x > f.width || y > f.height - 20 || pts.some((p) => Math.hypot(p.xy[0] - x, p.xy[1] - y) < 12)) continue; ctx.fillStyle = "rgba(255,255,255,.92)"; ctx.fillRect(x + 9, y - 10, 46, 20); ctx.fillStyle = "#1d4ed8"; ctx.fillText("poste", x + 14, y); }
  }
  ctx.fillStyle = "rgba(27,42,58,.88)"; ctx.fillRect(0, 0, f.width, 34); ctx.fillStyle = "#fff"; ctx.font = "600 16px sans-serif"; ctx.textBaseline = "middle"; ctx.fillText(title, 12, 17);
  // légende des traits
  if (showNetwork) { const lx = 14, ly = 46; ctx.fillStyle = "rgba(255,255,255,.93)"; const legend = NET_LEGEND.filter(([k]) => shown(k)); ctx.fillRect(lx - 6, ly - 6, 180, (legend.length + (poles ? 1 : 0) + (postes ? 1 : 0)) * 22 + 12);
  ctx.font = "13px sans-serif"; ctx.textBaseline = "middle";
  legend.forEach(([k, t], i) => { const [c, w, d] = NET_STYLE[k], y = ly + 8 + i * 22; ctx.strokeStyle = c; ctx.lineWidth = w; ctx.setLineDash(d); ctx.beginPath(); ctx.moveTo(lx, y); ctx.lineTo(lx + 36, y); ctx.stroke(); ctx.setLineDash([]); ctx.fillStyle = "#1b2a3a"; ctx.fillText(t, lx + 44, y); });
  const yy = ly + 8 + legend.length * 22; if (poles) { ctx.beginPath(); ctx.arc(lx + 6, yy, 4.5, 0, 2 * Math.PI); ctx.fillStyle = "#facc15"; ctx.fill(); ctx.strokeStyle = "#1b2a3a"; ctx.lineWidth = 1.5; ctx.stroke(); ctx.fillStyle = "#1b2a3a"; ctx.fillText("Poteau", lx + 44, yy); }
  if (postes) { const py = yy + (poles ? 22 : 0); ctx.beginPath(); ctx.arc(lx + 6, py, 6, 0, 2 * Math.PI); ctx.fillStyle = "#2563eb"; ctx.fill(); ctx.fillStyle = "#1b2a3a"; ctx.fillText("Poste", lx + 44, py); } }
  const sb = scaleBar(f.mPerPx), sx = 20, sy = f.height - 62;
  ctx.fillStyle = "rgba(255,255,255,.9)"; ctx.fillRect(sx - 8, sy - 22, sb.px + 56, 40); ctx.fillStyle = "#1b2a3a"; ctx.fillRect(sx, sy, sb.px, 5); ctx.font = "600 14px sans-serif"; ctx.textBaseline = "alphabetic"; ctx.fillText(`${sb.meters} m`, sx + sb.px + 8, sy + 6);
  ctx.fillStyle = "rgba(255,255,255,.92)"; ctx.fillRect(0, f.height - 20, f.width, 20); ctx.fillStyle = "#44546a"; ctx.font = "12px sans-serif"; ctx.fillText(`${area.attribution}${ortho ? " ; fond : IGN, orthophotographie (Licence Ouverte Etalab)" : ""} — positions indicatives`, 8, f.height - 6);
  const bytes = async (type, q) => new Uint8Array(await (await new Promise((ok) => canvas.toBlob(ok, type, q))).arrayBuffer());
  return { png: await bytes("image/png"), jpeg: await bytes("image/jpeg", 0.88), width: f.width, height: f.height, warnings, frame: f };
}
