/**
 * Voyages : tri des bus et indicateurs (ARCHITECTURE §5 « Indicateurs »).
 */
import type { AllocationKind, PassengerState } from "./types";

/** Numéro du bus extrait du libellé (« Bus 12 » → 12), comme la colonne bus_number. */
export function busNumber(label: string): number | null {
  const m = /\d+/.exec(label);
  return m ? Number(m[0].slice(0, 6)) : null;
}

/** Tri : numéro de bus (Bus 2 avant Bus 10), puis date de départ, puis libellé. */
export function compareTrips(
  a: { busLabel: string; departureAt: Date },
  b: { busLabel: string; departureAt: Date },
): number {
  const na = busNumber(a.busLabel) ?? Number.MAX_SAFE_INTEGER;
  const nb = busNumber(b.busLabel) ?? Number.MAX_SAFE_INTEGER;
  return (
    na - nb ||
    a.departureAt.getTime() - b.departureAt.getTime() ||
    a.busLabel.localeCompare(b.busLabel, "fr", { numeric: true })
  );
}

export interface SummaryInput {
  capacity: number;
  blockedSeats: number;
  passengers: {
    state: PassengerState;
    paid: number;
    price: number;
    hasPendingDeclaration: boolean;
  }[];
  /** Montants des versements non annulés. */
  payments: number[];
  /** Montants des remboursements consignés. */
  refunds: number[];
  /** Répartitions des versements non annulés. */
  allocations: { kind: AllocationKind; amount: number }[];
}

export interface TripSummary {
  capacity: number;
  blocked: number;
  /** Assis et soldés. */
  confirmed: number;
  /** Assis avec un acompte. */
  deposit: number;
  free: number;
  /** Encaissé = versements − remboursements. */
  collected: number;
  /** Somme des acomptes (répartitions de type acompte) — corrige B7. */
  deposits: number;
  /** Soldes restant dus par les passagers assis. */
  balanceDue: number;
  pendingDeclarations: number;
  waitlisted: number;
  noSeat: number;
}

export function tripSummary(i: SummaryInput): TripSummary {
  const seated = i.passengers.filter((p) => p.state === "seated");
  const confirmed = seated.filter((p) => p.paid >= p.price).length;
  const deposit = seated.length - confirmed;
  const sum = (xs: number[]) => xs.reduce((n, x) => n + x, 0);
  return {
    capacity: i.capacity,
    blocked: i.blockedSeats,
    confirmed,
    deposit,
    free: i.capacity - i.blockedSeats - seated.length,
    collected: sum(i.payments) - sum(i.refunds),
    deposits: sum(i.allocations.filter((a) => a.kind === "deposit").map((a) => a.amount)),
    balanceDue: sum(seated.map((p) => Math.max(0, p.price - p.paid))),
    pendingDeclarations: i.passengers.filter(
      (p) => p.hasPendingDeclaration && p.state !== "cancelled",
    ).length,
    waitlisted: i.passengers.filter((p) => p.state === "waitlisted").length,
    noSeat: i.passengers.filter((p) => p.state === "paid_no_seat").length,
  };
}

/** Seuils d'alerte de remplissage, du plus critique au moins critique (AUDIT §4.13). */
export const FILL_ALERTS: readonly { threshold: number; title: string }[] = [
  { threshold: 0, title: "Bus complet" },
  { threshold: 2, title: "Dernières places" },
  { threshold: 5, title: "Dernières disponibilités" },
  { threshold: 10, title: "Bus bientôt complet" },
];

/** Alerte à émettre quand les places libres passent de `before` à `after` (une seule, la plus critique). */
export function fillAlert(before: number, after: number): string | null {
  for (const a of FILL_ALERTS) {
    if (before > a.threshold && after <= a.threshold) return a.title;
  }
  return null;
}
