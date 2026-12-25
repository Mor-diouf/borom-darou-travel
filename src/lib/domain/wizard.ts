/**
 * Calculs de l'assistant de réservation : points possibles pour un arrêt,
 * montants, contrôle des fiches avant l'envoi. La base refait tous ces
 * contrôles ; ici, ils servent à répondre tout de suite à l'étudiant.
 *
 *   aller  : on choisit son arrêt, puis le point où l'on MONTE ;
 *   retour : on choisit son arrêt, puis le point où l'on DESCEND. On monte au
 *            lieu de rendez-vous de l'université.
 */
import { identityKey, isValidPhone, normalizePhone } from "./identity";
import type { PublicBoardingPoint, PublicStop, PublicTripDetail } from "./public-types";

export interface WizardRow {
  fullName: string;
  phone: string;
  stopId: string;
  boardingPointId: string;
  /** Vide à l'aller, et au retour si l'arrêt n'a pas de lieu précis. */
  dropoffPointId: string;
}

export const emptyRow = (): WizardRow => ({
  fullName: "",
  phone: "",
  stopId: "",
  boardingPointId: "",
  dropoffPointId: "",
});

type Points = Pick<PublicTripDetail, "direction" | "boarding_points">;
type Voyage = Points & Pick<PublicTripDetail, "stops">;

const pointsDe = (
  trip: Pick<Points, "boarding_points">,
  stopId: string | null,
): PublicBoardingPoint[] =>
  trip.boarding_points.filter((b) => b.stop_id === stopId).sort((a, b) => a.position - b.position);

/** Où l'on peut monter pour cet arrêt. */
export function boardingPoints(trip: Points, stopId: string): PublicBoardingPoint[] {
  return pointsDe(trip, trip.direction === "to_campus" ? stopId : null);
}

/** Où l'on peut descendre : seulement au retour. */
export function dropoffPoints(trip: Points, stopId: string): PublicBoardingPoint[] {
  return trip.direction === "to_campus" ? [] : pointsDe(trip, stopId);
}

/** Garde le point déjà choisi s'il convient encore ; choisit d'office un point unique. */
function choisir(points: PublicBoardingPoint[], actuel: string): string {
  if (points.some((p) => p.id === actuel)) return actuel;
  return points.length === 1 ? points[0]!.id : "";
}

export function withStop(trip: Points, row: WizardRow, stopId: string): WizardRow {
  return {
    ...row,
    stopId,
    boardingPointId: choisir(boardingPoints(trip, stopId), row.boardingPointId),
    dropoffPointId: choisir(dropoffPoints(trip, stopId), row.dropoffPointId),
  };
}

/** Tarif d'un passager : celui du point choisi, sinon celui de l'arrêt. */
export function fareOf(
  trip: Voyage,
  row: Pick<WizardRow, "stopId" | "boardingPointId" | "dropoffPointId">,
): number {
  const arret = trip.stops.find((s) => s.id === row.stopId);
  if (!arret) return 0;
  const point = trip.boarding_points.find(
    (b) => b.stop_id === arret.id && [row.boardingPointId, row.dropoffPointId].includes(b.id),
  );
  return point?.fare ?? arret.fare;
}

/** Tarifs d'un arrêt : ils peuvent changer d'un point à l'autre. */
export function stopFares(
  trip: Pick<PublicTripDetail, "boarding_points">,
  stop: PublicStop,
): { min: number; max: number } {
  const points = pointsDe(trip, stop.id).map((p) => p.fare ?? stop.fare);
  const tarifs = points.length > 0 ? points : [stop.fare];
  return { min: Math.min(...tarifs), max: Math.max(...tarifs) };
}

/** Montant à payer pour tout le groupe. */
export function totalOf(trip: Voyage, rows: WizardRow[]): number {
  return rows.reduce((n, r) => n + fareOf(trip, r), 0);
}

/** Message à afficher sous chaque champ ; objet vide si la fiche est complète. */
export type RowErrors = Partial<Record<keyof WizardRow, string>>;

/** Erreurs de chaque fiche. */
export function rowErrors(trip: Voyage, rows: WizardRow[]): RowErrors[] {
  const vus = new Set<string>();
  return rows.map((r) => {
    const e: RowErrors = {};
    const nom = r.fullName.trim();
    if (nom.length < 2) e.fullName = "Saisissez le prénom et le nom.";
    if (!isValidPhone(normalizePhone(r.phone))) e.phone = "Saisissez un numéro à 9 chiffres.";
    if (fareOf(trip, r) <= 0) {
      e.stopId =
        trip.direction === "to_campus"
          ? "Choisissez votre lieu d'embarquement."
          : "Choisissez votre destination.";
    } else {
      if (!boardingPoints(trip, r.stopId).some((p) => p.id === r.boardingPointId)) {
        e.boardingPointId = "Choisissez le point d'embarquement.";
      }
      const descente = dropoffPoints(trip, r.stopId);
      if (descente.length > 0 && !descente.some((p) => p.id === r.dropoffPointId)) {
        e.dropoffPointId = "Choisissez le point de descente.";
      }
    }
    const cle = identityKey(r.phone, nom);
    if (!e.fullName && !e.phone && vus.has(cle)) {
      e.fullName = "Ce passager figure deux fois dans le groupe.";
    }
    vus.add(cle);
    return e;
  });
}
