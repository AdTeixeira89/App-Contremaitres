// Carte réseau autour d'un point : position du téléphone (géolocalisation), adresse ou coordonnées GPS.
// Ouvre toujours avec les filtres « Postes » et « HTA souterrain » ; les autres couches s'ajoutent d'une case à cocher. Données ouvertes Enedis, aucune écriture.
import { fetchArea, MAX_RADIUS_EXTENDED_M } from "../core/opendata.js";
import { findPocket, nearestPoste, POCKET_SIZE, START_SNAP_M } from "../core/pocket.js";
import { projector } from "../core/plan-map.js";
import { renderNetworkMap } from "../plan-image.js";
import { searchAddress } from "../core/geocode.js";
import { parseCoordinates, OK } from "../core/coords.js";
import { streetViewButtons } from "../streetview.js";
import { loadLibs, download } from "../pdf-libs.js";
import { buildCartePdf } from "../carte-pdf.js";
import { h, button, field, input, select, notice, clear, fmtCoord, toast } from "../ui.js";

const RADII = [[150, "150 m"], [300, "300 m"], [500, "500 m"], [1000, "1000 m"], [1500, "1500 m"], [2000, "2000 m"]];
const LAYERS = [["hta_souterrain", "HTA souterrain", true], ["hta_aerien", "HTA aérien", false], ["bt_souterrain", "BT souterrain", false], ["bt_aerien", "BT aérien", false]];

