/**
 * Dates et heures. Tout est stocké en UTC (timestamptz) et affiché à l'heure
 * de Dakar (UTC+0 toute l'année, sans heure d'été). Une seule source de
 * formatage pour tout le site (corrige B11 et B14).
 */

export const TIME_ZONE = "Africa/Dakar";
export const HOUR_MS = 3_600_000;
export const MINUTE_MS = 60_000;

const dayFormat = new Intl.DateTimeFormat("fr-FR", {
  timeZone: TIME_ZONE,
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});

const dayMonthFormat = new Intl.DateTimeFormat("fr-FR", {
  timeZone: TIME_ZONE,
  weekday: "long",
  day: "numeric",
  month: "long",
});

const shortFormat = new Intl.DateTimeFormat("fr-FR", {
  timeZone: TIME_ZONE,
  weekday: "short",
  day: "numeric",
  month: "short",
});

const timeFormat = new Intl.DateTimeFormat("fr-FR", {
  timeZone: TIME_ZONE,
  hour: "2-digit",
  minute: "2-digit",
});

function capitaliser(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** « 1 janvier » → « 1er janvier » (usage français). */
function premier(s: string): string {
  return s.replace(/(^|\s)1(\s)/, "$11er$2");
}

function valide(d: Date | string | number): Date | null {
  const date = d instanceof Date ? d : new Date(d);
  return Number.isFinite(date.getTime()) ? date : null;
}

/** « Vendredi 1er janvier 2027 à 00 h 00 » */
export function formatLongDateTime(d: Date | string | number): string {
  const date = valide(d);
  return date ? `${formatLongDate(date)} à\u00a0${formatTime(date)}` : "Date à préciser";
}

/** « Vendredi 1er janvier 2027 » */
export function formatLongDate(d: Date | string | number): string {
  const date = valide(d);
  return date ? capitaliser(premier(dayFormat.format(date))) : "Date à préciser";
}

/** « Jeudi 31 décembre » (cartes de départ, billets) */
export function formatDay(d: Date | string | number): string {
  const date = valide(d);
  return date ? capitaliser(premier(dayMonthFormat.format(date))) : "Date à préciser";
}

/** « 17 h 30 », avec des espaces insécables : l'heure n'est jamais coupée en deux lignes. */
export function formatTime(d: Date | string | number): string {
  const date = valide(d);
  if (!date) return "--";
  return timeFormat.format(date).replace(":", "\u00a0h\u00a0");
}

/** « Sam. 19 déc. · 17 h 30 » (cartes de voyage) */
export function formatShortDateTime(d: Date | string | number): string {
  const date = valide(d);
  if (!date) return "Date à préciser";
  return `${capitaliser(premier(shortFormat.format(date)))} · ${formatTime(date)}`;
}

/** Heure « HH:MM » (colonne time de la base) → « 17 h 30 ». */
export function formatClock(hhmm: string): string {
  const m = /^(\d{2}):(\d{2})/.exec(hhmm);
  return m ? `${m[1]}\u00a0h\u00a0${m[2]}` : hhmm;
}

/**
 * Date et heure saisies à Dakar (« 2027-01-10 », « 18:00 ») → instant UTC.
 * Dakar étant à UTC+0, la conversion est directe, mais elle reste centralisée ici.
 */
export function dakarToInstant(date: string, time: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) {
    throw new Error("Date ou heure invalide.");
  }
  const d = new Date(`${date}T${time}:00Z`);
  if (!Number.isFinite(d.getTime())) throw new Error("Date ou heure invalide.");
  return d;
}

/** Instant situé `heures` avant `d`. */
export function hoursBefore(d: Date, heures: number): Date {
  return new Date(d.getTime() - heures * HOUR_MS);
}
