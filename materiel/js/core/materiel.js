// Rubrique « Matériel » : logique pure (sans réseau ni DOM). Validation, calculs de l'historique de commande, recherche, filtres et tris.
// Principe d'honnêteté : une valeur absente reste absente (jamais 0) ; un prix ou une quantité illisible est refusé, pas deviné.

export const CATEGORIES = [["electrique", "Électrique"], ["mecanique", "Mécanique"], ["consommable", "Consommable"], ["outil", "Outil"], ["autre", "Autre"]];
export const categoryLabel = (k) => (CATEGORIES.find(([v]) => v === k) || [null, "Autre"])[1];
export const SORTS = [["nom", "Nom (A → Z)"], ["prix", "Prix unitaire (croissant)"], ["commande", "Dernière commande (récente d'abord)"]];

/** Normalise un nombre saisi à la française (« 18,50 », « 1 250,5 », « 18.5 ») ; renvoie null si illisible ou négatif. */
export function parseNumber(v) {
  if (typeof v === "number") return Number.isFinite(v) && v >= 0 ? v : null;
  const s = String(v ?? "").trim().replace(/[\s  €]/g, "").replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}
export const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
export const fmtEuro = (v) => v === null || v === undefined || !Number.isFinite(v) ? "—" : new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v);

/** URL de produit : http(s) seulement. Renvoie l'URL normalisée, null si le champ est vide, ou { error }. */
export function checkUrl(text) {
  const t = String(text ?? "").trim();
  if (!t) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(t) ? t : `https://${t}`;   // « www.site.fr/produit » est accepté
  let u;
  try { u = new URL(withScheme); } catch { return { error: "Le lien n'est pas une adresse web valide." }; }
  if (!["http:", "https:"].includes(u.protocol)) return { error: "Le lien doit commencer par http:// ou https://." };
  if (!u.hostname.includes(".") || /\s/.test(t)) return { error: "Le lien n'est pas une adresse web valide." };
  return u.href;
}

const MAX_TEXT = 300, MAX_NOTES = 2000;
/** Valide une fiche article saisie. Renvoie { ok, errors:{champ:message}, value } ; value est prêt à être enregistré. */
export function validateItem(f) {
  const errors = {};
  const name = String(f.name ?? "").trim(), reference = String(f.reference ?? "").trim(), supplier = String(f.supplier ?? "").trim(), notes = String(f.notes ?? "").trim();
  if (!name) errors.name = "Le nom de la pièce est obligatoire.";
  if (name.length > MAX_TEXT || reference.length > MAX_TEXT || supplier.length > MAX_TEXT) errors.name = errors.name || "Texte trop long (300 caractères au plus).";
  if (notes.length > MAX_NOTES) errors.notes = "Notes trop longues (2000 caractères au plus).";
  const url = checkUrl(f.url); if (url && url.error) errors.url = url.error;
  let unitPrice = null;
  if (String(f.unitPrice ?? "").trim() !== "") { unitPrice = parseNumber(f.unitPrice); if (unitPrice === null) errors.unitPrice = "Prix illisible : saisir un nombre positif (ex. 18,50)."; else unitPrice = round2(unitPrice); }
  const category = CATEGORIES.some(([k]) => k === f.category) ? f.category : "autre";
  let photoUrl = null;
  if (String(f.photoUrl ?? "").trim()) { const p = checkUrl(f.photoUrl); if (p && p.error) errors.photoUrl = "Le lien de l'image n'est pas une adresse web valide."; else photoUrl = p; }
  const value = { name, reference, supplier, url: url && !url.error ? url : null, unitPrice, category, notes, photo: f.photo || null, photoUrl };
  return { ok: !Object.keys(errors).length, errors, value };
}

