/**
 * Les 13 conditions de voyage (reprises de legacy/app/rules.jsx). Les délais et
 * l'acompte viennent des réglages. Changer un texte oblige à
 * changer aussi POLICY_VERSION.
 * Mise en forme : **gras**, rendu par <RichText>.
 */
import { holdLabel } from "@/lib/domain/deadlines";
import { formatMoney } from "@/lib/domain/money";
import type { PublicSettings } from "@/lib/domain/public-types";

/** Version des conditions enregistrée avec chaque réservation. */
export const POLICY_VERSION = "BDT-13-v6";

/** Retenue par personne pour une annulation définitive après paiement (règle de la 1re version). */
export const CANCELLATION_FEE = 1500;

export type ConditionIcon =
  | "clock"
  | "luggage"
  | "megaphone"
  | "timer"
  | "wallet"
  | "hourglass"
  | "calendar"
  | "coins"
  | "map-pin"
  | "phone"
  | "handshake"
  | "ban"
  | "file-text";

export interface Condition {
  title: string;
  icon: ConditionIcon;
  body: string;
  example?: { caption: string; head: [string, string, string]; rows: [number, number, number][] };
}

export interface ConditionGroup {
  title: string;
  items: Condition[];
}

type Regles = Pick<
  PublicSettings,
  "wave_auto" | "deposit_amount" | "booking_expiry_hours" | "gathering_hours" | "notice_hours"
>;

const heures = (n: number) => `${n} heure${n > 1 ? "s" : ""}`;

export function conditionGroups(s: Regles): ConditionGroup[] {
  const retenue = formatMoney(CANCELLATION_FEE);
  const acompte = formatMoney(s.deposit_amount);
  return [
    {
      title: "Organisation et embarquement",
      items: [
        {
          title: "Ponctualité et heure de rassemblement",
          icon: "clock",
          body: `Présentez-vous au lieu de rassemblement **au moins ${heures(s.gathering_hours)} avant le départ** pour faciliter l'enregistrement des bagages, l'appel et l'embarquement.`,
        },
        {
          title: "Surveillance et rangement des bagages",
          icon: "luggage",
          body: "Assistez au rangement de vos bagages et repérez leur emplacement dans le bus pour éviter les pertes et les confusions. Inscrivez si possible votre nom et votre téléphone sur chaque bagage.",
        },
        {
          title: "Présence obligatoire lors de l'appel",
          icon: "megaphone",
          body: "Après le rangement, restez près du lieu d'embarquement pour répondre à l'appel et identifier votre bus. Évitez de retourner dans vos chambres ou de vous éloigner vers les cantines.",
        },
        {
          title: "Gestion des retardataires",
          icon: "timer",
          body: "En cas de retard, prévenez immédiatement le responsable. Par respect pour les autres passagers et les horaires, le bus ne pourra pas toujours attendre les absents.",
        },
      ],
    },
    {
      title: "Réservation et paiement",
      items: [
        {
          title: "Paiement par Wave, en entier ou par acompte",
          icon: "wallet",
          body: `Pour réserver, payez par Wave, pour chaque passager inscrit, **le tarif complet de votre arrêt** ou **un acompte de ${acompte}**. Avec un acompte, **le reste se paie à l'organisateur le jour du départ**, avant l'embarquement. Vérifiez votre arrêt et votre point d'embarquement avant de payer.`,
        },
        {
          title: "Délai de paiement",
          icon: "hourglass",
          body: `Vos places sont gardées **${holdLabel(s)}** après la réservation. Sans paiement confirmé dans ce délai, la réservation expire et les places sont libérées. Une place n'est acquise qu'**après la confirmation du paiement**.`,
        },
      ],
    },
    {
      title: "Annulation, report et remboursement",
      items: [
        {
          title: "Empêchement et report de voyage",
          icon: "calendar",
          body: `Prévenez le responsable **au moins ${heures(s.notice_hours)} avant le départ** pour permettre la réorganisation du voyage. En cas d'empêchement signalé à temps, un report vers une prochaine caravane pourra être proposé selon les disponibilités. Des désistements multiples peuvent entraîner l'annulation de la caravane.`,
        },
        {
          title: "Annulation définitive et remboursement",
          icon: "coins",
          body: `En cas d'annulation définitive de votre part, **une retenue de ${retenue} par personne** s'applique sur ce que vous avez payé, et le reste vous est rendu.${
            s.deposit_amount <= CANCELLATION_FEE ? " **Un acompte n'est donc pas remboursé.**" : ""
          } Si vous avez payé trop tard et que le bus s'est rempli entre-temps, vous choisissez entre une place dans un autre bus et un **remboursement intégral sans retenue**.`,
          example: {
            caption: "Exemples en F CFA",
            head: ["Montant payé", "Retenue", "Rendu"],
            rows: [8000, s.deposit_amount].map((n) => {
              const retenu = Math.min(n, CANCELLATION_FEE);
              return [n, retenu, n - retenu];
            }),
          },
        },
        {
          title: "Dépassement de votre arrêt",
          icon: "map-pin",
          body: "Si vous êtes présent à l'heure convenue et que notre bus dépasse votre arrêt par erreur, vous choisissez entre une réaffectation gratuite dans un autre bus et un **remboursement intégral sans retenue**.",
        },
      ],
    },
    {
      title: "Responsabilités des passagers",
      items: [
        {
          title: "Disponibilité et communication",
          icon: "phone",
          body: "Fournissez un téléphone valide, restez joignable avant et pendant le voyage et consultez régulièrement les informations du responsable.",
        },
        {
          title: "Respect et bonne conduite",
          icon: "handshake",
          body: "Respectez vos camarades, le chauffeur et les responsables. Suivez les consignes de sécurité et veillez à la propreté du bus et à la tranquillité des autres voyageurs.",
        },
        {
          title: "Objets et produits interdits",
          icon: "ban",
          body: "Les produits illicites, dangereux ou interdits sont strictement prohibés. Vérifiez le contenu de vos bagages et évitez de transporter des colis dont vous ignorez le contenu ou la provenance.",
        },
        {
          title: "Documents de voyage",
          icon: "file-text",
          body: "Munissez-vous des pièces d'identité et des documents nécessaires à votre déplacement, notamment pour les trajets qui traversent une frontière.",
        },
      ],
    },
  ];
}

