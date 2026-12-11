// Lecture stricte des nombres issus de listings (décimale française, unités tolérées).
// Une valeur absente reste absente (null), jamais 0. Les valeurs sont gardées en TEXTE décimal exact
// (pas de flottant) pour que « strictement supérieur au seuil » ne dépende d'aucun arrondi.
const BLANK = new Set(["", "-", "–", "—", "n/a", "na", "nc", "n.c.", "null", "none", "nan"]);
const UNIT = /\s*(?:ω|Ω|ohms?)\s*$/i;
const PLAIN = /^[+-]?\d+(?:[.,]\d+)?$/;
const FR_THOUSANDS = /^[+-]?\d{1,3}(?:\.\d{3})+,\d+$/;
const EN_THOUSANDS = /^[+-]?\d{1,3}(?:,\d{3})+\.\d+$/;

export function isBlank(raw) {
  if (raw === null || raw === undefined) return true;
  if (typeof raw === "number" && Number.isNaN(raw)) return true;
  return typeof raw === "string" && BLANK.has(raw.trim().toLowerCase());
}

/** Retourne { value, error } ; value = texte décimal canonique ("30.1", "-3"), ou null. {null,null} = absent ; {null,msg} = illisible. */
export function parseDecimal(raw) {
  if (isBlank(raw)) return { value: null, error: null };
  if (typeof raw === "boolean") return { value: null, error: `valeur booléenne inattendue : ${raw}` };
  if (typeof raw === "number") {
    if (!Number.isFinite(raw)) return { value: null, error: `nombre illisible : ${raw}` };
    return { value: canonical(String(raw)), error: null };   // 1e-7 etc. : voir canonical
  }
  let text = String(raw).replace(/[  ]/g, " ").trim().replace(UNIT, "").trim();
  text = text.replace(/(?<=\d)\s+(?=\d{3}\b)/g, "");
  if (FR_THOUSANDS.test(text)) text = text.replace(/\./g, "").replace(",", ".");
  else if (EN_THOUSANDS.test(text)) text = text.replace(/,/g, "");
  else if (PLAIN.test(text)) text = text.replace(",", ".");
  else return { value: null, error: `valeur non numérique : « ${String(raw).trim()} »` };
  return { value: canonical(text), error: null };
}

function canonical(t) {
  if (/e/i.test(t)) {   // notation scientifique d'un flottant : conversion exacte via toFixed borné
    const n = Number(t); return n.toFixed(12).replace(/0+$/, "").replace(/\.$/, "");
  }
  return t.replace(/^\+/, "");
}

/** Compare deux décimaux textuels : -1, 0 ou 1. */
export function cmpDecimal(a, b) {
  const split = (s) => { const neg = s.startsWith("-"); const [i, f = ""] = s.replace(/^[+-]/, "").split("."); return { neg, i: i.replace(/^0+(?=\d)/, ""), f: f.replace(/0+$/, "") }; };
  const x = split(a), y = split(b);
  const zero = (v) => v.i === "0" && v.f === "";
  if (zero(x) && zero(y)) return 0;
  const sx = zero(x) ? 0 : x.neg ? -1 : 1, sy = zero(y) ? 0 : y.neg ? -1 : 1;
  if (sx !== sy) return sx < sy ? -1 : 1;
  let m = 0;
  if (x.i.length !== y.i.length) m = x.i.length < y.i.length ? -1 : 1;
  else if (x.i !== y.i) m = x.i < y.i ? -1 : 1;
  else { const n = Math.max(x.f.length, y.f.length); const fx = x.f.padEnd(n, "0"), fy = y.f.padEnd(n, "0"); m = fx === fy ? 0 : fx < fy ? -1 : 1; }
  return sx < 0 ? -m : m;
}
