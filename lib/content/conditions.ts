/**
 * Les 13 conditions de voyage (reprises de legacy/app/rules.jsx).
 * Les montants et délais viennent des réglages au lieu d'être écrits en dur.
 * Mise en forme : **gras**, rendu par <RichText>.
 */
import { formatMoney } from "@/lib/domain/money";
import type { PublicSettings } from "@/lib/domain/public-types";

/** Version des conditions enregistrée avec chaque réservation. */
export const POLICY_VERSION = "BDT-13-v3";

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
  "deposit_amount" | "cancellation_fee" | "gathering_hours" | "notice_hours"
>;

const heures = (n: number) => `${n} heure${n > 1 ? "s" : ""}`;

export function conditionGroups(s: Regles): ConditionGroup[] {
  const acompte = formatMoney(s.deposit_amount);
  const retenue = formatMoney(s.cancellation_fee);
  const exemples = [8000, 8500];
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
          title: "Réservation par acompte",
          icon: "wallet",
          body: `Si vous ne disposez pas encore de la totalité du tarif, versez **${acompte} par personne**. Pour un groupe, multipliez cet acompte par le nombre de passagers. Le solde de chacun dépend de sa destination.`,
          example: {
            caption: "Exemples en F CFA",
            head: ["Tarif", "Acompte", "Solde"],
            rows: exemples.map((n) => [n, s.deposit_amount, n - s.deposit_amount]),
          },
        },
        {
          title: "Délai de règlement du solde",
          icon: "hourglass",
          body: "Quel que soit votre arrêt, complétez votre paiement **au plus tard à l'échéance du solde indiquée pour votre bus** (en général 1 heure avant le départ). **Passé ce délai, si le solde reste impayé, le paiement du solde est suspendu. Votre place et votre acompte sont conservés. Contactez le responsable pour demander la réouverture du paiement, soumise à son autorisation.**",
        },
      ],
    },
    {
      title: "Annulation, report et remboursement",
      items: [
        {
          title: "Empêchement et report de voyage",
          icon: "calendar",
          body: `Prévenez le responsable **au moins ${heures(s.notice_hours)} avant le départ** pour permettre la réorganisation du voyage. En cas d'annulation tardive après paiement intégral, un report vers une prochaine caravane pourra être proposé selon les disponibilités. Si vous avez versé uniquement un acompte, vous le perdez. Des désistements multiples peuvent entraîner l'annulation de la caravane.`,
        },
        {
          title: "Annulation définitive et remboursement",
          icon: "coins",
          body: `Si vous annulez définitivement votre voyage, une retenue de **${retenue} par personne** s'applique.${
            s.cancellation_fee >= s.deposit_amount
              ? " **L'acompte seul n'est donc pas remboursable en cas d'annulation volontaire.**"
              : ""
          }`,
          example: {
            caption: "Exemples en F CFA",
            head: ["Versé", "Retenue", "Remboursé"],
            rows: [...exemples, s.deposit_amount].map((n) => [
              n,
              Math.min(n, s.cancellation_fee),
              Math.max(0, n - s.cancellation_fee),
            ]),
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
    { label: "Acompte individuel", value: formatMoney(s.deposit_amount) },
    { label: "Solde à régler", value: "Avant l'échéance du bus" },
    { label: "Empêchement à signaler", value: `Au moins ${s.notice_hours} h avant` },
    { label: "Annulation volontaire", value: `${formatMoney(s.cancellation_fee)} retenus / pers.` },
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
