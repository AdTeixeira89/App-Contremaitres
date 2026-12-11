// Rubrique « Matériel » : pièces commandées régulièrement (photo, référence, fournisseur, lien de commande, prix) + historique de commande.
// Lecture et modification : tous les comptes actifs ; suppression d'un article : administrateur seulement. Aucune commande n'est passée par l'application :
// le bouton « Commander » ouvre simplement la page du produit dans un nouvel onglet.
import { watchMateriel, addMaterielItem, updateMaterielItem, saveMaterielOrders, deleteMaterielItem, can, explain } from "../store.js";
import { processImage } from "../image-process.js";
import { CATEGORIES, SORTS, categoryLabel, validateItem, validateOrder, orderTotal, sortedOrders, summarize, filterItems, globalHistory, fmtEuro, newOrderId } from "../core/materiel.js";
import { h, icon, button, card, field, input, select, textarea, notice, emptyState, table, modal, confirmDialog, toast, fmtDate, debounce, clear } from "../ui.js";

const today = () => new Date().toISOString().slice(0, 10);
const MAX_PHOTO_CHARS = 300000;   // la photo est stockée dans la fiche (JPEG réduit, EXIF retiré) : reste très en dessous de la limite d'un document

/** Photo de l'article : image envoyée (stockée dans la fiche) ou lien d'image. Repli propre si l'image ne charge pas. */
function thumb(it, cls = "mt-photo") {
  const src = it.photo || it.photoUrl, ph = () => h("div", { class: `${cls} none`, "aria-hidden": "true" }, icon("image", 28));
  if (!src) return ph();
  const img = h("img", { class: cls, src, alt: `Photo : ${it.name}`, loading: "lazy", referrerpolicy: "no-referrer" });
  img.addEventListener("error", () => img.replaceWith(ph()));
  return img;
}
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* repli : sélection temporaire (navigateurs sans accès au presse-papiers) */ }
  const t = h("textarea", { value: text, style: { position: "fixed", opacity: 0 } }); document.body.append(t); t.select();
  let ok = false; try { ok = document.execCommand("copy"); } catch { ok = false; }
  t.remove(); return ok;
}
const blobToDataUrl = (blob) => new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => ko(new Error("Lecture de l'image impossible.")); r.readAsDataURL(blob); });

