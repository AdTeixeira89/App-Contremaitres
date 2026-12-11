// Composants réutilisables. Aucune donnée n'est injectée par innerHTML (seulement les icônes statiques ci-dessous).
const ICONS = {
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  zap: '<path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z"/>',
  map: '<path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14"/>',
  folder: '<path d="M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6z"/>',
  sliders: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
  upload: '<path d="M12 16V4m0 0-4 4m4-4 4 4M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', check: '<path d="m5 12 5 5 9-10"/>', x: '<path d="M6 6l12 12M18 6 6 18"/>',
  alert: '<path d="M12 3 2 20h20L12 3zM12 10v4M12 17h.01"/>', info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="3.5"/>',
  file: '<path d="M6 3h8l5 5v13H6V3zM14 3v5h5"/>', download: '<path d="M12 4v12m0 0-4-4m4 4 4-4M4 20h16"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>', menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>', search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  cloud: '<path d="M7 18a4 4 0 0 1-.5-8A6 6 0 0 1 18 9a4.5 4.5 0 0 1 0 9H7z"/>',
  cloudoff: '<path d="M7 18a4 4 0 0 1-.5-8A6 6 0 0 1 18 9a4.5 4.5 0 0 1 0 9H7zM3 3l18 18"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14-4M4 4v4h4M4 13a8 8 0 0 0 14 4M20 20v-4h-4"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.5"/><path d="m21 16-5-5-8 8"/>',
  zoom: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4M11 8v6M8 11h6"/>', zoomout: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4M8 11h6"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16v4zM13 7l4 4"/>', flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  pin: '<path d="M12 21s7-6 7-12a7 7 0 0 0-14 0c0 6 7 12 7 12z"/><circle cx="12" cy="9" r="2.5"/>',
  shield: '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6l-8-3z"/><path d="m9 12 2 2 4-4"/>',
  box: '<path d="M21 8 12 3 3 8v8l9 5 9-5V8zM3 8l9 5 9-5M12 13v8"/>', copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/>', ext: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  bolt: '<path d="M12 3v6m0 0-3 3m3-3 3 3M6 21h12M12 12v9"/>', save: '<path d="M5 4h11l3 3v13H5V4zM8 4v5h7V4M8 20v-6h8v6"/>',
};
export function icon(name, size = 18) {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("width", size); s.setAttribute("height", size);
  s.setAttribute("fill", "none"); s.setAttribute("stroke", "currentColor"); s.setAttribute("stroke-width", "1.9");
  s.setAttribute("stroke-linecap", "round"); s.setAttribute("stroke-linejoin", "round"); s.setAttribute("aria-hidden", "true");
  s.innerHTML = ICONS[name] || ICONS.info;   // contenu statique défini ci-dessus
  return s;
}

export function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "class") e.className = v;
    else if (k === "style" && typeof v === "object") Object.assign(e.style, v);
    else if (k === "dataset") Object.assign(e.dataset, v);
    else if (k.startsWith("on") && typeof v === "function") e.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === "for") e.htmlFor = v;
    else if (k in e && k !== "list" && typeof v !== "object") { try { e[k] = v; } catch { e.setAttribute(k, v); } }
    else e.setAttribute(k, v === true ? "" : v);
  }
  append(e, kids);
  return e;
}
export function append(parent, kids) {
  for (const k of kids.flat(Infinity)) {
    if (k === null || k === undefined || k === false) continue;
    parent.append(k instanceof Node ? k : document.createTextNode(String(k)));
  }
}
export const clear = (n) => { n.replaceChildren(); return n; };

