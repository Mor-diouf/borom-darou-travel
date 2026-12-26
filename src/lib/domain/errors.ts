/**
 * Codes d'erreur renvoyés par les fonctions SQL (« BDT_… ») et message français
 * affiché. Un code inconnu donne un message neutre. Le test error-codes vérifie
 * que chaque code écrit dans les migrations a bien son message ici.
 */
import { formatMoney } from "./money";

export const ERROR_MESSAGES = {
  // Accès
  BDT_FORBIDDEN: "Accès réservé à l'équipe. Connectez-vous à nouveau.",
  BDT_OWNER_ONLY: "Cette action est réservée au responsable (owner).",
  BDT_RATE_LIMITED: "Trop d'essais. Patientez quelques minutes puis réessayez.",
  BDT_INVALID_INPUT: "Vérifiez les informations saisies.",
  BDT_NOT_FOUND: "Élément introuvable. Actualisez la page.",
  BDT_VERSION_CONFLICT:
    "Quelqu'un a enregistré une autre version entre-temps. Actualisez la page puis recommencez.",

  // Réservation
  BDT_BUS_FULL: "Il n'y a plus assez de places dans ce bus.",
  BDT_TRIP_CLOSED: "Les inscriptions pour ce voyage sont fermées.",
  BDT_TRIP_DELETED: "Ce voyage a été retiré. Contactez l'organisateur et ne payez pas.",
  BDT_TERMS_REQUIRED: "Veuillez lire et accepter les conditions de voyage.",
  BDT_COLLECTIVE_CONSENT: "Pour un groupe, confirmez que chaque passager accepte les conditions.",
  BDT_TOO_MANY_PASSENGERS: "Une réservation compte au plus cinq passagers.",
  BDT_FIRST_PASSENGER_MISMATCH:
    "Le premier passager doit être le réservataire (même nom et même téléphone).",
  BDT_INVALID_PHONE: "Saisissez un numéro à 9 chiffres.",
  BDT_INVALID_NAME: "Saisissez le prénom et le nom.",
  BDT_STOP_UNAVAILABLE: "Cet arrêt n'est pas réservable pour ce voyage.",
  BDT_FARE_CHANGED: "Le tarif a changé. Vérifiez le nouveau montant puis confirmez.",
  BDT_INVALID_BOARDING_POINT: "Choisissez un point valide pour cet arrêt.",
  BDT_BOOKER_QUOTA: "Maximum de cinq places par réservataire pour un même départ.",
  BDT_DUPLICATE_PASSENGER: "Ce passager est déjà inscrit pour ce départ.",

  // Mes billets
  BDT_LOGIN_FAILED: "Numéro ou code incorrect. Vérifiez puis réessayez.",
  BDT_SESSION_EXPIRED:
    "Votre session est terminée. Saisissez à nouveau votre numéro et votre code.",
  BDT_ALREADY_CONFIRMED:
    "Votre réservation est déjà validée : elle ne peut plus être annulée ici. Contactez l'organisateur.",
  BDT_NOT_EDITABLE: "Cette réservation ne peut plus être modifiée.",

  // Paiement par Wave
  BDT_WAVE_OFF: "Le paiement automatique n'est pas activé. Contactez l'organisateur.",
  BDT_WAVE_UNAVAILABLE: "Wave ne répond pas pour le moment. Réessayez dans un instant.",
  BDT_BOOKING_EXPIRED: "Le temps de paiement est dépassé : vos places ont été libérées.",
  BDT_PAYMENT_IN_REVIEW:
    "Votre paiement est bien arrivé. L'organisateur termine votre réservation : ne payez pas une deuxième fois.",
  BDT_AMOUNT_MISMATCH: "Le montant payé ne correspond pas au montant de la réservation.",

  // Notifications et WhatsApp
  BDT_PUSH_UNAVAILABLE: "Le service d'envoi ne répond pas pour le moment. Réessayez plus tard.",
  BDT_WHATSAPP_OFF: "L'envoi par WhatsApp n'est pas activé. Contactez l'organisateur.",

  // Voyages et lignes (administration)
  BDT_DEPARTURE_PAST: "La date de départ est déjà passée.",
  BDT_PAYMENT_LINK_REQUIRED:
    "Il faut un moyen de payer : ajoutez votre lien Wave dans « Réglages → Paiement et réservation ».",
  BDT_FARES_MISSING:
    "Cette caravane n'a pas encore de prix. Ajoutez-les avec « Modifier » avant de publier.",
  BDT_ROUTE_EXISTS: "Cette université a déjà une ligne par ces villes.",
  BDT_ROUTE_IN_USE: "Cette ligne a déjà servi à une caravane : elle ne peut pas être supprimée.",
  BDT_CAPACITY_TOO_SMALL: "Capacité insuffisante : plus de places sont déjà occupées.",
  BDT_BUS_ALREADY_SCHEDULED: "Ce bus est déjà programmé à cette heure sur ce trajet.",
  BDT_STOP_IN_USE:
    "Cet arrêt est utilisé par des passagers : il ne peut pas être renommé ni supprimé.",
  BDT_POINT_IN_USE: "Ce point est utilisé par des passagers : désactivez-le plutôt.",
  BDT_ORIGIN_LOCKED:
    "Des passagers sont inscrits : le départ, l'arrivée et le sens ne peuvent plus changer.",

  // Validation et embarquement (administration)
  BDT_NOT_VALIDABLE: "Cette réservation est annulée ou refusée : elle ne peut plus être validée.",
  BDT_NOT_CONFIRMED: "Ce passager n'est pas validé.",
  BDT_MOVE_IMPOSSIBLE:
    "Transfert impossible : choisissez un bus à venir de la même université, dans le même sens, qui dessert cet arrêt.",
  BDT_SEAT_TAKEN: "Ce numéro de place est déjà attribué dans ce bus.",
  BDT_ALREADY_BOARDED: "Ce passager a déjà embarqué.",
  BDT_REFUND_TOO_HIGH: "Le remboursement dépasse le montant versé.",
} as const;

export type ErrorCode = keyof typeof ERROR_MESSAGES;

export function isErrorCode(code: string): code is ErrorCode {
  return Object.hasOwn(ERROR_MESSAGES, code);
}

/** Détails éventuels joints par la fonction SQL. */
export interface ErrorDetails {
  old_fare?: number;
  new_fare?: number;
  stop?: string;
  free_seats?: number;
}

export function errorMessage(code: string, details?: ErrorDetails | null): string {
  if (!isErrorCode(code)) return "Une erreur est survenue. Réessayez dans un instant.";
  if (code === "BDT_FARE_CHANGED" && details?.new_fare !== undefined) {
    const ancien =
      details.old_fare !== undefined ? ` (au lieu de ${formatMoney(details.old_fare)})` : "";
    return `Le tarif${details.stop ? ` pour ${details.stop}` : ""} est maintenant de ${formatMoney(details.new_fare)}${ancien}. Vérifiez puis confirmez.`;
  }
  if (code === "BDT_BUS_FULL" && details?.free_seats !== undefined) {
    const n = details.free_seats;
    if (n === 0) return "Ce bus est complet.";
    return n === 1
      ? "Il ne reste qu'une place dans ce bus."
      : `Il ne reste que ${n} places dans ce bus.`;
  }
  return ERROR_MESSAGES[code];
}

/** Extrait le code et les détails d'une erreur Supabase. */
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
