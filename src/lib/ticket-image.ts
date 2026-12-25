import { encode } from "uqr";

import { ticketToken } from "./domain/codes";
import { formatPhone } from "./domain/identity";
import { formatMoneyShort } from "./domain/money";
import {
  ticketBalance,
  ticketFacts,
  ticketFileName,
  ticketRoute,
  type TicketData,
} from "./domain/ticket";
import { formatLongDate } from "./domain/time";

/** Largeur et marge de l'image, en pixels : nette sur un téléphone, légère à envoyer. */
const L = 1080;
const M = 64;
const PLEIN = L - 2 * M;

const MARINE = "#062859";
const ORANGE = "#ff781f";
const GRIS = "#3d5675";
const FOND = "#f1f6fc";

/** Poids de la police utilisés : chargés avant de dessiner. */
const police = (poids: 500 | 700 | 800, taille: number) =>
  `${poids} ${taille}px "Inter Variable", system-ui, sans-serif`;

/**
 * Dessine le billet dans une image PNG : à garder dans la galerie du téléphone, ou à
 * envoyer à la personne qui voyage. Tout se passe sur l'appareil, même sans réseau.
 */
export async function ticketImage(t: TicketData, contact: string | null): Promise<File> {
  const [logo] = await Promise.all([
    chargerImage("/brand/logo.webp"),
    ...([500, 700, 800] as const).map((p) => document.fonts.load(police(p, 40), t.full_name)),
  ]);
  // La hauteur dépend des noms longs : on dessine sur une feuille trop grande, puis on coupe.
  const feuille = toile(L, 2600);
  const hauteur = dessiner(feuille.getContext("2d")!, t, contact, logo);
  const image = toile(L, hauteur);
  image.getContext("2d")!.drawImage(feuille, 0, 0);
  const png = await new Promise<Blob | null>((ok) => image.toBlob(ok, "image/png"));
  if (!png) throw new Error("L'image du billet n'a pas pu être créée. Réessayez.");
  return new File([png], ticketFileName(t), { type: "image/png" });
}

function toile(width: number, height: number): HTMLCanvasElement {
  return Object.assign(document.createElement("canvas"), { width, height });
}

/** Le logo, ou null s'il n'est pas sur le téléphone : le billet reste valable sans lui. */
async function chargerImage(src: string): Promise<HTMLImageElement | null> {
  const image = new Image();
  image.src = src;
  return image.decode().then(
    () => image,
    () => null,
  );
}

/** Dessine tout, de haut en bas. Renvoie la hauteur utilisée. */
function dessiner(
  c: CanvasRenderingContext2D,
  t: TicketData,
  contact: string | null,
  logo: HTMLImageElement | null,
): number {
  c.textBaseline = "top";
  rectangle(c, "#fff", 0, 0, L, c.canvas.height);

  // En-tête marine : logo, puis bus
  rectangle(c, MARINE, 0, 0, L, 190);
  rectangle(c, ORANGE, 0, 190, L, 10);
  if (logo) {
    rectangle(c, "#fff", M, 28, 214, 134, 20);
    c.drawImage(logo, M + 12, 35, 190, 118);
  }
  c.textAlign = "right";
  const largeurBus = PLEIN - 250;
  ecrire(c, "BILLET", L - M, 44, police(700, 28), ORANGE);
  ajuster(c, t.trip.bus_label, 800, 52, largeurBus);
  c.fillStyle = "#fff";
  c.fillText(t.trip.bus_label, L - M, 88);
  c.textAlign = "left";

  // Date et passager
  let y = 248;
  y = ecrire(c, formatLongDate(t.trip.departure_at), M, y, police(700, 40), "#b54800") + 32;
  y = ecrire(c, "Passager", M, y, police(500, 28), GRIS) + 6;
  y = paragraphe(c, t.full_name, M, y, PLEIN, police(800, 62), MARINE) + 36;
  y = trajet(c, t, y) + 40;

  // Heures et lieux, sur deux colonnes
  let colonne = 0;
  for (const { label, value, wide } of ticketFacts(t)) {
    const x = M + colonne * (PLEIN / 2);
    const haut = ecrire(c, label, x, y, police(500, 28), GRIS) + 6;
    const taille = wide ? 40 : 50;
    const bas = paragraphe(
      c,
      value,
      x,
      haut,
      wide ? PLEIN : PLEIN / 2,
      police(700, taille),
      MARINE,
    );
    colonne = wide || colonne === 1 ? 0 : 1;
    if (colonne === 0) y = bas + 30;
    else if (label === "Téléphone") y = bas + 30; // dernière ligne, seule à gauche
  }

  // Talon : pointillé et encoches
  y += 20;
  c.strokeStyle = "#c9d9e8";
  c.lineWidth = 5;
  c.setLineDash([18, 14]);
  c.beginPath();
  c.moveTo(M, y);
  c.lineTo(L - M, y);
  c.stroke();
  c.setLineDash([]);
  for (const x of [0, L]) disque(c, "#c9d9e8", x, y, 30);
  y += 56;

  // QR code à gauche, montant à droite
  const cote = qrCode(c, ticketToken(t.id), M, y, 500);
  const x = M + cote + 48;
  const largeur = L - M - x;
  let droite = ecrire(c, "Payé", x, y + 36, police(500, 32), GRIS) + 8;
  ajuster(c, formatMoneyShort(t.paid_amount), 800, 76, largeur);
  droite = ecrire(c, formatMoneyShort(t.paid_amount), x, droite, c.font, MARINE) + 28;
  paragraphe(c, ticketBalance(t), x, droite, largeur, police(500, 34), GRIS);
  y += cote + 56;

  // Pied
  const pied = [
    "Montrez ce QR code à l'embarquement. Il ne sert qu'une fois.",
    ...(contact ? [`Organisateur : ${formatPhone(contact)}`] : []),
  ];
  const debut = y;
  rectangle(c, FOND, 0, debut, L, 400);
  y += 36;
  for (const ligne of pied) y = paragraphe(c, ligne, M, y, PLEIN, police(700, 30), MARINE) + 8;
  return Math.ceil(y + 28);
}