// ---------- formats ----------
export const fmtNum = (v, d = 2) => v === null || v === undefined ? "—" : new Intl.NumberFormat("fr-FR", { maximumFractionDigits: d }).format(v);
export const fmtOhm = (v) => v === null || v === undefined ? "—" : `${fmtNum(v)} Ω`;
export function fmtDate(iso) { if (!iso) return "—"; const d = new Date(iso.length === 10 ? iso + "T12:00:00" : iso); return isNaN(d) ? iso : d.toLocaleDateString("fr-FR"); }
export function fmtDateTime(iso) { if (!iso) return "—"; const d = new Date(iso); return isNaN(d) ? iso : d.toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" }); }
export const fmtCoord = (v) => v === null || v === undefined ? "—" : Number(v).toFixed(6);

// ---------- statuts ----------
const WF_TONE = { to_analyze: "", to_prepare: "blue", bt_analysis: "blue", parcels_to_identify: "orange", photos_missing: "orange", to_validate: "orange",
  auth_to_send: "orange", waiting_reply: "orange", auth_accepted: "green", auth_refused: "red", dossier_ready: "green", done: "green" };
const AUTH_TONE = { to_prepare: "", to_send: "orange", sent: "blue", waiting: "orange", accepted: "green", refused: "red", follow_up: "orange", alternative: "" };
export const badge = (text, tone = "") => h("span", { class: `badge ${tone}` }, text);
export const typeBadge = (t) => h("span", { class: "badge type", title: t === "RM" ? "Terre des masses" : "Terre du neutre" }, t);
export const wfBadge = (status, label) => badge(label, WF_TONE[status] ?? "");
export const authBadge = (a, label) => badge(label, AUTH_TONE[a] ?? "");

export function button({ label, icon: ic, variant = "", onClick, disabled, title, small, type = "button", href }) {
  const cls = `btn ${variant} ${small ? "small" : ""} ${!label ? "icon" : ""}`;
  const kids = [ic ? icon(ic, 16) : null, label ? h("span", { class: "lbl" }, label) : null];
  if (href) return h("a", { class: cls, href, title }, ...kids);
  return h("button", { class: cls, type, onClick, disabled, title, "aria-label": !label ? title : undefined }, ...kids);
}
export function card(title, body, { actions, flush, id } = {}) {
  return h("section", { class: "card", id }, title || actions ? h("div", { class: "card-head" }, title ? h("h2", {}, title) : null, actions || null) : null,
    h("div", { class: `card-body ${flush ? "flush" : ""}` }, body));
}
export function notice(text, tone = "", ic = "info") { return h("div", { class: `notice ${tone}`, role: tone === "red" ? "alert" : "note" }, icon(ic, 18), h("div", {}, text)); }
export function emptyState({ icon: ic = "info", title, text, action }) {
  return h("div", { class: "empty" }, h("div", { class: "ico" }, icon(ic, 24)), h("h3", {}, title), text ? h("p", { class: "small", style: { margin: "0 0 10px" } }, text) : null, action || null);
}
export const skeleton = (n = 3) => h("div", { "aria-busy": "true", "aria-label": "Chargement" }, ...Array.from({ length: n }, (_, i) => h("div", { class: `skel ${i === 0 ? "big" : ""}` })));
export function errorState(err, retry) {
  return emptyState({ icon: "alert", title: "Chargement impossible", text: err.message || String(err), action: retry ? button({ label: "Réessayer", icon: "refresh", onClick: retry }) : null });
}
export function progress(pct) { return h("div", { class: `progress ${pct === 100 ? "full" : ""}`, role: "progressbar", "aria-valuenow": pct, "aria-valuemin": 0, "aria-valuemax": 100 }, h("i", { style: { width: pct + "%" } })); }

export function table({ columns, rows, onRowClick, empty, stack = true, groups = null }) {
  if (!rows.length) return empty || emptyState({ title: "Aucun élément" });
  const cls = (c) => `${c.num ? "num" : ""} ${c.hideSm ? "hide-sm" : ""} ${c.group ? `grp grp-${c.group}` : ""}`;
  const head = [];
  if (groups) head.push(h("tr", { class: "grouprow" }, ...groups.map((g) => h("th", { class: `grp grp-${g.id}`, colSpan: g.span, scope: "colgroup" }, g.label))));   // 1re ligne : étapes (groupes de colonnes)
  head.push(h("tr", {}, ...columns.map((c) => h("th", { class: cls(c), scope: "col" }, c.label))));
  const t = h("table", { class: `t ${stack ? "stack-sm" : ""}` },
    h("thead", {}, ...head),
    h("tbody", {}, ...rows.map((r) => {
      const tr = h("tr", { class: onRowClick ? "click" : "", tabindex: onRowClick ? 0 : undefined,
        onClick: onRowClick ? () => onRowClick(r) : undefined,
        onKeydown: onRowClick ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onRowClick(r); } } : undefined },
        ...columns.map((c) => h("td", { class: cls(c), dataset: { label: c.label } }, c.render ? c.render(r) : (r[c.key] ?? "—"))));
      return tr;
    })));
  return h("div", { class: "tablewrap" }, t);
}

