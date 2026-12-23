/**
 * Banc d'essai SQL : les migrations de supabase/migrations/ sont exécutées dans
 * PGlite (Postgres embarqué, en mémoire). Aucun réseau, aucun projet Supabase.
 *
 * Ce que Supabase fournit est remplacé par des bouchons minimaux (voir
 * build.ts) : rôles anon, authenticated et service_role, schémas auth et
 * storage, auth.uid() lu dans request.jwt.claim.sub comme sur Supabase.
 *
 * Ce qui demande plusieurs connexions (concurrence) ou PostgREST est testé en
 * ligne (tests/db).
 */
import type { PGlite } from "@electric-sql/pglite";
import { expect } from "vitest";

import { openDatabase } from "./build";

export type Role = "postgres" | "anon" | "authenticated" | "service_role";

export interface Actor {
  role: Role;
  uid?: string | null;
}

export const SERVICE: Actor = { role: "service_role" };
export const ANON: Actor = { role: "anon" };
export const SUPER: Actor = { role: "postgres" };

/** Erreur métier levée par une fonction SQL (« BDT_… »). */
export interface DbError extends Error {
  code?: string;
  detail?: string;
}

export class TestDb {
  private constructor(readonly pg: PGlite) {}

  static async create(): Promise<TestDb> {
    return new TestDb(await openDatabase());
  }

  async close(): Promise<void> {
    await this.pg.close();
  }

  /** Requête en super-utilisateur (préparation et contrôle des données). */
  async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
    return (await this.pg.query<T>(sql, params)).rows;
  }

  async one<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T> {
    const rows = await this.query<T>(sql, params);
    if (rows.length !== 1) throw new Error(`Une ligne attendue, ${rows.length} reçue(s) : ${sql}`);
    return rows[0] as T;
  }

  /** Exécute une requête sous un rôle d'API, comme le ferait PostgREST. */
  async as<T = Record<string, unknown>>(
    actor: Actor,
    sql: string,
    params: unknown[] = [],
  ): Promise<T[]> {
    return this.pg.transaction(async (tx) => {
      if (actor.role !== "postgres") {
        await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [actor.uid ?? ""]);
        await tx.exec(`set local role ${actor.role}`);
      }
      return (await tx.query<T>(sql, params)).rows;
    });
  }

  /**
   * Appelle une fonction RPC `public.<name>` avec des arguments nommés et
   * renvoie la valeur scalaire (jsonb décodé, uuid[] en tableau…).
   */
  async rpc<T = unknown>(
    actor: Actor,
    name: string,
    args: Record<string, unknown> = {},
  ): Promise<T> {
    const keys = Object.keys(args);
    const list = keys.map((k, i) => `${k} => $${i + 1}`).join(", ");
    const values = keys.map((k) => {
      const v = args[k];
      return v !== null && typeof v === "object" && !Array.isArray(v) && !(v instanceof Date)
        ? JSON.stringify(v)
        : v;
    });
    const rows = await this.as<{ r: T }>(actor, `select public.${name}(${list}) as r`, values);
    return rows[0]!.r;
  }

  // ---------------------------------------------------------------------------
  // Jeux de données
  // ---------------------------------------------------------------------------

  /** Crée un administrateur actif et renvoie son acteur (rôle authenticated). */
  async admin(role: "owner" | "agent", name: string = role): Promise<Actor> {
    const { id } = await this.one<{ id: string }>(
      `insert into auth.users (id, email) values (gen_random_uuid(), $1 || '@test.local') returning id`,
      [name + "-" + Math.random().toString(36).slice(2)],
    );
    await this.query(
      `insert into public.admins (user_id, role, display_name) values ($1, $2, $3)`,
      [id, role, name],
    );
    return { role: "authenticated", uid: id };
  }

  /** Utilisateur connecté qui n'est PAS administrateur. */
  async stranger(): Promise<Actor> {
    const { id } = await this.one<{ id: string }>(
      `insert into auth.users (id) values (gen_random_uuid()) returning id`,
    );
    return { role: "authenticated", uid: id };
  }

  /**
   * Voyage publié créé par admin_create_trip. Par défaut : départ dans 3 jours
   * à 18:00 UTC (= Dakar), échéances à départ − 1 h.
   */
  async trip(owner: Actor, opts: Partial<TripOptions> = {}): Promise<Trip> {
    const departure = opts.departureAt ?? new Date(Date.now() + 3 * 86_400_000);
    const { id } = await this.rpc<{ id: string }>(owner, "admin_create_trip", {
      p_payload: {
        bus_label: opts.bus ?? `Bus ${Math.floor(Math.random() * 1e6)}`,
        origin: opts.origin ?? "Ziguinchor",
        departure_at: departure.toISOString(),
        capacity: opts.capacity ?? 60,
        is_published: opts.published ?? true,
        ...opts.extra,
      },
    });
    return this.loadTrip(id);
  }

  async loadTrip(id: string): Promise<Trip> {
    const stops = await this.query<{ id: string; name: string; fare: number; position: number }>(
      `select id, name, fare, position from public.trip_stops where trip_id = $1 order by position`,
      [id],
    );
    const points = await this.query<{ id: string; stop_id: string | null; name: string }>(
      `select id, stop_id, name from public.boarding_points where trip_id = $1 order by stop_id nulls first, position`,
      [id],
    );
    const t = await this.one<{ version: number; origin: string }>(
      `select version, origin from public.trips where id = $1`,
      [id],
    );
    const stop = (name: string) => {
      const s = stops.find((x) => x.name === name);
      if (!s) throw new Error(`Arrêt inconnu : ${name}`);
      return s;
    };
    const pointFor = (stopName: string, pointName?: string) => {
      const s = stop(stopName);
      const candidates = points.filter((p) =>
        t.origin === "Ziguinchor" ? p.stop_id === null : p.stop_id === s.id,
      );
      const p = pointName ? candidates.find((c) => c.name === pointName) : candidates[0];
      if (!p) throw new Error(`Point inconnu pour ${stopName}`);
      return p;
    };
    return { id, version: t.version, origin: t.origin, stops, points, stop, pointFor };
  }

  /** Fiche de réservation prête à l'emploi (arrêt Kaolack par défaut). */
  row(
    trip: Trip,
    name: string,
    phone: string,
    opts: { stop?: string; point?: string; seat?: number } = {},
  ) {
    const stopName = opts.stop ?? (trip.origin === "Ziguinchor" ? "Kaolack" : "Dakar");
    const s = trip.stop(stopName);
    return {
      full_name: name,
      phone,
      stop_id: s.id,
      boarding_point_id: trip.pointFor(stopName, opts.point).id,
      fare: s.fare,
      ...(opts.seat ? { requested_seat: opts.seat } : {}),
    };
  }

  /** Réservation par le serveur Next (service_role). */
  async reserve(
    trip: Trip,
    rows: ReturnType<TestDb["row"]>[],
    opts: Partial<{
      plan: "full" | "deposit";
      method: string;
      expectWaitlist: boolean;
      extra: object;
    }> = {},
  ): Promise<Reservation> {
    const first = rows[0]!;
    return this.rpc<Reservation>(SERVICE, "passenger_reserve", {
      p_payload: {
        trip_id: trip.id,
        booker_name: first.full_name,
        booker_phone: first.phone,
        method: opts.method ?? "wave",
        plan: opts.plan ?? "full",
        policy_version: "BDT-13-v2",
        terms_text: "Conditions de test",
        accept: true,
        collective_consent: rows.length > 1,
        expect_waitlist: opts.expectWaitlist ?? false,
        passengers: rows,
        ...opts.extra,
      },
    });
  }

  /** Versement vérifié par un admin. */
  async pay(
    admin: Actor,
    booking: string,
    allocations: { passenger_id: string; amount: number }[],
    opts: Partial<{ reference: string; paidAt: Date; method: string; declarationId: string }> = {},
  ): Promise<PaymentResult> {
    return this.rpc<PaymentResult>(admin, "admin_record_payment", {
      p_booking_id: booking,
      p_method: opts.method ?? "wave",
      p_reference: opts.reference ?? `REF-${Math.random().toString(36).slice(2, 12)}`,
      p_paid_at: (opts.paidAt ?? new Date()).toISOString(),
      p_allocations: allocations as unknown as object,
      p_declaration_id: opts.declarationId ?? null,
    });
  }

  async passenger(id: string): Promise<PassengerRow> {
    return this.one<PassengerRow>(
      `select p.*, private.status_of(p.id) as status,
              (select s.seat_no from public.trip_seats s where s.passenger_id = p.id) as seat_no
       from public.passengers p where p.id = $1`,
      [id],
    );
  }

  async freeSeats(tripId: string): Promise<number> {
    return (await this.one<{ n: number }>(`select private.free_seats($1) as n`, [tripId])).n;
  }
}