/** Départ, ligne pointillée, arrivée ; l'un sous l'autre si les noms sont trop longs. */
function trajet(c: CanvasRenderingContext2D, t: TicketData, y: number): number {
  const { from, to } = ticketRoute(t);
  c.font = police(800, 50);
  const reste = PLEIN - c.measureText(from).width - c.measureText(to).width;
  if (reste < 140) return paragraphe(c, `${from} → ${to}`, M, y, PLEIN, c.font, MARINE);
  const bas = ecrire(c, from, M, y, c.font, MARINE);
  c.textAlign = "right";
  ecrire(c, to, L - M, y, c.font, MARINE);
  c.textAlign = "left";
  const debut = M + c.measureText(from).width + 32;
  const fin = L - M - c.measureText(to).width - 32;
  const milieu = y + 28;
  c.strokeStyle = ORANGE;
  c.lineWidth = 6;
  c.setLineDash([2, 14]);
  c.lineCap = "round";
  c.beginPath();
  c.moveTo(debut + 22, milieu);
  c.lineTo(fin - 22, milieu);
  c.stroke();
  c.setLineDash([]);
  c.lineCap = "butt";
  disque(c, ORANGE, debut, milieu, 11);
  disque(c, "#fff", debut, milieu, 5);
  disque(c, ORANGE, fin, milieu, 11);
  return bas;
}

/** Carrés de taille entière : le QR code reste net. Renvoie le côté dessiné. */
function qrCode(c: CanvasRenderingContext2D, texte: string, x: number, y: number, max: number) {
  const { data, size } = encode(texte, { ecc: "M", border: 0 });
  const carre = Math.floor(max / size);
  c.fillStyle = MARINE;
  data.forEach((ligne, j) =>
    ligne.forEach((noir, i) => {
      if (noir) c.fillRect(x + i * carre, y + j * carre, carre, carre);
    }),
  );
  return size * carre;
}

function rectangle(
  c: CanvasRenderingContext2D,
  couleur: string,
  x: number,
  y: number,
  l: number,
  h: number,
  rayon = 0,
) {
  c.fillStyle = couleur;
  c.beginPath();
  c.roundRect(x, y, l, h, rayon);
  c.fill();
}

function disque(c: CanvasRenderingContext2D, couleur: string, x: number, y: number, r: number) {
  c.fillStyle = couleur;
  c.beginPath();
  c.arc(x, y, r, 0, 2 * Math.PI);
  c.fill();
}

/** Écrit une ligne. Renvoie la position juste dessous. */
function ecrire(
  c: CanvasRenderingContext2D,
  texte: string,
  x: number,
  y: number,
  font: string,
  couleur: string,
): number {
  c.font = font;
  c.fillStyle = couleur;
  c.fillText(texte, x, y);
  return y + Number(/(\d+)px/.exec(font)![1]) * 1.2;
}

/** Écrit un texte sur autant de lignes qu'il faut. */
function paragraphe(
  c: CanvasRenderingContext2D,
  texte: string,
  x: number,
  y: number,
  largeur: number,
  font: string,
  couleur: string,
): number {
  c.font = font;
  let ligne = "";
  for (const mot of texte.split(" ")) {
    const suite = ligne ? `${ligne} ${mot}` : mot;
    if (ligne && c.measureText(suite).width > largeur) {
      y = ecrire(c, ligne, x, y, font, couleur);
      ligne = mot;
    } else ligne = suite;
  }
  return ecrire(c, ligne, x, y, font, couleur);
}

/** Choisit la plus grande taille qui tient dans la largeur. */
function ajuster(
  c: CanvasRenderingContext2D,
  texte: string,
  poids: 800,
  taille: number,
  largeur: number,
) {
  do c.font = police(poids, taille);
  while (c.measureText(texte).width > largeur && (taille -= 2) > 20);
}
