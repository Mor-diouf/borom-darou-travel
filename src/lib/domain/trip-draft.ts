/** Formulaire d'une caravane : valeurs saisies, contrôle, et ce qui part vers la base. */
import type { AdminTrip } from "./admin-types";
import { dakarToInstant, hoursBefore, HOUR_MS } from "./time";
import type { Direction } from "./types";

export interface TripDraft {
  universityId: string;
  /** Ligne : ses arrêts, ses points et ses tarifs sont ceux du voyage. */
  routeId: string;
  direction: Direction;
  bus: string;
  date: string;
  time: string;
  boarding: string;
  /** Fin des inscriptions, en heures avant le départ. */
  closesBefore: string;
  capacity: string;
  /** Lien Wave, en mode manuel seulement. */
  paymentUrl: string;
}

export type DraftErrors = Partial<Record<keyof TripDraft, string>>;

/** `linkNeeded` : paiement manuel, où chaque caravane publiée a son lien Wave. */
export function draftErrors(
  d: TripDraft,
  publish: boolean,
  linkNeeded: boolean,
  now: Date,
): DraftErrors {
  const e: DraftErrors = {};
  if (!d.routeId) e.routeId = "Choisissez le trajet.";
  if (!d.bus.trim()) e.bus = "Donnez un nom au bus.";
  if (!d.date) e.date = "Choisissez la date.";
  if (!d.time) e.time = "Choisissez l'heure.";
  if (d.date && d.time && dakarToInstant(d.date, d.time) <= now) {
    e.date = "Cette date est déjà passée.";
  }
  if (!d.boarding) e.boarding = "Choisissez l'heure.";
  const places = Number(d.capacity);
  if (!Number.isInteger(places) || places < 1 || places > 200) e.capacity = "Entre 1 et 200.";
  const lien = d.paymentUrl.trim();
  if (lien && !/^https:\/\/\S+$/.test(lien)) {
    e.paymentUrl = "Le lien doit commencer par https://";
  } else if (!lien && publish && linkNeeded) {
    e.paymentUrl = "Ajoutez le lien Wave pour publier la caravane.";
  }
  return e;
}

/** Champs du voyage, communs à la création et à la modification. */
export function tripPayload(d: TripDraft) {
  const depart = dakarToInstant(d.date, d.time);
  return {
    bus_label: d.bus.trim(),
    route_id: d.routeId,
    direction: d.direction,
    departure_at: depart.toISOString(),
    boarding_time: d.boarding,
    registration_closes_at: hoursBefore(depart, Number(d.closesBefore)).toISOString(),
    capacity: Number(d.capacity),
    payment_url: d.paymentUrl.trim() || null,
  };
}

/** Champs du formulaire à partir d'un voyage existant (heure de Dakar = UTC). */
export function draftOf(t: AdminTrip): TripDraft {
  const iso = new Date(t.departure_at).toISOString();
  const avant =
    (new Date(t.departure_at).getTime() - new Date(t.registration_closes_at).getTime()) / HOUR_MS;
  return {
    universityId: t.university_id,
    routeId: t.route_id,
    direction: t.direction,
    bus: t.bus_label,
    date: iso.slice(0, 10),
    time: iso.slice(11, 16),
    boarding: t.boarding_time.slice(0, 5),
    closesBefore: String(avant),
    capacity: String(t.capacity),
    paymentUrl: t.payment_url ?? "",
  };
}
