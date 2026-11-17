/**
 * Generează iconurile de brand și fișierele variantelor de marcă.
 *
 * Geometria vine din `lib/brand/mark.mjs` — aceeași sursă ca
 * `components/site/mark.tsx`, deci iconurile nu pot rămâne în urmă față
 * de site. Iconurile folosesc varianta activă (`ACTIVE_MARK`).
 *
 * De ce fundal plin și nu transparent: un favicon transparent cu marcă
 * deschisă dispare pe barele de file albe. Fundalul e negrul comun al
 * celor două lumi, deci nu favorizează nicio divizie.
 *
 * Ieșiri (convențiile App Router — Next le leagă automat în <head>):
 *   app/favicon.ico      16 + 32 + 48, PNG în container ICO
 *   app/icon.png         512, pentru browsere moderne și Google
 *   app/apple-icon.png   180, pentru ecranul de start iOS
 *   public/brand/icon-{192,512}.png               pentru manifest
 *   public/brand/variante/<varianta>/marca.svg    glob, egal, vechi
 *
 * Rulare: node scripts/brand-icons.mjs
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { ACTIVE_MARK, MARK_VARIANTS, markSvg } from "../lib/brand/mark.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const APP = join(ROOT, "app");
const BRAND = join(ROOT, "public", "brand");

const BG = "#08080F"; // negrul comun al celor două lumi
const FG = "#FFFFFF";

/** Iconul: marca pe fundal plin, cu marginea de siguranță proprie. */
function iconSvg(size, { rounded = 0 } = {}) {
  // Sub 64px liniile subțiri dispar: marca umple mai mult din pătrat și
  // se îngroașă puțin.
  const small = size < 64;
  return Buffer.from(
    markSvg({
      variant: ACTIVE_MARK,
      fg: FG,
      bg: BG,
      size,
      pad: small ? 150 : 230,
      weight: small ? 1.3 : 1,
      rounded,
    })
  );
}

const png = (size, opts) =>
  sharp(iconSvg(size, opts), { density: 384 }).resize(size, size).png({ compressionLevel: 9 }).toBuffer();

/** Container ICO cu imagini PNG — acceptat de toate browserele actuale. */
function ico(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // rezervat
  header.writeUInt16LE(1, 2); // tip: icon
  header.writeUInt16LE(images.length, 4);

  const dir = Buffer.alloc(16 * images.length);
  let offset = header.length + dir.length;

  images.forEach((img, i) => {
    const at = i * 16;
    dir.writeUInt8(img.size >= 256 ? 0 : img.size, at); // 0 înseamnă 256
    dir.writeUInt8(img.size >= 256 ? 0 : img.size, at + 1);
    dir.writeUInt8(0, at + 2); // paletă
    dir.writeUInt8(0, at + 3); // rezervat
    dir.writeUInt16LE(1, at + 4); // planuri
    dir.writeUInt16LE(32, at + 6); // biți/pixel
    dir.writeUInt32LE(img.data.length, at + 8);
    dir.writeUInt32LE(offset, at + 12);
    offset += img.data.length;
  });

  return Buffer.concat([header, dir, ...images.map((i) => i.data)]);
}

const sizes = [16, 32, 48];
const icoImages = [];
for (const size of sizes) {
  icoImages.push({ size, data: await png(size) });
}
writeFileSync(join(APP, "favicon.ico"), ico(icoImages));
console.log(`favicon.ico   ${sizes.join(" + ")}px`);

writeFileSync(join(APP, "icon.png"), await png(512));
console.log("icon.png      512px");

// iOS pune singur colțurile rotunde peste apple-icon, deci rămâne pătrat plin.
writeFileSync(join(APP, "apple-icon.png"), await png(180));
console.log("apple-icon.png 180px");

// Pentru manifest: două mărimi maskable, cu marjă proprie.
writeFileSync(join(BRAND, "icon-192.png"), await png(192, { rounded: 22 }));
writeFileSync(join(BRAND, "icon-512.png"), await png(512, { rounded: 22 }));
console.log("brand/icon-192.png, brand/icon-512.png");

// Variantele păstrate: marca albă pe transparent, vectorial.
for (const variant of MARK_VARIANTS) {
  const dir = join(BRAND, "variante", variant);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "marca.svg"), markSvg({ variant, fg: FG }) + "\n");
  console.log(`brand/variante/${variant}/marca.svg`);
}
