/**
 * Textes du guide « Comment ça marche ? », de la FAQ, des engagements et des
 * avantages (repris de legacy/app/guide.jsx, commitments.jsx, advantages.jsx et
 * model.js), adaptés au nouveau parcours en 5 étapes.
 */
import { formatPhone } from "@/lib/domain/identity";
import { formatMoney } from "@/lib/domain/money";
import type { PublicSettings } from "@/lib/domain/public-types";
import { STATUS_LABELS, type StatusCode } from "@/lib/domain/status";

type Reglages = Pick<
  PublicSettings,
  "deposit_amount" | "payment_window_minutes" | "max_seats_per_booker" | "contact_phone"
>;

export interface GuideStep {
  title: string;
  paragraphs: string[];
}

export function guideSteps(s: Reglages): GuideStep[] {
  const m = s.payment_window_minutes;
  return [
    {
      title: "Choisir son bus",
      paragraphs: [
        "Sur l'accueil, comparez les départs : date et heure, sens du trajet, places encore disponibles au paiement, tarifs et échéances. Ouvrez le détail d'un bus pour voir le tarif de votre arrêt et le plan des sièges.",
        "Appuyez sur « Choisir ce bus ». Si votre groupe dépasse les places libres, vous pouvez rejoindre la liste d'attente sans rien payer.",
      ],
    },
    {
      title: "Inscrire les passagers",
      paragraphs: [
        `Indiquez le nom et le téléphone du réservataire, puis le nombre de voyageurs (jusqu'à ${s.max_seats_per_booker} par réservataire pour un même départ). Le réservataire est le premier passager et le contact principal.`,
        "Pour chacun, indiquez le nom complet, le téléphone individuel et la destination (depuis Ziguinchor) ou le lieu de montée (depuis Dakar), avec le point précis quand il y en a plusieurs.",
      ],
    },
    {
      title: "Choisir les sièges",
      paragraphs: [
        "Touchez un numéro libre sur le plan, ou laissez le placement automatique. Votre choix est une demande : si quelqu'un paie avant vous pour ce siège, une autre place vous est attribuée.",
        "Une demande en attente de paiement ne réduit pas le nombre de places libres.",
      ],
    },
    {
      title: "Payer",
      paragraphs: [
        `Choisissez le paiement intégral ou l'acompte (${formatMoney(s.deposit_amount)} par place, quand il est proposé), puis Wave, Orange Money ou Mixx by Yas. Exemple fictif : pour deux tarifs de 8 500 F CFA avec acompte, vous versez ${formatMoney(2 * s.deposit_amount)} et il reste ${formatMoney(17000 - 2 * s.deposit_amount)}.`,
        `Vous avez ${m} minutes pour payer. Tant que votre paiement n'est pas vérifié, aucune place n'est bloquée : premier paiement vérifié, premier servi.`,
        "Avec Wave, le bouton « Payer avec Wave » ouvre l'application : vérifiez le bénéficiaire, le montant et des frais de 0 F CFA. Avec Orange Money ou Mixx, copiez le numéro affiché et envoyez exactement le montant demandé. Gardez la référence de la transaction.",
      ],
    },
    {
      title: "Suivre sa réservation",
      paragraphs: [
        "Conservez votre code confidentiel : avec le téléphone du réservataire, il ouvre « Mes billets » sur n'importe quel appareil.",
        "Dans « Mes billets », signalez la référence de votre paiement si le responsable ne l'a pas encore vérifié, suivez le statut de chaque passager, changez de siège et, après paiement intégral, retrouvez votre billet.",
      ],
    },
  ];
}

export const STATUS_HELP: { code: StatusCode; text: string }[] = [
  {
    code: "awaiting_payment",
    text: "Aucun paiement validé. Une demande seule ne bloque pas le siège.",
  },
  {
    code: "payment_to_verify",
    text: "La référence a été signalée. Attendez le contrôle du responsable, sans renvoyer d'argent.",
  },
  { code: "deposit_confirmed", text: "La place est confirmée. Le solde reste dû." },
  {
    code: "paid_confirmed",
    text: "Le tarif complet est validé. Le billet individuel est disponible.",
  },
  {
    code: "expired",
    text: "Le délai est écoulé. Signalez tout versement déjà fait avant de recommencer.",
  },
  {
    code: "waitlisted",
    text: "Le bus manque de places pour votre demande. Ne versez rien avant instruction.",
  },
  {
    code: "balance_suspended",
    text: "L'échéance du solde est passée. Place et acompte conservés : demandez la réouverture au responsable.",
  },
  {
    code: "paid_no_seat",
    text: "Contactez le responsable pour un transfert ou un remboursement. Ne repayez pas.",
  },
  { code: "cancelled", text: "La réservation est inactive." },
  { code: "refunded", text: "La réservation est inactive et le remboursement est enregistré." },
];

export function statusLabel(code: StatusCode): string {
  return STATUS_LABELS[code];
}