export async function render() {
  const S = { target: null, label: "", area: null, areaKey: "", radius: 300, base: "plan", layers: new Set(["hta_souterrain"]), postes: true, poles: false, token: 0, f: null, png: null, pocketOn: false, pocketStart: null, pocketRes: null };
  const stage = h("div", { class: "nm-stage" }), status = h("p", { class: "small faint", style: { margin: 0 } }, "Choisissez « Ma position », une adresse ou des coordonnées GPS.");
  const access = h("div", { class: "row", style: { gap: "8px", flexWrap: "wrap", alignItems: "center" } });   // accès au point choisi : Street View et Maps
  const pocketBox = h("div", { class: "stack" }), pocketMsg = h("div", { class: "stack" });   // « Poche » : verdict au-dessus de la carte, liste des postes dessous
  const results = h("div", { class: "stack", style: { gap: "4px" } });
  const addr = input({ type: "search", placeholder: "Ex. 12 rue de la Mairie, Nantes", "aria-label": "Adresse" });
  const coords = input({ type: "text", placeholder: "Ex. 47.218371 ; -1.553621", inputmode: "decimal", "aria-label": "Coordonnées GPS (degrés décimaux)" });
  const rad = select(RADII.map(([v, t]) => [String(v), t]), "300", { "aria-label": "Étendue de la carte" });
  const baseSel = select([["plan", "Plan IGN"], ["ortho", "Photo aérienne IGN"], ["none", "Aucun fond"]], "plan", { "aria-label": "Fond de carte" });
  const chk = (text, checked, on) => { const c = input({ type: "checkbox", checked, "aria-label": text }); c.addEventListener("change", () => { on(c.checked); redraw(); }); return h("label", { class: "row", style: { gap: "8px" } }, c, h("span", {}, text)); };
  const pocketChk = input({ type: "checkbox", "aria-label": "Poche" });
  const pocketLbl = h("label", { class: "row", style: { gap: "8px" }, title: `Sélectionne ${POCKET_SIZE} postes reliés en HTA souterrain continu à partir d'un poste` }, pocketChk, h("strong", {}, "Poche"));
  const layerBoxes = [chk("Postes", true, (v) => { S.postes = v; }), ...LAYERS.map(([k, t, on]) => chk(t, on, (v) => { v ? S.layers.add(k) : S.layers.delete(k); })), chk("Poteaux", false, (v) => { S.poles = v; })];

  async function redraw() {
    if (!S.target) return;
    const token = ++S.token, { lat, lon } = S.target;
    status.textContent = "Chargement du réseau Enedis…";
    try {
      const need = Math.min(S.radius > 1000 ? MAX_RADIUS_EXTENDED_M : 1000, S.radius + 150), key = `${lat},${lon}`;
      if (!S.area || S.areaKey !== key || S.area.radiusM < need) { S.area = await fetchArea(lat, lon, need, undefined, MAX_RADIUS_EXTENDED_M); S.areaKey = key; }
      if (token !== S.token) return;
      const r = await renderNetworkMap({ points: [{ label: S.label || "Point choisi", lat, lon, kind: "spot" }], framePoints: [{ lat, lon }], spanM: 2 * S.radius, margin: 0.05, area: S.area, base: S.base,
        layers: [...S.layers], postes: S.postes, poles: S.poles, title: `Réseau autour de ${fmtCoord(lat)} ; ${fmtCoord(lon)}`, fetchFn: (u) => fetch(u) });
      if (token !== S.token) return;
      const url = URL.createObjectURL(new Blob([r.png], { type: "image/png" }));
      S.f = r.frame; S.png = r.png; clear(stage).append(h("img", { src: url, alt: "Carte du réseau Enedis autour du point choisi" }));
      status.textContent = `${S.area.postes.length} poste(s), ${S.area.lines.filter((l) => S.layers.has(l.kind)).length} tronçon(s) affiché(s) dans un rayon de ${S.area.radiusM} m. ${[...S.area.warnings, ...r.warnings].join(" ")}`;
      paintPocket();
    } catch (er) { if (token === S.token) { status.textContent = ""; clear(stage).append(notice(er.message || "Carte indisponible.", "red", "alert")); } }
  }

  // ---- Poche : 5 postes reliés en HTA souterrain continu (le réseau aérien n'est jamais traversé) ----
  function paintPocket() {
    stage.querySelectorAll(".pk").forEach((n) => n.remove()); clear(pocketBox); clear(pocketMsg); S.pocketRes = null;
    if (!S.pocketOn || !S.area || !S.f) return;
    const A = S.area, toLL = (x, y) => A.frame.toLonLat(x, y), px = projector(S.f), ns = "http://www.w3.org/2000/svg";
    const mk = (tag, attrs) => { const e = document.createElementNS(ns, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); return e; };
    const byId = new Map(A.postes.map((q) => [q.id, q])), at = (q) => { const [lo, la] = toLL(q.x, q.y); return { lo, la, p: px(lo, la) }; };
    let snapNote = null;
    if (!S.pocketStart && S.target) {   // point saisi (GPS, adresse, position) : on part du poste Enedis le plus proche
      const ref = A.frame.toXY(S.target.lon, S.target.lat), near = nearestPoste(A.postes, ref[0], ref[1], START_SNAP_M);
      if (near) { S.pocketStart = near.poste.id; snapNote = `Point de départ : poste Enedis le plus proche du point saisi (à ${Math.round(near.d)} m).`; }
    }
    // clic sur un poste (point bleu) de la carte = nouveau point de départ
    const dots = A.postes.map((q) => { const { lo, la, p } = at(q); if (p[0] < 0 || p[1] < 0 || p[0] > S.f.width || p[1] > S.f.height) return null;
      return h("button", { class: "nm-dot pk" + (q.id === S.pocketStart ? " sel" : ""), type: "button", style: { left: `${(p[0] / S.f.width) * 100}%`, top: `${(p[1] / S.f.height) * 100}%` },
        title: `Poste — ${fmtCoord(la)} ; ${fmtCoord(lo)} : point de départ de la poche`, "aria-label": `Poste, ${fmtCoord(la)} ; ${fmtCoord(lo)}`, onClick: () => { S.pocketStart = q.id; paintPocket(); } }); }).filter(Boolean);
    if (!S.pocketStart) {
      stage.append(...dots);
      return pocketMsg.append(notice(`Poche : cliquez sur un poste (point bleu) de la carte, ou saisissez des coordonnées GPS à moins de ${START_SNAP_M} m d'un poste.`, "", "info"));
    }
    const res = findPocket({ lines: A.lines, postes: A.postes, startId: S.pocketStart }), svg = mk("svg", { class: "pk", viewBox: `0 0 ${S.f.width} ${S.f.height}`, preserveAspectRatio: "none" });
    const start = byId.get(S.pocketStart); S.pocketRes = res;
    const trunc = A.warnings.some((w) => /tronqu/.test(w));
    const color = res.ok ? "#16a34a" : "#dc2626";   // vert : poche de 5 postes ; rouge : poste pas dans une poche
    const shown = res.members.length ? res.members : (start ? [{ x: start.x, y: start.y, path: [[start.x, start.y]] }] : []);   // sans poche, on entoure les postes reliés trouvés
    if (shown.length) {
      // couloir autour des câbles qui relient les postes : un seul tracé épais (union des tronçons), bordé d'un liseré, plus lisible qu'une enveloppe convexe
      const wPx = Math.max(2 * 40 / S.f.mPerPx, 30), d = shown.map((m) => m.path.map(([x, y], i) => { const [X, Y] = px(...toLL(x, y)); return `${i ? "L" : "M"}${X.toFixed(1)} ${Y.toFixed(1)}`; }).join(" ")).join(" ");
      const stroke = (width, col) => ({ d, fill: "none", stroke: col, "stroke-width": width, "stroke-linecap": "round", "stroke-linejoin": "round" });
      const defs = mk("defs", {}), mask = mk("mask", { id: "pk-ring", maskUnits: "userSpaceOnUse", x: 0, y: 0, width: S.f.width, height: S.f.height });
      mask.append(mk("path", stroke(wPx + 7, "#fff")), mk("path", stroke(wPx - 1, "#000"))); defs.append(mask);
      svg.append(defs, mk("path", stroke(wPx, res.ok ? "rgba(22,163,74,.18)" : "rgba(220,38,38,.16)")), mk("rect", { x: 0, y: 0, width: S.f.width, height: S.f.height, fill: color, mask: "url(#pk-ring)", "data-ton": res.ok ? "vert" : "rouge" }));
      shown.forEach((m, i) => { const [x, y] = px(...toLL(m.x, m.y));
        svg.append(mk("circle", { cx: x, cy: y, r: 13, fill: "none", stroke: color, "stroke-width": 4 }));
        const t = mk("text", { x: x + 16, y: y - 14, fill: "#1b2a3a", stroke: "#fff", "stroke-width": 4, "paint-order": "stroke", "font-size": 20, "font-weight": 700 }); t.textContent = String(i + 1); svg.append(t); });
    }
    stage.append(svg, ...dots);
    if (snapNote) pocketBox.append(h("p", { class: "small faint", style: { margin: 0 } }, snapNote));
    if (!res.ok) pocketMsg.append(notice(res.message + (res.reason === "insuffisant" ? ` Étendue lue : ${A.radiusM} m : si le réseau se prolonge au-delà, choisir une étendue plus grande.` : ""), "red", "alert"));
    else pocketMsg.append(notice(`Poche trouvée : ${POCKET_SIZE} postes reliés en HTA souterrain continu, point de départ compris.`, "green", "info"));
    if (res.members.length) pocketBox.append(h("strong", {}, res.ok ? `Poche : ${POCKET_SIZE} postes en HTA souterrain continu` : `Postes reliés en souterrain continu : ${res.found} sur ${POCKET_SIZE} requis`), h("ol", { class: "stack", style: { gap: "6px", margin: 0, paddingLeft: "22px" } },
      ...res.members.map((m, i) => { const [lo, la] = toLL(m.x, m.y);
        return h("li", {}, h("div", { class: "row", style: { gap: "10px", flexWrap: "wrap", alignItems: "center" } }, h("span", {}, h("strong", {}, i === 0 ? "Poste choisi (point de départ)" : `Poste ${i + 1}`), ` — ${fmtCoord(la)} ; ${fmtCoord(lo)}`, i ? ` — à ${m.distM} m par le réseau souterrain` : ""), streetViewButtons(null, { lat: la, lon: lo }))); })));
    if (res.blockedEdges) pocketBox.append(h("p", { class: "small faint", style: { margin: 0 } }, `${res.blockedEdges} croisement(s) avec une ligne aérienne : non traversé(s).`));
    if (trunc) pocketBox.append(notice("Données Enedis tronquées dans cette zone : la poche peut être incomplète ou inexacte. Réduire l'étendue.", "orange", "alert"));
  }
  pocketChk.addEventListener("change", () => { S.pocketOn = pocketChk.checked; if (!S.pocketOn) S.pocketStart = null; paintPocket(); });

  // ---- Téléchargement en PDF : image affichée (fond + réseau + poche) + verdict et liste des postes ----
  const loadImg = (url) => new Promise((ok, ko) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => ko(new Error("image illisible")); im.src = url; });
  // image affichée = carte + tracé de la poche (couloir, cercles, numéros), recomposée sur un canvas
  async function composeCanvas() {
    const canvas = document.createElement("canvas"); canvas.width = S.f.width; canvas.height = S.f.height; const ctx = canvas.getContext("2d");
    const blobs = [URL.createObjectURL(new Blob([S.png], { type: "image/png" }))];
    ctx.drawImage(await loadImg(blobs[0]), 0, 0);
    const svg = stage.querySelector("svg.pk");
    if (svg) { const c = svg.cloneNode(true); c.setAttribute("xmlns", "http://www.w3.org/2000/svg"); c.setAttribute("width", S.f.width); c.setAttribute("height", S.f.height);
      blobs.push(URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(c)], { type: "image/svg+xml;charset=utf-8" }))); ctx.drawImage(await loadImg(blobs[1]), 0, 0, S.f.width, S.f.height); }
    blobs.forEach((u) => URL.revokeObjectURL(u));
    return canvas;
  }
  const noMap = () => !(S.png && S.f && S.target) && (toast("Choisissez d'abord un point : la carte doit être affichée.", "orange"), true);
  const stampDate = () => new Date().toISOString().slice(0, 10);
  async function exportImage() {
    if (noMap()) return;
    try { const canvas = await composeCanvas(), png = new Uint8Array(await (await new Promise((ok) => canvas.toBlob(ok, "image/png"))).arrayBuffer()); download(png, `carte-reseau-${stampDate()}.png`, "image/png"); }
    catch (er) { toast(`Image impossible : ${er.message}`, "red"); }
  }
  async function exportPdf() {
    if (noMap()) return;
    try {
      const canvas = await composeCanvas(), jpeg = new Uint8Array(await (await new Promise((ok) => canvas.toBlob(ok, "image/jpeg", 0.92))).arrayBuffer()), res = S.pocketOn ? S.pocketRes : null;
      const rows = (res?.members || []).map((m, i) => { const [lo, la] = S.area.frame.toLonLat(m.x, m.y); return `${i + 1}. ${i === 0 ? "Poste choisi (point de départ)" : "Poste"} — ${fmtCoord(la)} ; ${fmtCoord(lo)}${i ? ` — à ${m.distM} m par le réseau souterrain` : ""}`; });
      const layers = [S.postes ? "Postes" : null, ...LAYERS.filter(([k]) => S.layers.has(k)).map(([, t]) => t), S.poles ? "Poteaux" : null].filter(Boolean).join(", ");
      const notes = [...(S.area?.warnings || [])]; if (res?.blockedEdges) notes.push(`${res.blockedEdges} croisement(s) avec une ligne aérienne : non traversé(s).`);
      const bytes = await buildCartePdf({ heading: res ? `Carte réseau — ${res.ok ? "poche de 5 postes" : "poste pas dans une poche"}` : "Carte réseau Enedis",
        subtitle: `Point choisi : ${fmtCoord(S.target.lat)} ; ${fmtCoord(S.target.lon)} — étendue ${S.radius} m — couches : ${layers || "aucune"}`, image: { jpeg, width: S.f.width, height: S.f.height },
        verdict: res ? { ok: res.ok, text: res.ok ? `Poche trouvée : 5 postes reliés en HTA souterrain continu, point de départ compris.` : res.message } : null, rows, notes }, await loadLibs());
      download(bytes, `carte-reseau-${stampDate()}.pdf`, "application/pdf");
    } catch (er) { toast(`PDF impossible : ${er.message}`, "red"); }
  }
  const go = (lat, lon, label) => { S.target = { lat, lon }; S.label = label; S.area = null; S.pocketStart = null; clear(results); clear(pocketBox);
    clear(access).append(h("strong", {}, `Point choisi : ${fmtCoord(lat)} ; ${fmtCoord(lon)}`), streetViewButtons(null, { lat, lon })); redraw(); };

  const locate = () => {
    if (!navigator.geolocation) return status.replaceChildren("La géolocalisation n'est pas disponible sur cet appareil ou ce navigateur.");
    status.textContent = "Recherche de votre position… (accepter la demande d'autorisation)";
    navigator.geolocation.getCurrentPosition((p) => { go(p.coords.latitude, p.coords.longitude, "Ma position"); coords.value = `${p.coords.latitude.toFixed(6)} ; ${p.coords.longitude.toFixed(6)}`;
      if (p.coords.accuracy > 50) status.textContent = `Position peu précise (± ${Math.round(p.coords.accuracy)} m) : sortir à l'air libre puis relancer si besoin.`; },
      (e) => { status.textContent = e.code === 1 ? "Position refusée : autoriser la localisation du site dans les réglages du navigateur (ou saisir une adresse / des coordonnées)." : "Position introuvable : réessayer, ou saisir une adresse / des coordonnées."; },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
  };
  const byCoords = () => {
    const c = parseCoordinates(null, null, coords.value);
    if (c.status !== OK) return status.replaceChildren(`Coordonnées : ${c.message}`);
    go(c.lat, c.lon, "Point saisi"); if (c.warnings.length) status.textContent = c.warnings.join(" ");
  };
  const byAddress = async () => {
    status.textContent = "Recherche de l'adresse…"; clear(results);
    try {
      const list = await searchAddress(addr.value, { fetchFn: (u) => fetch(u) });
      if (!list.length) return status.replaceChildren("Aucune adresse trouvée : préciser la commune.");
      if (list.length === 1) return go(list[0].lat, list[0].lon, "Adresse");
      status.textContent = "Plusieurs adresses possibles : choisir.";
      results.append(...list.map((c) => button({ label: c.label, small: true, onClick: () => { addr.value = c.label; go(c.lat, c.lon, "Adresse"); } })));
    } catch (er) { status.textContent = er.message; }
  };
  addr.addEventListener("keydown", (e) => { if (e.key === "Enter") byAddress(); });
  coords.addEventListener("keydown", (e) => { if (e.key === "Enter") byCoords(); });
  rad.addEventListener("change", () => { S.radius = Number(rad.value); redraw(); });
  baseSel.addEventListener("change", () => { S.base = baseSel.value; redraw(); });

  const node = h("div", { class: "stack" },
    h("div", { class: "page-head" }, h("h1", {}, "Carte réseau")),
    notice("Réseau Enedis autour de vous ou d'un lieu, avec les postes et le HTA souterrain affichés par défaut. Données ouvertes Enedis, positions indicatives : ne remplace pas la DT-DICT.", "", "info"),
    h("div", { class: "row", style: { alignItems: "end", flexWrap: "wrap" } },
      button({ label: "Ma position", variant: "primary", icon: "pin", onClick: locate }),
      field("Adresse", h("div", { class: "row" }, addr, button({ label: "Rechercher", onClick: byAddress }))),
      field("Coordonnées GPS", h("div", { class: "row" }, coords, button({ label: "Afficher", onClick: byCoords })), "latitude ; longitude en degrés décimaux")),
    results, access,
    h("div", { class: "row", style: { alignItems: "end", flexWrap: "wrap" } }, field("Étendue", rad), field("Fond", baseSel), ...layerBoxes, pocketLbl),
    status, pocketMsg, stage, pocketBox,
    h("div", { class: "row", style: { flexWrap: "wrap" } }, button({ label: "Télécharger l'image (PNG)", icon: "download", variant: "primary", onClick: exportImage }), button({ label: "Télécharger la carte (PDF)", icon: "download", onClick: exportPdf })));
  return { node, title: "Carte réseau" };
}
