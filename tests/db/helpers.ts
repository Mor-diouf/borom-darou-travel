/**
 * Outils des tests en ligne (projet Supabase de TEST, .env.test).
 * Chaque fichier crée ses propres comptes et voyages (« TEST-… ») et les
 * efface à la fin avec cleanup().
 */
import { randomUUID } from "node:crypto";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const opts = { auth: { persistSession: false, autoRefreshToken: false } };

export const anon = createClient(url, anonKey, opts);
/** Équivalent du serveur Next (clé service_role). */
export const service = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, opts);

const users: string[] = [];
const trips: string[] = [];

/** Crée un compte Auth, l'inscrit dans `admins` (sauf rôle null) et renvoie un client connecté. */
export async function signedIn(role: "owner" | "agent" | null): Promise<SupabaseClient> {
  const email = `test-${randomUUID()}@example.com`;
  const password = `Test-${randomUUID()}`;
  const { data, error } = await service.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error) throw error;
  users.push(data.user.id);
  if (role) {
    const { error: e } = await service
      .from("admins")
      .insert({ user_id: data.user.id, role, display_name: `Test ${role}` });
    if (e) throw e;
  }
  const client = createClient(url, anonKey, opts);
  const { error: e2 } = await client.auth.signInWithPassword({ email, password });
  if (e2) throw e2;
  return client;
}

export function testLabel(): string {
  return `TEST-${randomUUID().slice(0, 8)}`;
}

/** Appelle une RPC et lève une erreur lisible (« BDT_… ») en cas d'échec. */
export async function call<T>(
  client: SupabaseClient,
  fn: string,
  args: Record<string, unknown> = {},
): Promise<T> {
  const { data, error } = await client.rpc(fn, args);
  if (error)
    throw Object.assign(new Error(error.message), { code: error.code, details: error.details });
  return data as T;
}

export interface OnlineTrip {
  id: string;
  stops: { id: string; name: string; fare: number }[];
  points: { id: string; stop_id: string | null; name: string }[];
}

export async function createTrip(owner: SupabaseClient, capacity: number): Promise<OnlineTrip> {
  const { id } = await call<{ id: string }>(owner, "admin_create_trip", {
    p_payload: {
      bus_label: testLabel(),
      origin: "Ziguinchor",
      departure_at: new Date(Date.now() + 10 * 86_400_000).toISOString(),
      capacity,
      is_published: true,
    },
  });
  trips.push(id);
  const { data: stops } = await service
    .from("trip_stops")
    .select("id, name, fare")
    .eq("trip_id", id)
    .order("position");
  const { data: points } = await service
    .from("boarding_points")
    .select("id, stop_id, name")
    .eq("trip_id", id);
  return { id, stops: stops ?? [], points: points ?? [] };
}

export function row(trip: OnlineTrip, name: string, phone: string, seat?: number) {
  const stop = trip.stops.find((s) => s.name === "Kaolack")!;
  return {
    full_name: name,
    phone,
    stop_id: stop.id,
    boarding_point_id: trip.points[0]!.id,
    fare: stop.fare,
    ...(seat ? { requested_seat: seat } : {}),
  };
}

export function reservePayload(
  trip: OnlineTrip,
  rows: ReturnType<typeof row>[],
  extra: object = {},
) {
  return {
    p_payload: {
      trip_id: trip.id,
      booker_name: rows[0]!.full_name,
      booker_phone: rows[0]!.phone,
      method: "wave",
      plan: "full",
      policy_version: "BDT-13-v2",
      terms_text: "Conditions de test",
      accept: true,
      collective_consent: rows.length > 1,
      expect_waitlist: false,
      passengers: rows,
      ...extra,
    },
  };
}

export function phone(): string {
  return `77${String(Math.floor(Math.random() * 1e7)).padStart(7, "0")}`;
}

/** Efface toutes les données créées par le fichier de test (ordre des clés étrangères). */
export async function cleanup(): Promise<void> {
  if (trips.length) {
    const { data: ps } = await service
      .from("passengers")
      .select("id, booking_id")
      .in("trip_id", trips);
    const pids = (ps ?? []).map((p) => p.id as string);
    const bids = [...new Set((ps ?? []).map((p) => p.booking_id as string))];
    await service
      .from("trip_seats")
      .update({ passenger_id: null, assigned_at: null })
      .in("trip_id", trips);
    if (pids.length) {
      await service.from("payment_allocations").delete().in("passenger_id", pids);
      await service.from("refunds").delete().in("passenger_id", pids);
      await service.from("declaration_passengers").delete().in("passenger_id", pids);
      await service.from("passenger_moves").delete().in("passenger_id", pids);
    }
    if (bids.length) {
      await service.from("payments").delete().in("booking_id", bids);
      await service.from("payment_declarations").delete().in("booking_id", bids);
    }
    await service.from("notifications").delete().in("trip_id", trips);
    if (pids.length) await service.from("passengers").delete().in("id", pids);
    if (bids.length) {
      await service.from("notifications").delete().in("booking_id", bids);
      await service.from("bookings").delete().in("id", bids);
    }
    const { error } = await service.from("trips").delete().in("id", trips);
    if (error) throw error;
    trips.length = 0;
  }
  for (const id of users.splice(0)) {
    await service.from("admins").delete().eq("user_id", id);
    await service.auth.admin.deleteUser(id);
  }
}