export function faq(s: Reglages): { q: string; a: string }[] {
  const contact = s.contact_phone
    ? `Utilisez le bouton WhatsApp de la page Informations ou appelez le ${formatPhone(s.contact_phone)}.`
    : "Utilisez les contacts de la page Informations.";
  return [
    {
      q: "Comment réserver une place ?",
      a: "Appuyez sur « Réserver ma place », choisissez le bus et suivez les 5 étapes. À la fin, conservez votre code confidentiel.",
    },
    {
      q: "Puis-je réserver pour plusieurs amis ?",
      a: `Oui, jusqu'à ${s.max_seats_per_booker} voyageurs au total par réservataire pour le même départ. Indiquez chaque nom et chaque téléphone séparément.`,
    },
    {
      q: "Puis-je choisir ma place ?",
      a: "Oui, à l'étape « Sièges ». Le premier versement vérifié, acompte ou paiement intégral, a la priorité selon l'heure réelle du paiement. Dans « Mes billets », chaque passager peut ensuite choisir une autre place libre sans frais avant le départ.",
    },
    {
      q: "Puis-je voyager à côté de mon ami ?",
      a: "Choisissez deux sièges voisins sur le plan. Leur proximité réelle dépend du bus.",
    },
    {
      q: "Comment payer par Wave ?",
      a: "À la fin de la réservation, appuyez sur « Payer avec Wave » et saisissez exactement le montant indiqué. Revenez ensuite dans « Mes billets » si le paiement n'apparaît pas encore comme vérifié.",
    },
    {
      q: "Comment copier le numéro Orange Money ou Mixx by Yas ?",
      a: "Appuyez sur « Copier le numéro ». Si le navigateur refuse, maintenez le doigt sur le numéro puis choisissez Copier.",
    },
    {
      q: "Comment savoir si mon paiement est confirmé ?",
      a: "Cherchez « Acompte confirmé » ou « Payé · Confirmé » dans « Mes billets ».",
    },
    {
      q: "Puis-je verser un acompte ?",
      a: `Oui, quand il est proposé : ${formatMoney(s.deposit_amount)} par place. Il n'est pas remboursable en cas d'annulation volontaire, selon les conditions.`,
    },
    {
      q: "Que faire après les minutes de paiement ?",
      a: "Sans versement, faites une nouvelle demande s'il reste des places. Si vous avez payé, signalez votre versement même après expiration, sans repayer.",
    },
    {
      q: "J'ai payé mais ma réservation reste en attente. Que faire ?",
      a: "Actualisez « Mes billets ». Si la référence est déjà signalée, contactez le responsable avec le montant, l'heure et la référence du transfert. Ne payez pas deux fois.",
    },
    {
      q: "J'ai perdu mon code confidentiel.",
      a: "Dans « Mes billets », ouvrez « Code confidentiel oublié ? ». Si l'envoi par WhatsApp est actif, un nouveau code est envoyé au numéro du réservataire ; sinon, appelez le responsable.",
    },
    { q: "Comment contacter le responsable ?", a: contact },
    {
      q: "Mes informations sont-elles protégées ?",
      a: "Le plan public ne montre aucun nom ni aucun numéro. Votre téléphone et votre code ouvrent les fiches de votre groupe : gardez le code privé, notamment sur un téléphone partagé. Ne publiez pas votre billet.",
    },
  ];
}

/** Texte par défaut des engagements (model.js « intro »), en 3 paragraphes + signature. */
export function defaultCommitments(brand: string) {
  return {
    items: [
      {
        icon: "clipboard-check" as const,
        title: "Une organisation transparente",
        before: `Chez ${brand}, nous nous engageons à faciliter les déplacements de la communauté estudiantine à travers `,
        highlight: "une organisation rigoureuse, transparente et responsable",
        after: ".",
      },
      {
        icon: "armchair" as const,
        title: "Un voyage confortable et accessible",
        before: "Notre priorité est de proposer à chaque passager ",
        highlight: "un voyage confortable, accessible",
        after: " et organisé dans les meilleures conditions possibles.",
      },
      {
        icon: "messages-square" as const,
        title: "Une information rapide",
        before:
          "Nous nous engageons également à communiquer rapidement toute modification relative aux horaires, aux itinéraires et aux conditions de voyage, tout en restant disponibles pour accompagner nos passagers ",
        highlight: "avant, pendant et après chaque caravane",
        after: ".",
      },
    ],
    signature: "Votre confiance, notre responsabilité. Votre satisfaction, notre priorité.",
  };
}

export const ADVANTAGES = [
  {
    icon: "handshake" as const,
    title: "Voyagez entre étudiants et amis",
    body: "Partagez votre voyage avec vos amis, camarades de classe, colocataires ou aînés de promotion, dans une ambiance fraternelle et conviviale, **exclusivement réservée aux étudiants**.",
  },
  {
    icon: "map-pin" as const,
    title: "Embarquez directement à l'université",
    body: "Réservez votre place en ligne et prenez votre bus **directement à l'université** ou à votre arrêt habituel, sans avoir à vous déplacer jusqu'à la gare routière.",
  },
  {
    icon: "luggage" as const,
    title: "Dépensez moins, bagages gratuits",
    body: "Payez uniquement votre frais de transport selon votre destination. Vos bagages étudiants, en l'occurrence les valises et matelas, sont transportés gratuitement, **sans frais supplémentaires**.",
  },
  {
    icon: "bus-front" as const,
    title: "Profitez d'un voyage rapide et confortable",
    body: "Bénéficiez de **bus climatisés**, de sièges confortables et d'**horaires de départ fixés à l'avance** pour limiter votre temps d'attente et optimiser votre trajet.",
  },
];

export const SLOGAN = "Entre étudiants, voyageons mieux, dépensons moins !";
export const SIGNATURE =
  "Votre confiance, notre responsabilité. Votre satisfaction, notre priorité.";
