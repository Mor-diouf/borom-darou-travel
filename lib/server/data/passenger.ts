import "server-only";

import type { Booking } from "@/lib/domain/public-types";
import { sessionBookingIds } from "@/lib/server/passenger-session";
import { adminClient } from "@/lib/server/supabase/admin";

/**
 * Réservations de la session « Mes billets ». Seuls les identifiants du
 * cookie signé sont lus : impossible de consulter la réservation d'un autre.
 */
export async function getSessionBookings(): Promise<Booking[] | null> {
  const ids = await sessionBookingIds();
  if (ids.length === 0) return null;
  const { data, error } = await adminClient().rpc("passenger_get_bookings", {
    p_booking_ids: ids,
  });
  if (error) throw new Error(`Lecture des réservations impossible : ${error.message}`);
  return (data ?? []) as Booking[];
}
