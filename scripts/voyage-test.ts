/**
 * Crée un voyage à partir du modèle d'itinéraire de son sens, avec la clé
 * secrète du projet de TEST. Utilisé par les départs de démonstration et par
 * les tests en ligne. (Dans l'application, c'est admin_create_trip, phase 3.)
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Origin } from "../src/lib/domain/types";

/** Lien fictif : example.com est un domaine réservé aux exemples, on n'y paie rien. */
export const LIEN_FICTIF = "https://example.com/lien-de-paiement-fictif";

export interface VoyageTest {
  bus: string;
  origin: Origin;
  depart: Date;
  capacite: number;
}

/** Lève l'erreur de Supabase, sinon renvoie les données. */
async function ok<T>(
  requete: PromiseLike<{ data: T; error: { message: string } | null }>,
): Promise<NonNullable<T>> {
  const { data, error } = await requete;
  if (error) throw new Error(error.message);
  return data as NonNullable<T>;
}

export async function creerVoyage(service: SupabaseClient, v: VoyageTest): Promise<string> {
  const lire = (table: string, colonnes: string) =>
    ok(service.from(table).select(colonnes).eq("origin", v.origin).order("position"));

  const { default_boarding_time } = await ok(
    service.from("route_templates").select("*").eq("origin", v.origin).single(),
  );
  const arrets = (await lire("route_template_stops", "position, name, fare")) as unknown as {
    position: number;
    name: string;
    fare: number;
  }[];
  const points = (await lire("route_template_points", "position, name, stop_name")) as unknown as {
    position: number;
    name: string;
    stop_name: string | null;
  }[];

  const { id } = await ok(
    service
      .from("trips")
      .insert({
        bus_label: v.bus,
        origin: v.origin,
        departure_at: v.depart.toISOString(),
        boarding_time: default_boarding_time,
        registration_closes_at: new Date(v.depart.getTime() - 3_600_000).toISOString(),
        capacity: v.capacite,
        payment_url: LIEN_FICTIF,
        is_published: true,
      })
      .select("id")
      .single(),
  );
  const crees = await ok(
    service
      .from("trip_stops")
      .insert(arrets.map((a) => ({ ...a, trip_id: id })))
      .select("id, name"),
  );

  // Un arrêt de montée (depuis Dakar) sans point prévu reçoit un point à son nom.
  const sansPoint =
    v.origin === "Dakar" ? arrets.filter((a) => !points.some((p) => p.stop_name === a.name)) : [];
  const tous = [
    ...points,
    ...sansPoint.map((a) => ({ position: 1, name: a.name, stop_name: a.name })),
  ];
  await ok(
    service
      .from("boarding_points")
      .insert(
        tous.map((p) => ({
          trip_id: id,
          stop_id: crees.find((c) => c.name === p.stop_name)?.id ?? null,
          name: p.name,
          position: p.position,
        })),
      )
      .select("id"),
  );
  return id as string;
}

/** Supprime ces voyages et toutes leurs réservations. */
export async function supprimerVoyages(service: SupabaseClient, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  // Un passager transféré peut être dans un autre voyage que sa réservation.
  const reservations = await ok(service.from("bookings").select("id").in("trip_id", ids));
  const bids = reservations.map((b) => b.id as string);
  const [ici, ailleurs] = await Promise.all([
    ok(service.from("passengers").select("id").in("trip_id", ids)),
    ok(service.from("passengers").select("id").in("booking_id", bids)),
  ]);
  const pids = [...new Set([...ici, ...ailleurs].map((p) => p.id as string))];
  await ok(service.from("refunds").delete().in("passenger_id", pids).select("id"));
  await ok(service.from("passenger_moves").delete().in("passenger_id", pids).select("id"));
  await ok(service.from("passengers").delete().in("id", pids).select("id"));
  await ok(service.from("bookings").delete().in("trip_id", ids).select("id"));
  // Les arrêts et les points partent avec le voyage.
  await ok(service.from("trips").delete().in("id", ids).select("id"));
}
