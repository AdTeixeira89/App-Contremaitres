// Réduction des photos avant envoi (navigateur) : image « complète » ≤ 1600 px et aperçu ≤ 800 px, en JPEG. Réduit le poids (photos de téléphone de 5 à 10 Mo)
// et retire les métadonnées EXIF (dont la position GPS de la photo) : l'image est redessinée.
const fitSize = (w, h, max) => { const k = Math.min(1, max / Math.max(w, h)); return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))]; };

const toBytes = (canvas, q) => new Promise((ok, ko) => canvas.toBlob((b) => (b ? ok(b) : ko(new Error("Encodage de l'image impossible."))), "image/jpeg", q));

export async function processImage(file, { maxFull = 1600, maxPreview = 800, doc = document } = {}) {
  let bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: "from-image" }); } catch { throw new Error(`Image illisible : ${file.name}`); }
  const draw = async (max, q) => { const [w, h] = fitSize(bmp.width, bmp.height, max), c = doc.createElement("canvas"); c.width = w; c.height = h; const ctx = c.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, h); ctx.drawImage(bmp, 0, 0, w, h); return { blob: await toBytes(c, q), width: w, height: h }; };
  const full = await draw(maxFull, 0.85), prev = await draw(maxPreview, 0.72);
  bmp.close?.();
  return { full: full.blob, width: full.width, height: full.height, preview: new Uint8Array(await prev.blob.arrayBuffer()) };
}
