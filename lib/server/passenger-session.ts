import "server-only";

import { cookies } from "next/headers";

import { SESSION_TTL_SECONDS, signSession, verifySession } from "@/lib/security/token";
import { serverEnv } from "@/lib/server/env";

/**
 * Session « Mes billets » (ARCHITECTURE §8.2) : cookie httpOnly signé
 * contenant uniquement les identifiants de réservation ouverts, 12 h.
 * Le code confidentiel n'est jamais stocké dans le cookie.
 */
const COOKIE = "bdt_passenger";

/** Réservations accessibles par ce navigateur (liste vide si aucune session). */
export async function sessionBookingIds(): Promise<string[]> {
  const jar = await cookies();
  return verifySession(jar.get(COOKIE)?.value, serverEnv().PASSENGER_SESSION_SECRET) ?? [];
}

/** Ajoute des réservations à la session (Server Action uniquement). */
export async function addSessionBookings(ids: string[]): Promise<void> {
  const actuels = await sessionBookingIds();
  const jar = await cookies();
  jar.set(COOKIE, signSession([...actuels, ...ids], serverEnv().PASSENGER_SESSION_SECRET), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
}

/** Ferme la session sur ce navigateur. */
export async function clearSession(): Promise<void> {
  (await cookies()).delete(COOKIE);
}

/** Vrai si la réservation fait partie de la session. */
export async function sessionHasBooking(bookingId: string): Promise<boolean> {
  return (await sessionBookingIds()).includes(bookingId);
}