export function field(label, control, hint) { return h("label", { class: "field" }, h("span", {}, label), control, hint ? h("small", { class: "faint" }, hint) : null); }
export const input = (props = {}) => h("input", { class: "inp", ...props });
export const textarea = (props = {}) => h("textarea", { class: "inp", ...props });
export function select(options, value, props = {}) {
  const s = h("select", { class: "inp", ...props }, ...options.map(([v, l]) => h("option", { value: v }, l)));
  s.value = value ?? ""; return s;
}

// ---------- toasts, modales, confirmation ----------
let toastBox;
export function toast(msg, tone = "") {
  if (!toastBox) { toastBox = h("div", { class: "cmc-toasts", role: "status", "aria-live": "polite" }); document.body.append(toastBox); }
  const t = h("div", { class: `cmc-toast ${tone}` }, tone === "green" ? icon("check", 16) : tone === "red" ? icon("alert", 16) : null, msg);
  toastBox.append(t); setTimeout(() => t.remove(), tone === "red" ? 7000 : 3500);
}
export function modal({ title, body, actions = [], size = "", onClose }) {
  const prevFocus = document.activeElement;
  const close = () => { overlay.remove(); document.removeEventListener("keydown", onKey); prevFocus?.focus?.(); onClose?.(); };
  const onKey = (e) => { if (e.key === "Escape") close(); };
  const head = h("div", { class: "modal-head" }, h("h2", { id: "mdl-title" }, title), button({ icon: "x", variant: "ghost", title: "Fermer", onClick: close }));
  const box = h("div", { class: `modal ${size}`, role: "dialog", "aria-modal": "true", "aria-labelledby": "mdl-title" }, head, h("div", { class: "modal-body" }, body),
    actions.length ? h("div", { class: "modal-foot" }, ...actions) : null);
  const overlay = h("div", { class: "overlay mt-scope", onMousedown: (e) => { if (e.target === overlay) close(); } }, box);
  document.body.append(overlay); document.addEventListener("keydown", onKey);
  (box.querySelector("[autofocus], input, select, textarea, button") || box).focus?.();
  return { close, box };
}
export function confirmDialog({ title, message, confirmLabel = "Confirmer", danger = false }) {
  return new Promise((resolve) => {
    let done = false; const fin = (v) => { if (!done) { done = true; resolve(v); } };
    const m = modal({ title, body: h("p", { style: { margin: 0 } }, message), onClose: () => fin(false), actions: [
      button({ label: "Annuler", onClick: () => { m.close(); } }),
      button({ label: confirmLabel, variant: danger ? "danger" : "primary", onClick: () => { fin(true); m.close(); } })] });
  });
}
export function drawer({ title, body, onClose }) {
  const prev = document.activeElement;
  const close = () => { el.remove(); document.removeEventListener("keydown", onKey); prev?.focus?.(); onClose?.(); };
  const onKey = (e) => { if (e.key === "Escape") close(); };
  const el = h("aside", { class: "drawer", role: "dialog", "aria-label": title },
    h("div", { class: "modal-head" }, h("h2", {}, title), button({ icon: "x", variant: "ghost", title: "Fermer le panneau", onClick: close })), h("div", { class: "body" }, body));
  document.body.append(el); document.addEventListener("keydown", onKey);
  return { close, body: el.querySelector(".body"), el };
}
export const debounce = (fn, ms = 250) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

export const rerender = () => dispatchEvent(new HashChangeEvent("hashchange"));
