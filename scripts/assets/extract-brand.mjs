// Extrait le logo et le bus de l'affiche d'origine (legacy/public/identite.webp)
// avec les MÊMES découpes que l'ancien site (legacy/app/common.jsx, composant Asset),
// sur fond transparent. Usage unique : node scripts/assets/extract-brand.mjs
import { mkdirSync, readFileSync } from "node:fs";

import sharp from "sharp";

const sortie = "public/brand";
mkdirSync(sortie, { recursive: true });

const decoupes = {
  logo: {
    viewBox: [48, 22, 252, 160],
    path: "M55 152L68 96H156L62 85L161 30Q176 26 204 33L213 41L220 40L222 53H217L214 46L219 81L254 82Q238 51 255 45Q284 40 263 82Q336 110 230 144L207 153L276 165L225 169L224 176H119L120 169L70 165L120 159L129 151Z",
  },
  bus: {
    viewBox: [388, 575, 444, 301],
    path: "M393 681Q394 625 442 630Q451 592 511 587Q594 573 624 581L817 672Q828 679 827 808L796 821Q795 845 781 842L748 841L743 834L674 845Q672 873 651 870L643 856L511 853Q506 879 472 866L465 852L419 848Q411 841 417 780L436 645L415 640L406 655L404 681Z",
  },
};

const ECHELLE = 2; // images nettes sur écrans haute densité

// Méthode : on agrandit l'affiche, on découpe le rectangle de la vue, puis on
// applique le tracé comme masque (alpha) rendu séparément en SVG.
const agrandie = await sharp(readFileSync("legacy/public/identite.webp"))
  .resize(871 * ECHELLE, 1080 * ECHELLE, { kernel: "lanczos3" })
  .ensureAlpha()
  .png()
  .toBuffer();

for (const [nom, { viewBox, path }] of Object.entries(decoupes)) {
  const [x, y, w, h] = viewBox;
  const W = w * ECHELLE;
  const H = h * ECHELLE;
  const masque = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="${x} ${y} ${w} ${h}">` +
      `<path d="${path}" fill="#fff"/></svg>`,
  );
  const png = await sharp(agrandie)
    .extract({ left: x * ECHELLE, top: y * ECHELLE, width: W, height: H })
    .composite([{ input: masque, blend: "dest-in" }])
    .png()
    .toBuffer();
  const rogne = await sharp(png).trim().png().toBuffer();
  const info = await sharp(rogne)
    .webp({ quality: 88, alphaQuality: 100 })
    .toFile(`${sortie}/${nom}.webp`);
  console.log(
    `${sortie}/${nom}.webp : ${info.width}×${info.height}, ${(info.size / 1024).toFixed(1)} Ko`,
  );
}
