/**
 * Ce que « Mes billets » et l'écran de paiement affichent d'une réservation.
 * Le statut vient de la base ; on vérifie seulement ici qu'une réservation en
 * attente n'a pas expiré depuis la dernière lecture (téléphone hors connexion).
 */
import type { MyBooking, MyPassenger } from "./booking-types";
import type { StatusCode } from "./status";
import { HOUR_MS } from "./time";

type Fiche = Pick<MyPassenger, "status" | "expires_at">;

export function liveStatus(p: Fiche, now: Date): StatusCode {
  return p.status === "pending" && new Date(p.expires_at) <= now ? "expired" : p.status;
}

/** Du plus urgent au moins utile : le premier présent dans le groupe l'emporte. */
const PRIORITE: StatusCode[] = [
  "pending",
  "confirmed",
  "boarded",
  "expired",
  "refused",
  "cancelled",
];

/** Statut de la réservation entière. */
export function bookingStatus(b: { passengers: Fiche[] }, now: Date): StatusCode {
  const statuts = b.passengers.map((p) => liveStatus(p, now));
  return PRIORITE.find((s) => statuts.includes(s)) ?? "cancelled";
}

/** Ce qu'il reste à payer pour réserver, pour tous les passagers en attente. */
export interface PendingPayment {
  /** Tarif entier. */
  full: number;
  /** Acompte ; égal à `full` quand les tarifs sont trop petits pour un acompte. */
  deposit: number;
  /** Ce que l'étudiant a choisi. */
  payDeposit: boolean;
  count: number;
  until: Date;
  /** Lien Wave, sans montant (mode manuel). */
  url: string | null;
}

/** null si plus rien n'est en attente. */
export function pendingPayment(
  b: Pick<MyBooking, "passengers" | "pay_deposit">,
  now: Date,
): PendingPayment | null {
  const attente = b.passengers.filter((p) => liveStatus(p, now) === "pending");
  if (attente.length === 0) return null;
  return {
    full: attente.reduce((n, p) => n + p.price, 0),
    deposit: attente.reduce((n, p) => n + p.deposit, 0),
    payDeposit: b.pay_deposit,
    count: attente.length,
    until: new Date(Math.min(...attente.map((p) => new Date(p.expires_at).getTime()))),
    url: attente[0]!.trip.payment_url,
  };
}

/** Voyage à venir et réservation encore utile ; le reste va dans l'historique. */
export function isCurrent(b: MyBooking, now: Date): boolean {
  const depart = Math.max(...b.passengers.map((p) => new Date(p.trip.departure_at).getTime()));
  return (
    now.getTime() < depart + 24 * HOUR_MS &&
    !["cancelled", "refused"].includes(bookingStatus(b, now))
  );
}
