/**
 * Marca MERIDIAN — geometria, într-un singur loc.
 *
 * O folosesc componenta React (`components/site/mark.tsx`), imaginile
 * Open Graph (`app/og.png/route.tsx`) și scriptul de iconuri
 * (`scripts/brand-icons.mjs`). E `.mjs`, nu `.ts`, ca scriptul de Node
 * s-o poată importa direct.
 *
 * Trei variante păstrate (fișierele lor sunt în `public/brand/variante/`):
 *   glob  — ACTIVĂ. Inel deschis la poli, în degrade de la albastru la
 *           culoarea textului; săgeata are brațele curbe, ca meridianele.
 *   egal  — inel și săgeată de aceeași grosime, totul într-o culoare.
 *   vechi — marca de dinainte, redesenată după `meridian-logo.jpeg`.
 *
 * Schimbi `ACTIVE_MARK` și se schimbă marca pe tot site-ul; iconurile se
 * refac cu `node scripts/brand-icons.mjs`.
 *
 * Coordonate (glob, egal): centrul inelului în 0,0, raza exterioară 500.
 * Săgeata e centrată optic, nu geometric: centrul de greutate al
 * triunghiului pe care îl formează cade în centrul inelului. Centrată
 * după margini, părea mutată spre dreapta, pentru că vârfurile brațelor
 * ajung aproape de inel iar în stânga rămâne gol. Logo-ul original o
 * ține în același loc.
 */

export const ACTIVE_MARK = "glob";
export const MARK_VARIANTS = ["glob", "egal", "vechi"];
export const BRAND_BLUE = "#4C7DFF";

const R = 500;
const HALF = (36.8 * Math.PI) / 180; // jumătatea deschiderii săgeții
const f = (n) => Math.round(n * 100) / 100;

/** Grosimea săgeții și (implicit) a inelului. */
export const STROKE = 80;

/** Inelul: două jumătăți cu tăieturi verticale la 12 și la 6. */
export function ringPath(t = STROKE, gap = 80) {
  const ri = R - t;
  const h = gap / 2;
  const yo = f(Math.sqrt(R * R - h * h));
  const yi = f(Math.sqrt(ri * ri - h * h));
  return (
    `M${h} ${-yo}A${R} ${R} 0 0 1 ${h} ${yo}L${h} ${yi}A${ri} ${ri} 0 0 0 ${h} ${-yi}Z` +
    `M${-h} ${yo}A${R} ${R} 0 0 1 ${-h} ${-yo}L${-h} ${-yi}A${ri} ${ri} 0 0 0 ${-h} ${yi}Z`
  );
}

/**
 * Săgeata „<”: `len` = lungimea pe orizontală a liniei de mijloc, `bend` =
 * cât se arcuiesc brațele spre exterior (0 = drepte), `dx` = corecția
 * optică spre stânga, calculată pentru grosimea STROKE.
 */
function chevron(len, bend, dx) {
  const xv = -len / 2 - dx;
  const xe = len / 2 - dx;
  const ye = len * Math.tan(HALF);
  if (!bend) return `M${f(xe)} ${f(-ye)}L${f(xv)} 0L${f(xe)} ${f(ye)}`;
  const l = Math.hypot(len, ye);
  const cx = (xv + xe) / 2 - (ye / l) * bend;
  const cy = ye / 2 + (len / l) * bend;
  return `M${f(xe)} ${f(-ye)}Q${f(cx)} ${f(-cy)} ${f(xv)} 0Q${f(cx)} ${f(cy)} ${f(xe)} ${f(ye)}`;
}

export const RING = ringPath();
export const GLOB_CHEVRON = chevron(340, 90, 27.05);
export const STRAIGHT_CHEVRON = chevron(350, 0, 47.59);

/** Degradeul inelului glob: albastru jos-stânga → culoarea textului sus-dreapta. */
export const GRADIENT = { x1: -430, y1: 430, x2: 430, y2: -430, mid: 0.7 };

/** Marca veche, în cutia ei de 100×100. */
export const VECHI = (() => {
  const r = 38;
  const c = 2 * Math.PI * r;
  const gap = 12;
  const dash = c / 2 - gap;
  return {
    r,
    ringWidth: 7.5,
    chevronWidth: 8.5,
    dasharray: `${dash} ${gap}`,
    dashoffset: dash + gap / 2 - c / 4,
    chevron: "M67 27 L33.5 50 L67 73",
  };
})();

/**
 * Marca ca SVG de sine stătător, pentru fișiere, iconuri și Open Graph.
 *
 * @param {object} [o]
 * @param {string} [o.variant] glob | egal | vechi
 * @param {string} [o.fg] culoarea săgeții (și capătul degradeului la glob)
 * @param {string} [o.bg] fundal plin; lipsă = transparent
 * @param {number} [o.size] lățimea și înălțimea în pixeli
 * @param {number} [o.pad] marginea din jurul inelului, în unitățile lui (raza = 500)
 * @param {number} [o.weight] îngroșare pentru mărimi mici (1 = normal)
 * @param {number} [o.rounded] colțuri rotunjite ale fundalului, în % din latură
 */
export function markSvg({
  variant = ACTIVE_MARK,
  fg = "#ffffff",
  bg,
  size,
  pad = 100,
  weight = 1,
  rounded = 0,
} = {}) {
  const half = R + pad;
  const side = 2 * half;
  const dims = size ? ` width="${size}" height="${size}"` : "";
  const back = bg
    ? `<rect x="${-half}" y="${-half}" width="${side}" height="${side}" rx="${f((rounded / 100) * side)}" fill="${bg}"/>`
    : "";
  let body;
  if (variant === "vechi") {
    const v = VECHI;
    body =
      `<g transform="scale(${f(R / 41.75)}) translate(-50 -50)" fill="none" stroke="${fg}">` +
      `<circle cx="50" cy="50" r="${v.r}" stroke-width="${f(v.ringWidth * weight)}" stroke-dasharray="${v.dasharray}" stroke-dashoffset="${v.dashoffset}"/>` +
      `<path d="${v.chevron}" stroke-width="${f(v.chevronWidth * weight)}" stroke-linejoin="miter" stroke-linecap="butt"/></g>`;
  } else {
    const glob = variant === "glob";
    const g = GRADIENT;
    const defs = glob
      ? `<defs><linearGradient id="mk" gradientUnits="userSpaceOnUse" x1="${g.x1}" y1="${g.y1}" x2="${g.x2}" y2="${g.y2}">` +
        `<stop offset="0" stop-color="${BRAND_BLUE}"/><stop offset="${g.mid}" stop-color="${fg}"/></linearGradient></defs>`
      : "";
    const ring = weight === 1 ? RING : ringPath(STROKE * weight);
    body =
      defs +
      `<path d="${ring}" fill="${glob ? "url(#mk)" : fg}"/>` +
      `<path d="${glob ? GLOB_CHEVRON : STRAIGHT_CHEVRON}" fill="none" stroke="${fg}" stroke-width="${f(STROKE * weight)}" stroke-linejoin="miter" stroke-miterlimit="10" stroke-linecap="butt"/>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-half} ${-half} ${side} ${side}"${dims}>${back}${body}</svg>`;
}
