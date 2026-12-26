/** Formulaire d'une caravane : valeurs saisies, contrôle, et ce qui part vers la base. */
import type { AdminTrip } from "./admin-types";
import { routeError, routePayload, type RouteDraft } from "./route-draft";
import { dakarToInstant, hoursBefore, HOUR_MS } from "./time";
import type { Direction } from "./types";

export interface TripDraft extends RouteDraft {
  bus: string;
  date: string;
  time: string;
  boarding: string;
  /** Fin des inscriptions, en heures avant le départ. */
  closesBefore: string;
  capacity: string;
}

/** « route » : le premier problème du trajet. */
export type DraftErrors = Partial<
  Record<"route" | "bus" | "date" | "time" | "boarding" | "capacity", string>
>;

/** Heure d'embarquement proposée. */
export const BOARDING: Record<Direction, string> = { to_campus: "15:30", from_campus: "17:30" };

/** `campus` : la ville de l'université. */
export function draftErrors(d: TripDraft, campus: string, now: Date): DraftErrors {
  const e: DraftErrors = {};
  const trajet = routeError(d, campus);
  if (trajet) e.route = trajet;
  if (!d.bus.trim()) e.bus = "Donnez un nom au bus.";
  if (!d.date) e.date = "Choisissez la date.";
  if (!d.time) e.time = "Choisissez l'heure.";
  if (d.date && d.time && dakarToInstant(d.date, d.time) <= now) {
    e.date = "Cette date est déjà passée.";
  }
  if (!d.boarding) e.boarding = "Choisissez l'heure.";
  const places = Number(d.capacity);
  if (!Number.isInteger(places) || places < 1 || places > 200) e.capacity = "Entre 1 et 200.";
  return e;
}

/** Champs du voyage, communs à la création et à la modification. */
export function tripPayload(d: TripDraft) {
  const depart = dakarToInstant(d.date, d.time);
  return {
    ...routePayload(d),
    bus_label: d.bus.trim(),
    departure_at: depart.toISOString(),
    boarding_time: d.boarding,
    registration_closes_at: hoursBefore(depart, Number(d.closesBefore)).toISOString(),
    capacity: Number(d.capacity),
  };
}

/** Champs du formulaire à partir d'un voyage existant (heure de Dakar = UTC). */
export function draftOf(
  t: AdminTrip,
  trajet: Pick<RouteDraft, "end" | "stops" | "campus">,
): TripDraft {
  const iso = new Date(t.departure_at).toISOString();
  const avant =
    (new Date(t.departure_at).getTime() - new Date(t.registration_closes_at).getTime()) / HOUR_MS;
  return {
    ...trajet,
    universityId: t.university_id,
    direction: t.direction,
    bus: t.bus_label,
    date: iso.slice(0, 10),
    time: iso.slice(11, 16),
    boarding: t.boarding_time.slice(0, 5),
    closesBefore: String(avant),
    capacity: String(t.capacity),
  };
}
