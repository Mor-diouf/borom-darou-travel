/**
 * Textes de « Comment ça marche ? » : les étapes et les questions fréquentes.
 * Les montants et les délais viennent des réglages. **gras** : voir <RichText>.
 */
import { formatMoney } from "@/lib/domain/money";
import type { PublicSettings } from "@/lib/domain/public-types";

type Reglages = Pick<
  PublicSettings,
  | "deposit_amount"
  | "booking_expiry_hours"
  | "max_seats_per_booker"
  | "gathering_hours"
  | "notice_hours"
>;

export function guideSteps(s: Reglages): { title: string; text: string }[] {
  const acompte = formatMoney(s.deposit_amount);
  return [
    {
      title: "Choisissez votre départ",
      text: "Sur l'accueil, comparez les dates, les horaires et les places libres. « Arrêts et tarifs » montre la ligne complète et le prix de chaque arrêt.",
    },
    {
      title: "Inscrivez les passagers",
      text: `Indiquez le nom, le téléphone et l'arrêt de chacun, jusqu'à ${s.max_seats_per_booker} passagers. Vous êtes toujours le premier passager.`,
    },
    {
      title: "Réservez et payez l'acompte",
      text: `Vos places sont bloquées dès l'appui sur « Réserver et payer », et Wave s'ouvre. Payez **${acompte} par passager**. Notez bien le code affiché : il ouvre « Mes billets ».`,
    },
    {
      title: "L'organisateur valide",
      text: `Il vérifie le paiement sur son compte, puis valide votre réservation. Sans validation au bout de **${s.booking_expiry_hours} heures**, elle expire et les places sont libérées.`,
    },
    {
      title: "Voyagez avec votre billet",
      text: `Votre billet apparaît dans « Mes billets », même sans réseau. Le jour du départ, arrivez **${s.gathering_hours} heures avant**, présentez-le et payez le reste du tarif.`,
    },
  ];
}

export function guideQuestions(s: Reglages): { question: string; answer: string }[] {
  const acompte = formatMoney(s.deposit_amount);
  return [
    {
      question: "Combien dois-je payer dans l'application ?",
      answer: `Seulement l'acompte : **${acompte} par passager**. Le reste du tarif se paie à l'organisateur le jour du départ. Son montant est écrit sur votre billet.`,
    },
    {
      question: "Wave ne s'est pas ouvert, que faire ?",
      answer:
        "Sur la page de paiement, appuyez sur « Payer avec Wave ». Vous retrouvez cette page à tout moment dans « Mes billets », tant que votre réservation est en attente.",
    },
    {
      question: "J'ai payé, mais ma réservation a expiré.",
      answer:
        "Contactez l'organisateur : il peut encore la valider s'il reste des places. Si le bus s'est rempli entre-temps, vous choisissez entre une place dans un autre bus et le remboursement de votre acompte.",
    },
    {
      question: "Puis-je annuler ?",
      answer: `Tant que vous n'avez pas payé, appuyez sur « Annuler ma demande » dans « Mes billets ». Après le paiement, prévenez l'organisateur au moins **${s.notice_hours} heures avant le départ**. L'acompte n'est pas remboursable en cas de désistement.`,
    },
    {
      question: "J'ai perdu mon code.",
      answer:
        "Contactez l'organisateur avec le numéro de téléphone utilisé pour réserver. Il vous donnera un nouveau code.",
    },
    {
      question: "Comment choisir ma place dans le bus ?",
      answer: "Il n'y a pas de place à choisir : vous vous installez à l'embarquement.",
    },
    {
      question: "Aucun départ ne me convient.",
      answer:
        "Appelez l'organisateur ou écrivez-lui sur WhatsApp : il peut programmer un nouveau voyage.",
    },
  ];
}
