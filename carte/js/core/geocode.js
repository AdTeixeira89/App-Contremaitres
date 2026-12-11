// Adresse la plus proche d'un point GPS : géocodage inverse de la Géoplateforme IGN (Base Adresse Nationale), public, sans clé.
export const REVERSE_URL = "https://data.geopf.fr/geocodage/reverse/";

/** Retourne jusqu'à `limit` adresses, de la plus proche à la plus éloignée : [{ label, number, street, postcode, city, distanceM }]. Lève une Error au message affichable si le service ne répond pas. */
export async function reverseGeocode(lat, lon, { fetchFn = fetch, limit = 3, url = REVERSE_URL } = {}) {
  if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) throw new Error("coordonnées hors limites");
  let resp;
  try { resp = await fetchFn(`${url}?lon=${lon}&lat=${lat}&index=address&limit=${limit}`); } catch { throw new Error("Service d'adresses IGN injoignable"); }
  if (!resp.ok) throw new Error(`Service d'adresses IGN : réponse HTTP ${resp.status}`);
  let data; try { data = await resp.json(); if (!Array.isArray(data.features)) throw 0; } catch { throw new Error("Service d'adresses IGN : réponse inattendue"); }
  return data.features.map((f) => f.properties || {}).filter((p) => p.label).map((p) => ({ label: p.label, number: p.housenumber || null, street: p.street || null, postcode: p.postcode || null, city: p.city || null, distanceM: Number.isFinite(p.distance) ? Math.round(p.distance) : null }))
    .sort((a, b) => (a.distanceM ?? 1e9) - (b.distanceM ?? 1e9));
}

export const SEARCH_URL = "https://data.geopf.fr/geocodage/search/";

/** Recherche d'une adresse (géocodage direct IGN, public, sans clé). Retourne jusqu'à `limit` candidats [{ label, lat, lon, score }] ; lève une Error au message affichable. */
export async function searchAddress(text, { fetchFn = fetch, limit = 5, url = SEARCH_URL } = {}) {
  const q = String(text ?? "").trim();
  if (q.length < 3) throw new Error("Saisir au moins 3 caractères pour l'adresse");
  let resp;
  try { resp = await fetchFn(`${url}?q=${encodeURIComponent(q)}&limit=${limit}`); } catch { throw new Error("Service d'adresses IGN injoignable"); }
  if (!resp.ok) throw new Error(`Service d'adresses IGN : réponse HTTP ${resp.status}`);
  let data; try { data = await resp.json(); if (!Array.isArray(data.features)) throw 0; } catch { throw new Error("Service d'adresses IGN : réponse inattendue"); }
  return data.features.map((f) => ({ label: f.properties?.label, lon: Number(f.geometry?.coordinates?.[0]), lat: Number(f.geometry?.coordinates?.[1]), score: f.properties?.score ?? null }))
    .filter((c) => c.label && Math.abs(c.lat) <= 90 && Math.abs(c.lon) <= 180);
}