/** Valide une ligne d'historique. La date ne peut pas être dans le futur (au-delà d'aujourd'hui) ; quantité entière ≥ 1. */
export function validateOrder(f, today = new Date().toISOString().slice(0, 10)) {
  const errors = {};
  const date = String(f.date ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || isNaN(new Date(date + "T12:00:00"))) errors.date = "Date obligatoire.";
  else if (date > today) errors.date = "La date ne peut pas être dans le futur.";
  const qty = parseNumber(f.qty);
  if (qty === null || qty <= 0 || !Number.isInteger(qty)) errors.qty = "Quantité : un nombre entier d'au moins 1.";
  const unitPrice = parseNumber(f.unitPrice);
  if (unitPrice === null) errors.unitPrice = "Prix unitaire obligatoire (ex. 18,50).";
  const supplier = String(f.supplier ?? "").trim(), orderNumber = String(f.orderNumber ?? "").trim();
  if (supplier.length > MAX_TEXT || orderNumber.length > MAX_TEXT) errors.supplier = "Texte trop long.";
  const value = { date, qty, unitPrice: unitPrice === null ? null : round2(unitPrice), supplier, orderNumber };
  return { ok: !Object.keys(errors).length, errors, value };
}

/** Montant d'une ligne = quantité × prix unitaire (arrondi au centime). */
export const orderTotal = (o) => round2(o.qty * o.unitPrice);

/** Lignes triées de la plus récente à la plus ancienne (à date égale, la dernière saisie d'abord). */
export const sortedOrders = (orders = []) => [...orders].sort((a, b) => (b.date || "").localeCompare(a.date || "") || (b.createdAt || "").localeCompare(a.createdAt || ""));

/** Résumé d'un article : dernière commande, quantité totale, montant dépensé, prix moyen payé (pondéré par les quantités), dernier prix payé. Sans commande : tout reste absent. */
export function summarize(orders = []) {
  if (!orders.length) return { count: 0, lastDate: null, totalQty: 0, totalSpent: null, avgPrice: null, lastPrice: null };
  const s = sortedOrders(orders), totalQty = orders.reduce((a, o) => a + o.qty, 0), totalSpent = round2(orders.reduce((a, o) => a + orderTotal(o), 0));
  return { count: orders.length, lastDate: s[0].date, totalQty, totalSpent, avgPrice: totalQty ? round2(totalSpent / totalQty) : null, lastPrice: s[0].unitPrice };
}

const norm = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
/** Recherche (nom, référence, fournisseur — sans tenir compte des accents ni de la casse), filtre par catégorie, tri. */
export function filterItems(items, { q = "", category = "", sort = "nom" } = {}) {
  const words = norm(q).split(/\s+/).filter(Boolean);
  let out = items.filter((it) => (!category || it.category === category) && words.every((w) => norm(`${it.name} ${it.reference} ${it.supplier}`).includes(w)));
  const last = (it) => summarize(it.orders).lastDate || "";
  if (sort === "prix") out = out.sort((a, b) => (a.unitPrice ?? Infinity) - (b.unitPrice ?? Infinity) || norm(a.name).localeCompare(norm(b.name)));   // sans prix : en dernier
  else if (sort === "commande") out = out.sort((a, b) => last(b).localeCompare(last(a)) || norm(a.name).localeCompare(norm(b.name)));
  else out = out.sort((a, b) => norm(a.name).localeCompare(norm(b.name), "fr"));
  return out;
}

/** Historique global : toutes les commandes de tous les articles, de la plus récente à la plus ancienne, avec le total de la période affichée. from/to : "AAAA-MM-JJ" inclus, facultatifs. */
export function globalHistory(items, { from = "", to = "" } = {}) {
  const rows = [];
  for (const it of items) for (const o of it.orders || []) {
    if ((from && o.date < from) || (to && o.date > to)) continue;
    rows.push({ itemId: it.id, name: it.name, reference: it.reference, orderId: o.id, date: o.date, qty: o.qty, unitPrice: o.unitPrice, total: orderTotal(o), supplier: o.supplier || it.supplier || "", orderNumber: o.orderNumber || "", createdAt: o.createdAt || "" });
  }
  rows.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  return { rows, total: round2(rows.reduce((a, r) => a + r.total, 0)) };
}

/** Identifiant court pour une ligne d'historique. */
export const newOrderId = () => `o${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