/** « L'essentiel à retenir » : 6 tuiles. */
export function essentials(s: Regles): { label: string; value: string }[] {
  return [
    { label: "Rassemblement", value: `${s.gathering_hours} h avant le départ` },
    { label: "Paiement par Wave", value: `Tout, ou ${formatMoney(s.deposit_amount)} d'acompte` },
    { label: "Délai pour payer", value: holdLabel(s) },
    { label: "Empêchement à signaler", value: `Au moins ${s.notice_hours} h avant` },
    {
      label: "Annulation définitive",
      value: `${formatMoney(CANCELLATION_FEE)} retenus par personne`,
    },
    { label: "Arrêt dépassé par notre service", value: "Autre bus ou remboursement intégral" },
  ];
}

/** Texte brut des conditions acceptées, enregistré avec la réservation (preuve). */
export function termsText(s: Regles, brand: string): string {
  let n = 0;
  const lignes = conditionGroups(s).flatMap((g) =>
    g.items.map(
      (c) => `${String(++n).padStart(2, "0")}. ${c.title} : ${c.body.replace(/\*\*/g, "")}`,
    ),
  );
  return [`Conditions de voyage ${brand} (${POLICY_VERSION})`, ...lignes].join("\n");
}

/** Texte de la case à cocher d'acceptation. */
export function acceptLabel(brand: string): string {
  return `J'ai lu, compris et accepté les 13 conditions de voyage de ${brand}, notamment les modalités de paiement, les délais de règlement, les conditions d'annulation, de report et de remboursement.`;
}

export const COLLECTIVE_LABEL =
  "Je confirme avoir communiqué les conditions de voyage à toutes les personnes que j'inscris et avoir obtenu leur accord pour effectuer cette réservation.";
