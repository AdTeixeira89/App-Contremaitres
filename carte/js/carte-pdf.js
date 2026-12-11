// PDF de la « Carte réseau » : image affichée (fond + réseau + poche) et, le cas échéant, la liste des postes de la poche.
// Bibliothèques injectées (libs, fonts) comme pour les courriers : chargées par loadLibs() dans le navigateur, importées directement dans les tests.
const A4 = [595.28, 841.89], M = 40, GREY = [0.45, 0.47, 0.5];

/** image : { jpeg|png: Uint8Array, width, height } ; lines : lignes de texte sous l'image ; heading : titre. Retourne les octets du PDF. */
export async function buildCartePdf({ heading, subtitle, image, verdict = null, rows = [], notes = [], generatedAt = new Date() }, { libs, fonts }) {
  const { PDFDocument, rgb, fontkit } = libs;
  const pdf = await PDFDocument.create(); pdf.registerFontkit(fontkit); pdf.setTitle(heading); pdf.setAuthor("App CM");
  const reg = await pdf.embedFont(fonts.regular, { subset: true }), bold = await pdf.embedFont(fonts.bold, { subset: true });
  let page, y; const W = A4[0] - 2 * M;
  const stamp = `Généré par App CM le ${generatedAt.toISOString().slice(0, 10).split("-").reverse().join("/")} — données ouvertes Enedis et IGN, positions indicatives : ne remplace pas la DT-DICT.`;
  const newPage = () => { page = pdf.addPage(A4); y = A4[1] - M; page.drawText(stamp, { x: M, y: 22, size: 7, font: reg, color: rgb(...GREY) }); };
  const wrap = (t, font, size, width) => { const out = []; for (const para of String(t).split("\n")) { let line = ""; for (const w of para.split(/\s+/).filter(Boolean)) { const c = line ? `${line} ${w}` : w; if (font.widthOfTextAtSize(c, size) <= width || !line) line = c; else { out.push(line); line = w; } } out.push(line); } return out; };
  const text = (t, { font = reg, size = 10, gap = 4, color = rgb(0, 0, 0), x = M, width = W } = {}) => { for (const l of wrap(t, font, size, width)) { if (y - size * 1.4 < 40) newPage(); page.drawText(l, { x, y: y - size, size, font, color }); y -= size * 1.4; } y -= gap; };
  newPage();
  text(heading, { font: bold, size: 16, gap: 2 }); if (subtitle) text(subtitle, { size: 9.5, gap: 8, color: rgb(...GREY) });
  const img = image.jpeg ? await pdf.embedJpg(image.jpeg) : await pdf.embedPng(image.png), hh = (W * image.height) / image.width;
  if (y - hh < 40) newPage();
  page.drawImage(img, { x: M, y: y - hh, width: W, height: hh }); page.drawRectangle({ x: M, y: y - hh, width: W, height: hh, borderColor: rgb(0.8, 0.82, 0.85), borderWidth: 0.6 }); y -= hh + 12;
  if (verdict) text(verdict.text, { font: bold, size: 11, gap: 6, color: verdict.ok ? rgb(0.09, 0.64, 0.29) : rgb(0.86, 0.15, 0.15) });
  for (const r of rows) text(r, { size: 9.5, gap: 2 });
  if (notes.length) { y -= 4; for (const n of notes) text(n, { size: 8.5, gap: 2, color: rgb(...GREY) }); }
  return pdf.save();
}