export interface TripOptions {
  bus: string;
  origin: "Ziguinchor" | "Dakar";
  departureAt: Date;
  capacity: number;
  published: boolean;
  extra: Record<string, unknown>;
}

export interface Trip {
  id: string;
  version: number;
  origin: string;
  stops: { id: string; name: string; fare: number; position: number }[];
  points: { id: string; stop_id: string | null; name: string }[];
  stop(name: string): { id: string; name: string; fare: number; position: number };
  pointFor(
    stopName: string,
    pointName?: string,
  ): { id: string; stop_id: string | null; name: string };
}

export interface Reservation {
  booking_id: string;
  code: string;
  waitlisted: boolean;
  pay_until: string | null;
  passengers: { id: string; requested_seat: number | null }[];
}

export interface PaymentResult {
  ok: boolean;
  error?: string;
  payment_id?: string;
  total?: number;
  results?: { passenger_id: string; seat_no: number | null; outcome: string; kind: string }[];
  warnings?: string[];
}

export interface PassengerRow {
  id: string;
  booking_id: string;
  trip_id: string;
  full_name: string;
  state: string;
  status: string;
  paid_amount: number;
  price: number;
  credit: number;
  seat_no: number | null;
  requested_seat: number | null;
  pay_until: Date | null;
  claim_at: Date | null;
  boarded_at: Date | null;
}

/** Vérifie qu'une promesse échoue avec le code métier attendu. */
export async function expectBdt(p: Promise<unknown>, code: string): Promise<DbError> {
  try {
    await p;
  } catch (e) {
    const err = e as DbError;
    expect(err.message).toBe(code);
    return err;
  }
  throw new Error(`Erreur ${code} attendue, mais l'appel a réussi`);
}

/** Vérifie qu'une promesse échoue faute de droits Postgres (42501). */
export async function expectDenied(p: Promise<unknown>): Promise<void> {
  try {
    await p;
  } catch (e) {
    expect((e as DbError).code).toBe("42501");
    return;
  }
  throw new Error("Refus d'accès attendu, mais l'appel a réussi");
}
