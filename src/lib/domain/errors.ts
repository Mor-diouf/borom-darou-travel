/**
 * Codes d'erreur métier levés par les fonctions SQL (« BDT_… ») et messages
 * français affichés à l'utilisateur. Un code inconnu donne un message neutre.
 */
import { formatMoney } from "./money";

export const ERROR_MESSAGES = {
  BDT_FORBIDDEN: "Accès réservé à l'équipe. Connectez-vous à nouveau.",
  BDT_OWNER_ONLY: "Cette action est réservée au responsable (owner).",
  BDT_INVALID_INPUT: "Vérifiez les informations saisies.",
  BDT_NOT_FOUND: "Élément introuvable. Actualisez la page.",
  BDT_VERSION_CONFLICT: "Ce voyage a été modifié entre-temps. Actualisez la page puis recommencez.",

  BDT_TRIP_CLOSED: "Les inscriptions pour ce voyage sont fermées.",
  BDT_TRIP_DELETED: "Ce voyage a été retiré. Contactez le responsable. Ne payez pas à nouveau.",
  BDT_TERMS_REQUIRED: "Veuillez lire et accepter les conditions de voyage.",
  BDT_COLLECTIVE_CONSENT: "Pour un groupe, confirmez que chaque passager accepte les conditions.",
  BDT_TOO_MANY_PASSENGERS: "Une réservation compte au plus cinq passagers.",
  BDT_FIRST_PASSENGER_MISMATCH:
    "Le premier passager doit être le réservataire (même nom et même téléphone).",
  BDT_INVALID_PHONE: "Saisissez un numéro à 9 chiffres.",
  BDT_INVALID_NAME: "Saisissez le prénom et le nom.",
  BDT_STOP_UNAVAILABLE: "Cet arrêt n'est pas réservable pour ce voyage.",
  BDT_FARE_CHANGED: "Le tarif a changé. Vérifiez le nouveau montant puis confirmez.",
  BDT_INVALID_BOARDING_POINT: "Choisissez un point d'embarquement valide pour cet arrêt.",
  BDT_BOOKER_QUOTA: "Maximum de cinq places par réservataire pour un même départ.",
  BDT_DUPLICATE_PASSENGER: "Ce passager est déjà inscrit pour ce départ.",
  BDT_AVAILABILITY_CHANGED: "La disponibilité vient de changer. Actualisez le voyage.",
  BDT_DEPOSIT_UNAVAILABLE: "Seul le paiement intégral est possible pour cette réservation.",
  BDT_SEAT_UNAVAILABLE: "Ce siège n'est pas disponible. Choisissez une autre place.",
  BDT_SEAT_DUPLICATE_IN_GROUP: "Ce siège est déjà choisi dans votre groupe.",
  BDT_SEAT_TAKEN: "Cette place vient d'être prise. Choisissez un autre numéro.",
  BDT_SEAT_CHOICE_CLOSED: "Le choix de place est fermé pour ce billet.",

  BDT_BALANCE_SUSPENDED: "Paiement du solde suspendu. Contactez le responsable.",
  BDT_DECLARATION_PENDING: "Un paiement est déjà en cours de vérification.",
  BDT_ALREADY_PAID: "Tout est déjà payé.",
  BDT_NO_SEAT: "Paiement reçu sans place : ne payez pas à nouveau, le responsable vous contactera.",
  BDT_PASSENGER_CANCELLED: "Cette réservation est annulée.",
  BDT_PASSENGER_WAITLISTED: "Ce passager est en liste d'attente : proposez-lui d'abord une place.",
  BDT_NOT_VERIFIED: "Cochez « J'ai vérifié la réception » avant d'enregistrer.",
  BDT_INVALID_AMOUNT: "Montant refusé : seul l'acompte exact ou le solde exact est accepté.",
  BDT_DUPLICATE_REFERENCE: "Cette référence de transaction a déjà été utilisée.",
  BDT_PAID_AT_IN_FUTURE: "L'heure du versement ne peut pas être dans le futur.",
  BDT_NOT_PAID_IN_FULL: "Le billet n'est pas soldé.",
  BDT_ALREADY_BOARDED: "Ce passager a déjà embarqué : ce statut est définitif.",
  BDT_CAPACITY_TOO_SMALL:
    "Capacité insuffisante : des sièges occupés ou bloqués dépassent la nouvelle capacité.",
  BDT_BUS_ALREADY_SCHEDULED: "Ce bus est déjà programmé à cette heure.",
  BDT_STOP_IN_USE:
    "Cet arrêt est utilisé par des passagers : il ne peut pas être renommé ni supprimé.",
  BDT_POINT_IN_USE: "Ce point est utilisé par des passagers : désactivez-le plutôt.",
  BDT_ORIGIN_LOCKED: "Le sens du voyage ne peut plus changer : des passagers sont inscrits.",
  BDT_MOVE_IMPOSSIBLE: "Transfert impossible. Vérifiez le trajet et la capacité.",
  BDT_REFUND_TOO_HIGH: "Le remboursement dépasse le montant versé.",
  BDT_LAST_OWNER: "Il doit rester au moins un responsable (owner) actif.",
  BDT_DEADLINE_IN_PAST: "Choisissez une échéance future.",
  BDT_DUPLICATE_RATING: "Vous avez déjà noté.",
} as const;

export type ErrorCode = keyof typeof ERROR_MESSAGES;

export function isErrorCode(code: string): code is ErrorCode {
  return Object.hasOwn(ERROR_MESSAGES, code);
}

/** Détails éventuels renvoyés par la fonction SQL (champ « details » de PostgREST). */
export interface ErrorDetails {
  old_fare?: number;
  new_fare?: number;
  stop?: string;
  expected?: number[];
  seat_no?: number;
  free_seats?: number;
}

export function errorMessage(code: string, details?: ErrorDetails | null): string {
  if (!isErrorCode(code)) return "Une erreur est survenue. Réessayez dans un instant.";
  if (code === "BDT_FARE_CHANGED" && details?.new_fare !== undefined) {
    const ancien =
      details.old_fare !== undefined ? ` (au lieu de ${formatMoney(details.old_fare)})` : "";
    return `Le tarif${details.stop ? ` pour ${details.stop}` : ""} est maintenant de ${formatMoney(details.new_fare)}${ancien}. Vérifiez puis confirmez.`;
  }
  if (code === "BDT_INVALID_AMOUNT" && details?.expected?.length) {
    return `Montant refusé. Montants acceptés : ${details.expected.map(formatMoney).join(" ou ")}.`;
  }
  return ERROR_MESSAGES[code];
}

/** Extrait le code et les détails d'une erreur Supabase/PostgREST. */
export function parseDbError(e: { message?: string; details?: string | null } | null | undefined): {
  code: string;
  details: ErrorDetails | null;
} {
  const code = /BDT_[A-Z_]+/.exec(e?.message ?? "")?.[0] ?? "UNKNOWN";
  let details: ErrorDetails | null = null;
  if (e?.details) {
    try {
      details = JSON.parse(e.details) as ErrorDetails;
    } catch {
      details = null;
    }
  }
  return { code, details };
}
