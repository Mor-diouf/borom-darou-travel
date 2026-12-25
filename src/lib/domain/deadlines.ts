/**
 * Heures importantes d'un voyage et d'une réservation (ARCHITECTURE V1.5).
 */
import type { PublicSettings } from "./public-types";
import { HOUR_MS, hoursBefore } from "./time";

/** Heure de rassemblement : 2 h avant le départ, réglable. */
export function gatheringAt(departureAt: Date, gatheringHours = 2): Date {
  return hoursBefore(departureAt, gatheringHours);
}

/**
 * Heure limite de validation : création + délai (4 h, réglable), sans jamais
 * dépasser le départ. La base fait le même calcul ; ici, il sert à l'annoncer
 * AVANT la réservation (« Place gardée jusqu'à… »).
 */
export function bookingExpiresAt(createdAt: Date, departureAt: Date, expiryHours: number): Date {
  return new Date(Math.min(createdAt.getTime() + expiryHours * HOUR_MS, departureAt.getTime()));
}

type Delais = Pick<PublicSettings, "wave_auto" | "booking_expiry_hours">;

/**
 * Durée pendant laquelle les places sont gardées, en heures. La même que
 * private.hold_until dans la base : 30 minutes quand Wave confirme tout seul.
 */
export function holdHours(s: Delais): number {
  return s.wave_auto ? 0.5 : s.booking_expiry_hours;
}

/** « 30 minutes » ou « 4 heures » */
export function holdLabel(s: Delais): string {
  const h = holdHours(s);
  return h < 1 ? `${h * 60} minutes` : `${h} heure${h > 1 ? "s" : ""}`;
}

/** Temps restant : « 3 h 05 », « 12 min », ou null si l'heure est passée. */
export function timeLeft(until: Date, now: Date): string | null {
  const ms = until.getTime() - now.getTime();
  if (ms <= 0) return null;
  // Arrondi à la minute supérieure : on n'affiche jamais « 0 min ».
  const minutes = Math.ceil(ms / 60_000);
  const h = Math.floor(minutes / 60);
  return h > 0 ? `${h} h ${String(minutes % 60).padStart(2, "0")}` : `${minutes} min`;
}
