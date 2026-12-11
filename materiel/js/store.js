// Accès Firestore de la rubrique Matériel (collection « materiel », une fiche par article ; l'historique de commande est dans la fiche).
// Lecture et écriture : comptes actifs ; suppression d'un article : administrateur (règles Firestore, voir firestore.rules).
import { collection, doc, addDoc, updateDoc, deleteDoc, onSnapshot, query, limit, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { db } from "../../firebase-init.js";
import { currentUser } from "../../auth.js";

export const can = { write: () => !!currentUser, admin: () => currentUser?.role === "admin" };

/** Message lisible pour une erreur Firestore. */
export function explain(err) {
  const code = err?.code || "";
  if (code.includes("permission-denied")) return "Action non autorisée pour ce compte (ou règles Firestore pas encore à jour).";
  if (code.includes("unavailable")) return "Serveur injoignable : vérifiez la connexion et réessayez.";
  return err?.message || String(err);
}

export function watchMateriel(cb, onError) {
  return onSnapshot(query(collection(db, "materiel"), limit(1000)), (s) => cb(s.docs.map((d) => ({ id: d.id, orders: [], ...d.data() }))), onError);
}
export async function addMaterielItem(value, orders = []) {
  const ref = await addDoc(collection(db, "materiel"), { ...value, orders, createdAt: serverTimestamp(), updatedAt: serverTimestamp(), createdBy: currentUser.uid });
  return ref.id;
}
export async function updateMaterielItem(id, value) { await updateDoc(doc(db, "materiel", id), { ...value, updatedAt: serverTimestamp() }); }
export async function saveMaterielOrders(id, orders) { await updateDoc(doc(db, "materiel", id), { orders, updatedAt: serverTimestamp() }); }
export async function deleteMaterielItem(item) { await deleteDoc(doc(db, "materiel", item.id)); }
