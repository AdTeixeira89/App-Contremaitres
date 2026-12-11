// Chargement à la demande de pdf-lib + police DejaVu (accents) pour le PDF de la carte, et téléchargement d'un fichier.
// Les chemins sont relatifs à ce fichier (le site peut être servi depuis n'importe quel dossier).
const here = (p) => new URL(p, import.meta.url).href;

export async function loadLibs() {
  const [libs, reg, bold] = await Promise.all([import(here("../vendor/letters-libs.js")), fetch(here("../vendor/fonts/DejaVuSans.ttf")).then((r) => r.arrayBuffer()), fetch(here("../vendor/fonts/DejaVuSans-Bold.ttf")).then((r) => r.arrayBuffer())]);
  return { libs, fonts: { regular: new Uint8Array(reg), bold: new Uint8Array(bold) } };
}

export function download(bytes, filename, mime) {
  const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
  const a = Object.assign(document.createElement("a"), { href: url, download: filename }); document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
