/**
 * Calculs de l'assistant de réservation (côté navigateur), mêmes règles que
 * passenger_reserve() : points valides par arrêt, montants, acompte possible,
 * contrôle des fiches avant envoi. Module pur, testé dans tests/unit/wizard.test.ts.
 */
import { isValidPhone, normalizeName, normalizePhone } from "./identity";
import { amountToPayNow, depositAvailable } from "./payments";
import type { PublicBoardingPoint, PublicTripDetail } from "./public-types";
import type { PaymentPlan } from "./types";

export interface WizardRow {
  fullName: string;
  phone: string;
  stopId: string;
  boardingPointId: string;
  requestedSeat: number | null;
}

export const emptyRow = (): WizardRow => ({
  fullName: "",
  phone: "",
  stopId: "",
  boardingPointId: "",
  requestedSeat: null,
});

/** Points de montée valides : lieu de départ (Ziguinchor) ou points de l'arrêt (Dakar). */
export function pointsForStop(
  trip: Pick<PublicTripDetail, "origin" | "boarding_points">,
  stopId: string,
): PublicBoardingPoint[] {
  return trip.boarding_points
    .filter((b) => (trip.origin === "Ziguinchor" ? b.stop_id === null : b.stop_id === stopId))
    .sort((a, b) => a.position - b.position);
}

/** Arrêt choisi : le point est réinitialisé, ou fixé s'il n'y en a qu'un. */
export function withStop(
  trip: Pick<PublicTripDetail, "origin" | "boarding_points">,
  row: WizardRow,
  stopId: string,
): WizardRow {
  const points = pointsForStop(trip, stopId);
  const garde = points.some((p) => p.id === row.boardingPointId);
  return {
    ...row,
    stopId,
    boardingPointId: garde ? row.boardingPointId : points.length === 1 ? points[0]!.id : "",
  };
}

export function fareOf(trip: Pick<PublicTripDetail, "stops">, stopId: string): number {
  return trip.stops.find((s) => s.id === stopId)?.fare ?? 0;
}

export function totals(
  trip: Pick<PublicTripDetail, "stops" | "deposit_amount">,
  rows: WizardRow[],
  plan: PaymentPlan,
): { total: number; payNow: number; later: number } {
  const fares = rows.map((r) => fareOf(trip, r.stopId));
  const total = fares.reduce((a, b) => a + b, 0);
  const payNow = fares.reduce(
    (a, price) => a + amountToPayNow({ price, paid: 0 }, plan, trip.deposit_amount),
    0,
  );
  return { total, payNow, later: total - payNow };
}

export function depositPossible(
  trip: Pick<PublicTripDetail, "stops" | "deposit_amount" | "deposit_deadline">,
  rows: WizardRow[],
  waitlist: boolean,
  now: Date,
): boolean {
  return depositAvailable({
    now,
    depositDeadline: new Date(trip.deposit_deadline),
    waitlisted: waitlist,
    fares: rows.map((r) => fareOf(trip, r.stopId)).filter((f) => f > 0),
    depositAmount: trip.deposit_amount,
  });
}

/** Erreur de chaque fiche (null si la fiche est complète). */
export function rowErrors(
  trip: Pick<PublicTripDetail, "origin" | "boarding_points" | "stops">,
  rows: WizardRow[],
): (string | null)[] {
  const vus = new Set<string>();
  return rows.map((r) => {
    const nom = r.fullName.trim();
    if (nom.length < 2) return "Saisissez le prénom et le nom.";
    if (!isValidPhone(normalizePhone(r.phone))) return "Saisissez un numéro à 9 chiffres.";
    if (fareOf(trip, r.stopId) <= 0) return "Choisissez un arrêt.";
    if (!pointsForStop(trip, r.stopId).some((p) => p.id === r.boardingPointId)) {
      return "Choisissez le point d'embarquement.";
    }
    const cle = `${normalizePhone(r.phone)}|${normalizeName(nom)}`;
    if (vus.has(cle)) return "Ce passager figure deux fois dans le groupe.";
    vus.add(cle);
    return null;
  });
}

/** Sièges demandés qui ne sont plus libres sur le plan (après actualisation). */
export function staleSeatRequests(
  trip: Pick<PublicTripDetail, "seats">,
  rows: WizardRow[],
): number[] {
  const libres = new Set(
    trip.seats.filter((s) => s.state === "free" || s.state === "requested").map((s) => s.seat_no),
  );
  return rows.map((r) => r.requestedSeat).filter((s): s is number => s !== null && !libres.has(s));
}
