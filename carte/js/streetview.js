// Boutons d'accès à un point : Street View (panorama) et Maps (carte), dans un nouvel onglet. Rien n'est récupéré ni enregistré par l'application.
import { streetViewUrl, mapsUrl } from "./core/annotate.js";
import { h, button } from "./ui.js";

/** point : { lat, lon }. Les paramètres suivants sont conservés pour compatibilité avec les appels existants. */
export function streetViewButtons(iv, point) {
  const open = (url) => () => window.open(url, "_blank", "noopener");
  return h("div", { class: "row", style: { gap: "6px", flexWrap: "wrap" } },
    button({ label: "Street View", icon: "map", small: true, title: "Ouvre Street View à cet endroit dans un nouvel onglet (si une vue existe)", onClick: open(streetViewUrl(point.lat, point.lon)) }),
    button({ label: "Maps", icon: "pin", small: true, title: "Ouvre Google Maps aux coordonnées de ce point dans un nouvel onglet", onClick: open(mapsUrl(point.lat, point.lon)) }));
}
