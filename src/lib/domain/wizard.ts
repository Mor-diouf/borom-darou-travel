/**
 * Calculs de l'assistant de réservation : points possibles pour un arrêt,
 * montants, contrôle des fiches avant l'envoi. La base refait tous ces
 * contrôles ; ici, ils servent à répondre tout de suite à l'étudiant.
 */
import { remainingToPay } from "./deposit";
import { identityKey, isValidPhone, normalizePhone } from "./identity";
import type { PublicBoardingPoint, PublicTripDetail } from "./public-types";

export interface WizardRow {
  fullName: string;
  phone: string;
  stopId: string;
  boardingPointId: string;
}

export const emptyRow = (): WizardRow => ({
  fullName: "",
  phone: "",
  stopId: "",
  boardingPointId: "",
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

/** Total des tarifs, acompte à payer maintenant, reste à payer le jour du départ. */
export function totals(
  trip: Pick<PublicTripDetail, "stops">,
  rows: WizardRow[],
  deposit: number,
): { total: number; payNow: number; later: number } {
  const fares = rows.map((r) => fareOf(trip, r.stopId));
  return {
    total: fares.reduce((n, f) => n + f, 0),
    payNow: rows.length * deposit,
    later: fares.reduce((n, price) => n + remainingToPay({ price, deposit, paid: 0 }), 0),
  };
}

/** Message à afficher sous chaque champ ; objet vide si la fiche est complète. */
export type RowErrors = Partial<Record<keyof WizardRow, string>>;

/** Erreurs de chaque fiche. */
export function rowErrors(
  trip: Pick<PublicTripDetail, "origin" | "boarding_points" | "stops">,
  rows: WizardRow[],
): RowErrors[] {
  const vus = new Set<string>();
  return rows.map((r) => {
    const e: RowErrors = {};
    const nom = r.fullName.trim();
    if (nom.length < 2) e.fullName = "Saisissez le prénom et le nom.";
    if (!isValidPhone(normalizePhone(r.phone))) e.phone = "Saisissez un numéro à 9 chiffres.";
    if (fareOf(trip, r.stopId) <= 0) {
      e.stopId =
        trip.origin === "Dakar" ? "Choisissez votre lieu de montée." : "Choisissez votre arrêt.";
    } else if (!pointsForStop(trip, r.stopId).some((p) => p.id === r.boardingPointId)) {
      e.boardingPointId = "Choisissez le point d'embarquement.";
    }
    const cle = identityKey(r.phone, nom);
    if (!e.fullName && !e.phone && vus.has(cle)) {
      e.fullName = "Ce passager figure deux fois dans le groupe.";
    }
    vus.add(cle);
    return e;
  });
}