export async function render() {
  const S = { items: [], q: "", category: "", sort: "nom", from: "", to: "", ready: false };
  const writable = can.write();
  const listBox = h("div", { class: "stack" }), histBox = h("div", { class: "stack" }), chipsBox = h("div", { class: "mt-chips", role: "group", "aria-label": "Catégories" });
  const errBox = h("div", {});
  let unsub;

  // ---------- fiche article (ajout / modification) ----------
  function itemForm(it = null, { duplicate = false } = {}) {
    const v = it || {};
    let photo = it?.photo || null;
    const f = {
      name: input({ value: v.name || "", maxLength: 300, required: true, autocomplete: "off" }), reference: input({ value: v.reference || "", maxLength: 300, autocomplete: "off" }),
      supplier: input({ value: v.supplier || "", maxLength: 300, placeholder: "Ex. ManoMano.fr" }), url: input({ value: v.url || "", type: "text", inputmode: "url", placeholder: "https://www.site.fr/produit" }),
      unitPrice: input({ value: v.unitPrice ?? "", inputmode: "decimal", placeholder: "Ex. 18,50" }), category: select(CATEGORIES, v.category || "electrique"),
      notes: textarea({ value: v.notes || "", maxLength: 2000, placeholder: "Taille, variante, couleur, remarque…" }), photoUrl: input({ value: v.photoUrl || "", type: "text", inputmode: "url", placeholder: "https://…/photo.jpg" }),
    };
    const err = (k) => h("small", { class: "mt-err", dataset: { err: k }, role: "alert" });
    const prev = h("div", { class: "mt-prev" });
    const paintPrev = () => { clear(prev); const src = photo || f.photoUrl.value.trim(); if (src) prev.append(thumb({ name: f.name.value || "Aperçu", photo, photoUrl: f.photoUrl.value.trim() }, "mt-photo small")); };
    const file = h("input", { type: "file", accept: "image/jpeg,image/png,image/webp", "aria-label": "Envoyer une photo", onChange: async () => {
      const fl = file.files[0]; if (!fl) return;
      try {
        const r = await processImage(fl, { maxFull: 600, maxPreview: 600 });
        const url = await blobToDataUrl(new Blob([r.preview], { type: "image/jpeg" }));
        if (url.length > MAX_PHOTO_CHARS) throw new Error("Photo trop lourde même réduite : choisir une autre image ou un lien.");
        photo = url; paintPrev();
      } catch (e) { toast(e.message, "red"); file.value = ""; }
    } });
    f.photoUrl.addEventListener("input", paintPrev); paintPrev();
    const body = h("div", { class: "stack" },
      field("Nom de la pièce *", f.name), err("name"), h("div", { class: "grid two" }, field("Référence exacte", f.reference), field("Fournisseur / site", f.supplier)),
      field("Lien direct vers le produit", f.url), err("url"),
      h("div", { class: "grid two" }, field("Prix unitaire payé (€)", f.unitPrice), field("Catégorie", f.category)), err("unitPrice"),
      field("Notes", f.notes), err("notes"),
      h("div", { class: "stack" }, h("strong", {}, "Photo"), prev,
        h("div", { class: "row" }, file, button({ label: "Retirer la photo", small: true, onClick: () => { photo = null; file.value = ""; f.photoUrl.value = ""; paintPrev(); } })),
        field("…ou lien vers une image", f.photoUrl), err("photoUrl")));
    const m = modal({ title: duplicate ? "Dupliquer l'article" : it ? "Modifier l'article" : "Ajouter un article", size: "wide", body, actions: [
      button({ label: "Annuler", onClick: () => m.close() }),
      button({ label: "Enregistrer", icon: "save", variant: "primary", onClick: async (e) => {
        const res = validateItem({ ...Object.fromEntries(Object.entries(f).map(([k, c]) => [k, c.value])), photo });
        body.querySelectorAll("[data-err]").forEach((n) => { n.textContent = res.errors[n.dataset.err] || ""; });
        if (!res.ok) { toast("Corriger les champs signalés.", "red"); return; }
        const btn = e.currentTarget; btn.disabled = true;
        try {
          if (it && !duplicate) await updateMaterielItem(it.id, res.value); else await addMaterielItem(res.value);
          m.close(); toast(it && !duplicate ? "Article modifié." : "Article ajouté.", "green");
        } catch (er) { toast(explain(er), "red"); btn.disabled = false; }
      } })] });
  }

  // ---------- historique d'un article ----------
  function history(itemId) {
    const find = () => S.items.find((x) => x.id === itemId);
    const box = h("div", { class: "stack" });
    const paint = () => {
      const it = find(); if (!it) { m.close(); return; }
      const s = summarize(it.orders), rows = sortedOrders(it.orders), stat = (l, val) => h("div", { class: "mt-stat" }, h("small", {}, l), h("strong", {}, val));
      clear(box).append(
        h("div", { class: "row mt-head" }, thumb(it, "mt-photo small"), h("div", {}, h("strong", {}, it.name), h("div", { class: "small faint" }, it.reference ? `Réf. : ${it.reference}` : "Sans référence"))),
        h("div", { class: "mt-stats" }, stat("Dernière commande", s.lastDate ? fmtDate(s.lastDate) : "—"), stat("Quantité totale", s.count ? String(s.totalQty) : "—"), stat("Montant dépensé", fmtEuro(s.totalSpent)), stat("Prix unitaire moyen", fmtEuro(s.avgPrice)), stat("Dernier prix unitaire", fmtEuro(s.lastPrice))),
        writable ? h("div", {}, button({ label: "Ajouter une commande", icon: "plus", variant: "primary", onClick: () => orderForm(it) })) : null,
        rows.length ? table({ columns: [
          { label: "Date", render: (o) => fmtDate(o.date) }, { label: "Qté", num: true, render: (o) => String(o.qty) }, { label: "Prix unitaire", num: true, render: (o) => fmtEuro(o.unitPrice) },
          { label: "Montant", num: true, render: (o) => h("strong", {}, fmtEuro(orderTotal(o))) }, { label: "Fournisseur", hideSm: true, render: (o) => o.supplier || "—" }, { label: "N° de commande", hideSm: true, render: (o) => o.orderNumber || "—" },
          ...(writable ? [{ label: "", render: (o) => h("div", { class: "row", style: { gap: "4px", flexWrap: "nowrap" } },
            button({ icon: "edit", title: "Modifier la ligne", small: true, variant: "ghost", onClick: () => orderForm(it, o) }),
            button({ icon: "trash", title: "Supprimer la ligne", small: true, variant: "ghost", onClick: () => removeOrder(it, o) })) }] : [])], rows })
          : emptyState({ icon: "clock", title: "Aucune commande enregistrée", text: writable ? "Ajoutez votre première commande pour suivre les prix et les quantités." : "" }));
    };
    const m = modal({ title: "Historique de commande", size: "wide", body: box, onClose: () => { historyOpen = null; } });
    historyOpen = paint; paint();
  }
  let historyOpen = null;

  function orderForm(it, o = null) {
    const f = { date: input({ type: "date", value: o?.date || today(), max: today() }), qty: input({ value: o?.qty ?? 1, inputmode: "numeric" }), unitPrice: input({ value: o?.unitPrice ?? it.unitPrice ?? "", inputmode: "decimal", placeholder: "Ex. 18,50" }),
      supplier: input({ value: o?.supplier ?? it.supplier ?? "", maxLength: 300 }), orderNumber: input({ value: o?.orderNumber || "", maxLength: 300 }) };
    const total = h("strong", {}), err = (k) => h("small", { class: "mt-err", dataset: { err: k }, role: "alert" });
    const upd = () => { const r = validateOrder(Object.fromEntries(Object.entries(f).map(([k, c]) => [k, c.value]))); total.textContent = r.value.unitPrice !== null && r.value.qty !== null && !r.errors.qty && !r.errors.unitPrice ? fmtEuro(orderTotal(r.value)) : "—"; };
    Object.values(f).forEach((c) => c.addEventListener("input", upd)); upd();
    const body = h("div", { class: "stack" }, h("div", { class: "grid two" }, field("Date de commande *", f.date), field("Quantité *", f.qty)), err("date"), err("qty"),
      field("Prix unitaire payé ce jour-là (€) *", f.unitPrice), err("unitPrice"), h("div", {}, "Montant total : ", total),
      h("div", { class: "grid two" }, field("Fournisseur / site", f.supplier), field("N° de commande (facultatif)", f.orderNumber)));
    const m = modal({ title: o ? "Modifier la commande" : "Ajouter une commande", body, actions: [button({ label: "Annuler", onClick: () => m.close() }),
      button({ label: "Enregistrer", icon: "save", variant: "primary", onClick: async (e) => {
        const res = validateOrder(Object.fromEntries(Object.entries(f).map(([k, c]) => [k, c.value])));
        body.querySelectorAll("[data-err]").forEach((n) => { n.textContent = res.errors[n.dataset.err] || ""; });
        if (!res.ok) return;
        const btn = e.currentTarget; btn.disabled = true;
        try {
          const cur = S.items.find((x) => x.id === it.id)?.orders || [];
          const next = o ? cur.map((x) => (x.id === o.id ? { ...x, ...res.value } : x)) : [...cur, { id: newOrderId(), ...res.value, createdAt: new Date().toISOString() }];
          await saveMaterielOrders(it.id, next, o ? "materiel_commande_modif" : "materiel_commande_ajout"); m.close(); toast("Historique enregistré.", "green");
        } catch (er) { toast(explain(er), "red"); btn.disabled = false; }
      } })] });
  }
  async function removeOrder(it, o) {
    if (!(await confirmDialog({ title: "Supprimer cette ligne ?", message: `Commande du ${fmtDate(o.date)} (${o.qty} × ${fmtEuro(o.unitPrice)}). Cette action est définitive.`, confirmLabel: "Supprimer", danger: true }))) return;
    try { await saveMaterielOrders(it.id, (S.items.find((x) => x.id === it.id)?.orders || []).filter((x) => x.id !== o.id), "materiel_commande_suppr"); toast("Ligne supprimée.", "green"); } catch (er) { toast(explain(er), "red"); }
  }
  async function removeItem(it) {
    if (!(await confirmDialog({ title: "Supprimer cet article ?", message: `« ${it.name} » et tout son historique de commande (${(it.orders || []).length} ligne(s)) seront supprimés. Cette action est définitive.`, confirmLabel: "Supprimer", danger: true }))) return;
    try { await deleteMaterielItem(it); toast("Article supprimé.", "green"); } catch (er) { toast(explain(er), "red"); }
  }
  const duplicate = (it) => itemForm({ ...it, name: `${it.name} (copie)` }, { duplicate: true });   // la copie ne reprend pas l'historique

  // ---------- affichage ----------
  function itemCard(it) {
    const s = summarize(it.orders);
    return h("article", { class: "mt-card", dataset: { id: it.id } }, thumb(it),
      h("div", { class: "mt-body" },
        h("h3", {}, it.name), h("span", { class: "badge" }, categoryLabel(it.category)),
        h("div", { class: "small" }, it.reference ? ["Réf. : ", h("strong", {}, it.reference)] : h("span", { class: "faint" }, "Sans référence")),
        h("div", { class: "small" }, it.supplier ? `Fournisseur : ${it.supplier}` : h("span", { class: "faint" }, "Fournisseur non renseigné")),
        h("div", { class: "mt-price" }, "Prix unitaire : ", h("strong", {}, fmtEuro(it.unitPrice))),
        h("div", { class: "small faint" }, s.lastDate ? `Dernière commande : ${fmtDate(s.lastDate)}` : "Jamais commandé"),
        it.notes ? h("div", { class: "small faint mt-notes" }, it.notes) : null,
        h("div", { class: "row mt-actions" },
          it.url ? h("a", { class: "btn primary", href: it.url, target: "_blank", rel: "noopener noreferrer" }, icon("ext", 16), h("span", { class: "lbl" }, "Commander")) : h("span", { class: "btn", "aria-disabled": "true", title: "Aucun lien enregistré pour cet article", style: { opacity: .5 } }, icon("ext", 16), h("span", { class: "lbl" }, "Commander")),
          button({ label: "Copier la référence", icon: "copy", disabled: !it.reference, onClick: async () => toast((await copyText(it.reference)) ? `Référence copiée : ${it.reference}` : "Copie impossible : sélectionnez la référence à la main.", "green") }),
          button({ label: "Historique", icon: "clock", onClick: () => history(it.id) }),
          writable ? [button({ icon: "edit", title: "Modifier", variant: "ghost", onClick: () => itemForm(it) }), button({ icon: "copy", title: "Dupliquer", variant: "ghost", onClick: () => duplicate(it) }), can.admin() ? button({ icon: "trash", title: "Supprimer", variant: "ghost", onClick: () => removeItem(it) }) : null] : null)));
  }
  function paintChips() {
    clear(chipsBox).append(...[["", "Tous"], ...CATEGORIES].map(([k, l]) => h("button", { type: "button", class: `mt-chip ${S.category === k ? "on" : ""}`, "aria-pressed": String(S.category === k), onClick: () => { S.category = k; paintChips(); paintList(); } }, l)));
  }
  function paintList() {
    if (!S.items.length) { clear(listBox).append(emptyState({ icon: "box", title: "Aucun article", text: "Enregistrez les pièces que vous commandez régulièrement pour les retrouver en un clic.", action: writable ? button({ label: "Ajouter mon premier article", icon: "plus", variant: "primary", onClick: () => itemForm() }) : null })); return; }
    const rows = filterItems(S.items, S);
    clear(listBox).append(...(rows.length ? rows.map(itemCard) : [emptyState({ icon: "search", title: "Aucun article trouvé", text: "Modifiez la recherche ou le filtre de catégorie." })]));
  }
  function paintHistory() {
    const g = globalHistory(S.items, S), p = (k) => input({ type: "date", value: S[k], "aria-label": k === "from" ? "Du" : "Au", onChange: (e) => { S[k] = e.target.value; paintHistory(); } });
    clear(histBox).append(
      h("div", { class: "row" }, field("Du", p("from")), field("Au", p("to")), S.from || S.to ? button({ label: "Toute la période", small: true, onClick: () => { S.from = S.to = ""; paintHistory(); } }) : null),
      g.rows.length ? table({ columns: [{ label: "Date", render: (r) => fmtDate(r.date) }, { label: "Article", render: (r) => h("div", {}, r.name, r.reference ? h("div", { class: "small faint" }, r.reference) : null) },
        { label: "Qté", num: true, render: (r) => String(r.qty) }, { label: "P. unitaire", num: true, render: (r) => fmtEuro(r.unitPrice) }, { label: "Montant", num: true, render: (r) => fmtEuro(r.total) }], rows: g.rows, onRowClick: (r) => history(r.itemId) })
        : emptyState({ icon: "clock", title: "Aucune commande", text: S.from || S.to ? "Aucune commande sur cette période." : "L'historique apparaît dès qu'une commande est enregistrée." }),
      h("div", { class: "mt-total" }, h("span", {}, `Total commandes (${g.rows.length})`), h("strong", {}, fmtEuro(g.total))));
  }
  const paintAll = () => { paintList(); paintHistory(); historyOpen?.(); };

  const q = input({ type: "search", placeholder: "Rechercher un nom, une référence, un fournisseur…", "aria-label": "Rechercher dans le matériel", onInput: debounce(() => { S.q = q.value; paintList(); }, 150) });
  const sort = select(SORTS, "nom", { "aria-label": "Trier par", onChange: () => { S.sort = sort.value; paintList(); } });
  paintChips();
  clear(listBox).append(h("div", { class: "skel big" }));
  unsub = watchMateriel((items) => { S.items = items; S.ready = true; clear(errBox); paintAll(); }, (e) => { clear(errBox).append(notice(`Lecture impossible : ${explain(e)}`, "red", "alert")); });

  const node = h("div", { class: "stack" },
    h("div", { class: "page-head" }, h("h1", {}, "Matériel")),
    h("div", { class: "row mt-bar" }, h("div", { class: "grow" }, q), writable ? button({ label: "Ajouter un article", icon: "plus", variant: "primary", onClick: () => itemForm() }) : null),
    errBox, chipsBox, h("div", { class: "row" }, field("Trier par", sort)),
    h("div", { class: "mt-layout" }, listBox, card("Historique global", histBox, { id: "mt-global" })),
    writable ? null : notice("Compte en lecture seule.", "", "info"));
  return { node, title: "Matériel", destroy: () => unsub?.() };
}
