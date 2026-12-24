// Génère les icônes du site à partir de scripts/assets/icon.svg.
// Usage : node scripts/assets/make-icons.mjs
//   public/icon.svg          icône vectorielle (onglets récents)
//   public/favicon.ico       16, 32 et 48 px (navigateurs anciens)
//   public/apple-touch-icon.png    180 px (écran d'accueil iPhone)
//   public/icons/icon-192.png, icon-512.png (PWA, Android)
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

import sharp from "sharp";

const svg = readFileSync("scripts/assets/icon.svg");
const png = (taille) => sharp(svg, { density: 384 }).resize(taille, taille).png().toBuffer();

mkdirSync("public/icons", { recursive: true });
copyFileSync("scripts/assets/icon.svg", "public/icon.svg");
writeFileSync("public/apple-touch-icon.png", await png(180));
writeFileSync("public/icons/icon-192.png", await png(192));
writeFileSync("public/icons/icon-512.png", await png(512));

// Fichier .ico contenant des images PNG (format accepté par tous les navigateurs actuels).
const tailles = [16, 32, 48];
const images = await Promise.all(tailles.map(png));
const entete = Buffer.alloc(6);
entete.writeUInt16LE(0, 0); // réservé
entete.writeUInt16LE(1, 2); // type : icône
entete.writeUInt16LE(images.length, 4);
let decalage = 6 + 16 * images.length;
const repertoire = images.map((img, i) => {
  const e = Buffer.alloc(16);
  e.writeUInt8(tailles[i] % 256, 0); // largeur
  e.writeUInt8(tailles[i] % 256, 1); // hauteur
  e.writeUInt8(0, 2); // palette
  e.writeUInt8(0, 3); // réservé
  e.writeUInt16LE(1, 4); // plans
  e.writeUInt16LE(32, 6); // bits par pixel
  e.writeUInt32LE(img.length, 8);
  e.writeUInt32LE(decalage, 12);
  decalage += img.length;
  return e;
});
writeFileSync("public/favicon.ico", Buffer.concat([entete, ...repertoire, ...images]));

console.log(
  "Icônes générées : public/icon.svg, public/favicon.ico, public/apple-touch-icon.png, public/icons/*.png",
);
