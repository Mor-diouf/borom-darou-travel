/**
 * Échéances et compte à rebours (ARCHITECTURE §5, AUDIT §4).
 */
import { HOUR_MS, hoursBefore } from "./time";

export type CountdownTone = "ok" | "warning" | "danger" | "over";

/** Couleurs du compte à rebours (DESIGN §1.3). */
export const COUNTDOWN_COLORS: Record<CountdownTone, string> = {
  ok: "#00734b",
  warning: "#b25204",
  danger: "#b6232c",
  over: "#121212",
};

export interface Countdown {
  seconds: number;
  /** « 04:59 » */
  time: string;
  tone: CountdownTone;
}

/**
 * Temps restant avant `until`, arrondi à la seconde supérieure et plafonné à
 * la durée du délai (5 min par défaut) : une horloge d'appareil en avance
 * n'affiche jamais plus que le délai réel.
 *  > 2 min : vert · > 1 min : orange · > 0 : rouge · 0 : noir.
 */
export function countdown(until: Date, now: Date, windowMinutes = 5): Countdown {
  const max = windowMinutes * 60;
  const seconds = Math.max(0, Math.min(max, Math.ceil((until.getTime() - now.getTime()) / 1000)));
  const time = [Math.floor(seconds / 60), seconds % 60]
    .map((v) => String(v).padStart(2, "0"))
    .join(":");
  const tone: CountdownTone =
    seconds > 120 ? "ok" : seconds > 60 ? "warning" : seconds > 0 ? "danger" : "over";
  return { seconds, time, tone };
}

/** Échéances par défaut d'un voyage : acompte et solde à départ − 1 h. */
export function defaultDeadlines(departureAt: Date): {
  depositDeadline: Date;
  balanceDeadline: Date;
} {
  const h = hoursBefore(departureAt, 1);
  return { depositDeadline: h, balanceDeadline: h };
}

/** Heure de rassemblement (départ − 2 h par défaut) et préavis (départ − 12 h). */
export function gatheringAt(departureAt: Date, gatheringHours = 2): Date {
  return hoursBefore(departureAt, gatheringHours);
}

export function noticeAt(departureAt: Date, noticeHours = 12): Date {
  return hoursBefore(departureAt, noticeHours);
}

/** Fin du délai de paiement d'une nouvelle réservation. */
export function payUntil(createdAt: Date, windowMinutes: number): Date {
  return new Date(createdAt.getTime() + windowMinutes * 60_000);
}

/** Vrai si les inscriptions sont encore ouvertes. */
export function registrationOpen(
  trip: {
    registrationClosesAt: Date;
    departureAt: Date;
    isPublished: boolean;
    deletedAt: Date | null;
  },
  now: Date,
): boolean {
  return (
    trip.isPublished &&
    trip.deletedAt === null &&
    trip.registrationClosesAt.getTime() > now.getTime() &&
    trip.departureAt.getTime() > now.getTime()
  );
}

export { HOUR_MS };
