/** Formulaire d'une caravane : valeurs saisies, contrôle, et ce qui part vers la base. */
import type { AdminTrip } from "./admin-types";
import { dakarToInstant, hoursBefore, HOUR_MS } from "./time";
import type { Origin } from "./types";

export interface StopDraft {
  /** Repère dans la page ; `id` n'existe que si l'arrêt est déjà enregistré. */
  key: string;
  id?: string;
  name: string;
  fare: string;
}

export interface PointDraft {
  key: string;
  id?: string;
  /** Arrêt de montée depuis Dakar ; null depuis Ziguinchor (lieu de départ commun). */
  stopKey: string | null;
  name: string;
  is_active: boolean;
}

export interface TripDraft {
  origin: Origin;
  bus: string;
  date: string;
  time: string;
  boarding: string;
  /** Fin des inscriptions, en heures avant le départ. */
  closesBefore: string;
  capacity: string;
  paymentUrl: string;
  stops: StopDraft[];
  points: PointDraft[];
}

export type DraftErrors = Partial<Record<keyof TripDraft, string>>;

export function draftErrors(d: TripDraft, publish: boolean, now: Date): DraftErrors {
  const e: DraftErrors = {};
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
  } else if (!lien && publish) {
    e.paymentUrl = "Ajoutez le lien de paiement pour publier la caravane.";
  }
  const noms = d.stops.map((s) => s.name.trim().toLowerCase());
  if (noms.length === 0) e.stops = "Ajoutez au moins un arrêt.";
  else if (noms.includes("")) e.stops = "Un arrêt n'a pas de nom.";
  else if (new Set(noms).size < noms.length) e.stops = "Deux arrêts portent le même nom.";
  else if (d.stops.some((s) => !/^\d{1,6}$/.test(s.fare))) e.stops = "Un tarif n'est pas valable.";
  if (d.points.some((p) => !p.name.trim())) e.points = "Un point d'embarquement n'a pas de nom.";
  else if (d.origin === "Ziguinchor" && d.points.length === 0) {
    e.points = "Ajoutez le lieu de départ.";
  }
  return e;
}

/** Champs du voyage, communs à la création et à la modification. */
export function tripPayload(d: TripDraft) {
  const depart = dakarToInstant(d.date, d.time);
  return {
    bus_label: d.bus.trim(),
    origin: d.origin,
    departure_at: depart.toISOString(),
    boarding_time: d.boarding,
    registration_closes_at: hoursBefore(depart, Number(d.closesBefore)).toISOString(),
    capacity: Number(d.capacity),
    payment_url: d.paymentUrl.trim() || null,
  };
}

/** Itinéraire d'une NOUVELLE caravane : les points sont reliés aux arrêts par leur nom. */
export function routePayload(d: TripDraft) {
  const nom = (key: string | null) => d.stops.find((s) => s.key === key)?.name.trim() ?? null;
  return {
    stops: d.stops.map((s) => ({ name: s.name.trim(), fare: Number(s.fare) })),
    points: d.points.map((p) => ({ stop: nom(p.stopKey), name: p.name.trim() })),
  };
}

/** Champs du formulaire à partir d'un voyage existant (heure de Dakar = UTC). */
export function draftOf(t: AdminTrip): Omit<TripDraft, "stops" | "points"> {
  const iso = new Date(t.departure_at).toISOString();
  const avant =
    (new Date(t.departure_at).getTime() - new Date(t.registration_closes_at).getTime()) / HOUR_MS;
  return {
    origin: t.origin,
    bus: t.bus_label,
    date: iso.slice(0, 10),
    time: iso.slice(11, 16),
    boarding: t.boarding_time.slice(0, 5),
    closesBefore: String(avant),
    capacity: String(t.capacity),
    paymentUrl: t.payment_url ?? "",
  };
}
