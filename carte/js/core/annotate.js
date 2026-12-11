// Liens d'accès à un point GPS dans Google : Street View (panorama) et Maps (carte). Simples liens (nouvel onglet) : ni clé, ni coût, aucune image récupérée.
const c = (v) => Number(v).toFixed(6);
export const streetViewUrl = (lat, lon) => `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${c(lat)},${c(lon)}`;
export const mapsUrl = (lat, lon) => `https://www.google.com/maps/search/?api=1&query=${c(lat)},${c(lon)}`;
