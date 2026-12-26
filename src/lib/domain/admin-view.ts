/** Calculs des pages de l'administration : regrouper, trier, nommer. */
import type { AdminPassenger, AdminTrip } from "./admin-types";
import { amountDue } from "./amounts";
import { errorMessage } from "./errors";
import { HOUR_MS } from "./time";

/** Une réservation de « À valider », avec ses passagers qui attendent encore. */
export interface ToValidate {
  id: string;
  booker_name: string;
  /** Numéro à chercher dans le compte Wave. */
  payer: string;
  passengers: AdminPassenger[];
  /** Montant à trouver dans Wave, d'après le choix de l'étudiant. */
  amount: number;
  /** Première heure limite du groupe. */
  until: Date;
}

/** Regroupe les passagers par réservation ; celles qui expirent le plus tôt d'abord. */
export function toValidate(rows: AdminPassenger[]): ToValidate[] {
  const groupes = Map.groupBy(rows, (p) => p.booking_id);
  return [...groupes.values()]
    .map((passengers) => {
      const p = passengers[0]!;
      return {
        id: p.booking_id,
        booker_name: p.booker_name,
        payer: p.payer_phone ?? p.booker_phone,
        passengers,
        amount: passengers.reduce((n, x) => n + amountDue(x, x.pay_deposit), 0),
        until: new Date(Math.min(...passengers.map((x) => new Date(x.expires_at).getTime()))),
      };
    })
    .sort((a, b) => a.until.getTime() - b.until.getTime());
}

/** Pourquoi un paiement Wave n'a pas donné de billet, et quoi faire. */
export function waveProblem(code: string): string {
  switch (code) {
    case "BDT_BUS_FULL":
      return "Payé après le délai, et le bus s'est rempli. Changez l'étudiant de bus puis validez, ou remboursez dans Wave.";
    case "BDT_ALREADY_CONFIRMED":
      return "Réservation déjà payée : remboursez ce second paiement dans Wave.";
    case "BDT_NOT_VALIDABLE":
      return "Réservation annulée ou refusée avant le paiement : remboursez dans Wave.";
    case "BDT_AMOUNT_MISMATCH":
      return "Le tarif a changé pendant le paiement. Vérifiez le montant, puis validez ou remboursez dans Wave.";
    case "BDT_TRIP_DELETED":
      return "La caravane est à la corbeille. Changez l'étudiant de bus puis validez, ou remboursez dans Wave.";
    default:
      return `${errorMessage(code)} Validez si tout est en ordre, ou remboursez dans Wave.`;
  }
}

export type TripState = "draft" | "open" | "closed" | "full" | "past" | "deleted";

export const TRIP_STATE: Record<TripState, { label: string; className: string }> = {
  open: { label: "En vente", className: "bg-success-soft text-success" },
  draft: { label: "Brouillon", className: "bg-warning-soft text-warning" },
  full: { label: "Complet", className: "bg-info-soft text-info" },
  closed: { label: "Inscriptions closes", className: "bg-slate-100 text-slate-700" },
  past: { label: "Terminé", className: "bg-slate-100 text-slate-700" },
  deleted: { label: "Corbeille", className: "bg-error-soft text-error" },
};

export function tripState(t: AdminTrip, now: Date): TripState {
  if (t.deleted_at) return "deleted";
  if (new Date(t.departure_at) <= now) return "past";
  if (!t.is_published) return "draft";
  if (new Date(t.registration_closes_at) <= now) return "closed";
  return t.free_seats === 0 ? "full" : "open";
}

/** Un voyage reste « à venir » jusqu'au lendemain du départ (dernières corrections). */
export function isUpcoming(t: AdminTrip, now: Date): boolean {
  return !t.deleted_at && new Date(t.departure_at).getTime() > now.getTime() - 24 * HOUR_MS;
}

/** « Bus 2 » → « Bus 3 » : nom proposé pour la caravane suivante. */
export function nextBusLabel(trips: Pick<AdminTrip, "bus_number">[]): string {
  return `Bus ${Math.max(0, ...trips.map((t) => t.bus_number ?? 0)) + 1}`;
}

/** Même règle que private.sans_accents : « Ndèye » → « ndeye ». */
export function sansAccents(texte: string): string {
  return texte.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
}

/** « Awa Diop » → « AD ». */
export function initials(nom: string): string {
  const mots = nom.trim().split(/\s+/);
  return ((mots[0]?.[0] ?? "") + (mots.length > 1 ? (mots.at(-1)?.[0] ?? "") : "")).toUpperCase();
}
