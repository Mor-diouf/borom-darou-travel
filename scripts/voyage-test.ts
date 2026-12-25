/**
 * Voyages des départs de démonstration et des tests en ligne, sur le projet de
 * TEST. Ils sont créés par admin_create_trip, comme dans l'administration, avec
 * un compte temporaire.
 */
import { randomUUID } from "node:crypto";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import type { AdminRole, Direction } from "../src/lib/domain/types";

/** Lien fictif : example.com est un domaine réservé aux exemples, on n'y paie rien. */
export const LIEN_FICTIF = "https://example.com/lien-de-paiement-fictif";

export interface VoyageTest {
  bus: string;
  /** Ligne Dakar – Mbour de cette université. Celle de Kolda n'a pas de tarif au départ. */
  universite: "ziguinchor" | "kolda";
  sens: Direction;
  depart: Date;
  capacite: number;
}

const sansSession = { auth: { persistSession: false, autoRefreshToken: false } };

/** Lève l'erreur de Supabase, sinon renvoie les données. */
async function ok<T>(
  requete: PromiseLike<{ data: T; error: { message: string } | null }>,
): Promise<NonNullable<T>> {
  const { data, error } = await requete;
  if (error) throw new Error(error.message);
  return data as NonNullable<T>;
}

/** Crée un compte, l'inscrit dans l'équipe (sauf rôle null) et le connecte. À effacer ensuite. */
export async function compteTemporaire(
  service: SupabaseClient,
  role: AdminRole | null,
): Promise<{ id: string; client: SupabaseClient }> {
  const email = `test-${randomUUID()}@example.com`;
  const password = `Test-${randomUUID()}`;
  const { data, error } = await service.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error) throw error;
  const { id } = data.user;
  if (role) {
    await ok(
      service
        .from("admins")
        .insert({ user_id: id, role, display_name: `Test ${role}` })
        .select("user_id"),
    );
  }
  const client = createClient(
    process.env.VITE_SUPABASE_URL!,
    process.env.VITE_SUPABASE_ANON_KEY!,
    sansSession,
  );
  const connexion = await client.auth.signInWithPassword({ email, password });
  if (connexion.error) throw connexion.error;
  return { id, client };
}

/** `responsable` : client connecté avec un compte « owner ». */
export async function creerVoyage(responsable: SupabaseClient, v: VoyageTest): Promise<string> {
  const ligne = await ok(
    responsable
      .from("routes")
      .select("id, boarding_time_to, boarding_time_from")
      .eq("university_id", v.universite)
      .contains("cities", ["Dakar", "Mbour"])
      .single(),
  );
  const { id } = await ok(
    responsable.rpc("admin_create_trip", {
      p_payload: {
        bus_label: v.bus,
        route_id: ligne.id,
        direction: v.sens,
        departure_at: v.depart.toISOString(),
        boarding_time: v.sens === "to_campus" ? ligne.boarding_time_to : ligne.boarding_time_from,
        registration_closes_at: new Date(v.depart.getTime() - 3_600_000).toISOString(),
        capacity: v.capacite,
        payment_url: LIEN_FICTIF,
        is_published: true,
      },
    }) as PromiseLike<{ data: { id: string }; error: { message: string } | null }>,
  );
  return id;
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
  await ok(service.from("wave_payments").delete().in("booking_id", bids).select("id"));
  await ok(service.from("passengers").delete().in("id", pids).select("id"));
  await ok(service.from("bookings").delete().in("trip_id", ids).select("id"));
  // Les arrêts et les points partent avec le voyage.
  await ok(service.from("trips").delete().in("id", ids).select("id"));
}
