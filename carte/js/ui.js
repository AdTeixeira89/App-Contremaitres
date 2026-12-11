// Composants minimaux de la rubrique Carte réseau (copie réduite de l'interface TerraPilot). Aucune donnée n'est injectée par innerHTML (seulement les icônes statiques).
const ICONS = {
  map: '<path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14"/>',
  download: '<path d="M12 4v12m0 0-4-4m4 4 4-4M4 20h16"/>',
  pin: '<path d="M12 21s7-6 7-12a7 7 0 0 0-14 0c0 6 7 12 7 12z"/><circle cx="12" cy="9" r="2.5"/>',
  alert: '<path d="M12 3 2 20h20L12 3zM12 10v4M12 17h.01"/>', info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  check: '<path d="m5 12 5 5 9-10"/>',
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
export const fmtCoord = (v) => v === null || v === undefined ? "—" : Number(v).toFixed(6);
export function button({ label, icon: ic, variant = "", onClick, disabled, title, small, type = "button", href }) {
  const cls = `btn ${variant} ${small ? "small" : ""} ${!label ? "icon" : ""}`;
  const kids = [ic ? icon(ic, 16) : null, label ? h("span", { class: "lbl" }, label) : null];
  if (href) return h("a", { class: cls, href, title }, ...kids);
  return h("button", { class: cls, type, onClick, disabled, title, "aria-label": !label ? title : undefined }, ...kids);
}
export function notice(text, tone = "", ic = "info") { return h("div", { class: `notice ${tone}`, role: tone === "red" ? "alert" : "note" }, icon(ic, 18), h("div", {}, text)); }
export function field(label, control, hint) { return h("label", { class: "field" }, h("span", {}, label), control, hint ? h("small", { class: "faint" }, hint) : null); }
export const input = (props = {}) => h("input", { class: "inp", ...props });
export function select(options, value, props = {}) {
  const s = h("select", { class: "inp", ...props }, ...options.map(([v, l]) => h("option", { value: v }, l)));
  s.value = value ?? ""; return s;
}
// Messages brefs. Classes préfixées « cmc- » : l'application hôte a déjà sa propre classe « toast ».
let toastBox;
export function toast(msg, tone = "") {
  if (!toastBox) { toastBox = h("div", { class: "cmc-toasts", role: "status", "aria-live": "polite" }); document.body.append(toastBox); }
  const t = h("div", { class: `cmc-toast ${tone}` }, tone === "green" ? icon("check", 16) : tone === "red" ? icon("alert", 16) : null, msg);
  toastBox.append(t); setTimeout(() => t.remove(), tone === "red" ? 7000 : 3500);
}
