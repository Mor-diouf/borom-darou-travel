/**
 * Textes de « Comment ça marche ? » : les étapes et les questions fréquentes.
 * Les délais viennent des réglages. **gras** : voir <RichText>.
 */
import { holdLabel } from "@/lib/domain/deadlines";
import { formatMoney } from "@/lib/domain/money";
import type { PublicSettings } from "@/lib/domain/public-types";

import { CANCELLATION_FEE } from "./conditions";

type Reglages = Pick<
  PublicSettings,
  | "wave_auto"
  | "deposit_amount"
  | "booking_expiry_hours"
  | "max_seats_per_booker"
  | "gathering_hours"
  | "notice_hours"
  | "whatsapp_enabled"
>;

export function guideSteps(s: Reglages): { title: string; text: string }[] {
  return [
    {
      title: "Choisissez votre université et votre départ",
      text: "Sur l'accueil, ouvrez votre université, choisissez le sens (vers l'université ou depuis l'université), puis comparez les dates et les places libres. « Arrêts et tarifs » montre la ligne complète.",
    },
    {
      title: "Inscrivez les passagers",
      text: `Indiquez le nom, le téléphone, l'arrêt et le point d'embarquement de chacun, jusqu'à ${s.max_seats_per_booker} passagers. Vous êtes toujours le premier passager.`,
    },
    {
      title: "Payez avec Wave",
      text: `Vos places sont bloquées dès l'appui sur « Réserver et payer ». Choisissez de payer **tout le tarif** ou **un acompte de ${formatMoney(s.deposit_amount)}** par passager, puis payez avec Wave dans les **${holdLabel(s)}**. Le montant est déjà écrit dans Wave. Notez bien le code affiché : il ouvre « Mes billets ».`,
    },
    {
      title: "Recevez votre billet",
      text: s.wave_auto
        ? "Wave confirme le paiement tout seul : votre billet apparaît aussitôt dans « Mes billets », même sans réseau ensuite. Vous pouvez aussi l'enregistrer en image ou l'envoyer."
        : "L'organisateur vérifie le paiement sur son compte Wave, puis valide votre réservation. Votre billet apparaît alors dans « Mes billets », même sans réseau ensuite. Vous pouvez aussi l'enregistrer en image ou l'envoyer.",
    },
    {
      title: "Voyagez",
      text: `Le jour du départ, arrivez **${s.gathering_hours} heures avant** et présentez votre billet. Si vous avez payé un acompte, réglez le reste à l'organisateur : le montant est écrit sur votre billet.`,
    },
  ];
}

export function guideQuestions(s: Reglages): { question: string; answer: string }[] {
  return [
    {
      question: "Combien dois-je payer ?",
      answer: `Au choix : le tarif complet de votre arrêt, ou un acompte de ${formatMoney(s.deposit_amount)} par passager. Avec un acompte, vous payez le reste à l'organisateur le jour du départ.`,
    },
    {
      question: "Wave ne s'est pas ouvert, que faire ?",
      answer:
        "Sur la page de paiement, appuyez sur « Payer avec Wave ». Vous retrouvez cette page à tout moment dans « Mes billets », tant que votre réservation est en attente.",
    },
    {
      question: "J'ai payé, mais je ne vois pas mon billet.",
      answer: s.wave_auto
        ? "Ouvrez la page de paiement et appuyez sur « J'ai payé, vérifier ». Ne payez pas une deuxième fois. Si rien ne change après quelques minutes, contactez l'organisateur : tout paiement reçu est enregistré."
        : "L'organisateur vérifie d'abord le paiement. Si votre réservation a expiré entre-temps, contactez-le : il peut encore la valider s'il reste des places. Sinon, vous choisissez entre un autre bus et le **remboursement intégral**.",
    },
    {
      question: "Puis-je annuler ?",
      answer: `Tant que vous n'avez pas payé, appuyez sur « Annuler ma demande » dans « Mes billets ». Après le paiement, prévenez l'organisateur au moins **${s.notice_hours} heures avant le départ** : il peut vous proposer un report. En cas d'annulation définitive, **${formatMoney(CANCELLATION_FEE)} par personne** sont retenus.`,
    },
    {
      question: "J'ai perdu mon code.",
      answer: s.whatsapp_enabled
        ? "Dans « Mes billets », saisissez votre numéro, puis appuyez sur « Recevoir un nouveau code » : il arrive sur WhatsApp, et l'ancien ne marche plus."
        : "Contactez l'organisateur avec le numéro de téléphone utilisé pour réserver. Il vous donnera un nouveau code.",
    },
    {
      question: "Comment choisir ma place dans le bus ?",
      answer: "Il n'y a pas de place à choisir : vous vous installez à l'embarquement.",
    },
    {
      question: "Mon université est indisponible, ou aucun départ ne me convient.",
      answer:
        "Appelez l'organisateur ou écrivez-lui sur WhatsApp : il peut programmer un nouveau voyage.",
    },
  ];
}
