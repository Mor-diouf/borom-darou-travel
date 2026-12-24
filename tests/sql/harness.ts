/**
 * Banc d'essai SQL : les migrations de supabase/migrations/ sont exécutées dans
 * PGlite (Postgres embarqué, en mémoire). Aucun réseau, aucun projet Supabase.
 *
 * Ce que Supabase fournit est remplacé par des bouchons minimaux (build.ts) :
 * rôles anon, authenticated et service_role, schémas auth et storage.
 *
 * Ce qui demande plusieurs connexions (concurrence) ou la vraie API est testé
 * en ligne (tests/db).
 */
import type { PGlite } from "@electric-sql/pglite";
import { expect } from "vitest";

import { openDatabase } from "./build";

export type Role = "anon" | "authenticated" | "service_role";

/** Celui qui appelle : un rôle de l'API, et son compte s'il est connecté. */
export interface Actor {
  role: Role;
  uid?: string;
}

export const ANON: Actor = { role: "anon" };
export const SERVICE: Actor = { role: "service_role" };

/** Lien de paiement fictif : example.com est un domaine réservé aux exemples. */
export const PAYMENT_URL = "https://example.com/paiement-de-test";

const HOUR = 3_600_000;

export class TestDb {
  private constructor(readonly pg: PGlite) {}

  static async create(): Promise<TestDb> {
    return new TestDb(await openDatabase());
  }

  async close(): Promise<void> {
    await this.pg.close();
  }

  /** Requête avec tous les droits (préparation et contrôle des données). */
  async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
    return (await this.pg.query<T>(sql, params)).rows;
  }

  async one<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T> {
    const rows = await this.query<T>(sql, params);
    if (rows.length !== 1) throw new Error(`Une ligne attendue, ${rows.length} reçue(s) : ${sql}`);
    return rows[0] as T;
  }

  /** Requête sous un rôle de l'API, comme le ferait Supabase. */
  async as<T = Record<string, unknown>>(
    actor: Actor,
    sql: string,
    params: unknown[] = [],
  ): Promise<T[]> {
    return this.pg.transaction(async (tx) => {
      await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [actor.uid ?? ""]);
      await tx.exec(`set local role ${actor.role}`);
      return (await tx.query<T>(sql, params)).rows;
    });
  }

  /** Appelle une fonction `public.<name>` avec des arguments nommés. */
  async rpc<T = unknown>(
    actor: Actor,
    name: string,
    args: Record<string, unknown> = {},
  ): Promise<T> {
    const keys = Object.keys(args);
    const list = keys.map((k, i) => `${k} => $${i + 1}`).join(", ");
    const rows = await this.as<{ r: T }>(
      actor,
      `select public.${name}(${list}) as r`,
      keys.map((k) => args[k]),
    );
    return rows[0]!.r;
  }

  // ---------------------------------------------------------------------------
  // Jeux de données
  // ---------------------------------------------------------------------------

  /** Compte connecté ; avec un rôle, il est inscrit dans l'équipe. */
  async account(role?: "owner" | "agent", active = true): Promise<Actor & { uid: string }> {
    const { id } = await this.one<{ id: string }>(
      `insert into auth.users (id) values (gen_random_uuid()) returning id`,
    );
    if (role) {
      await this.query(
        `insert into public.admins (user_id, role, display_name, is_active) values ($1, $2, $3, $4)`,
        [id, role, `Test ${role}`, active],
      );
    }
    return { role: "authenticated", uid: id };
  }

  /** Voyage publié, avec les arrêts et points du modèle. Départ dans 3 jours par défaut. */
  async trip(o: Partial<TripOptions> = {}): Promise<string> {
    const origin = o.origin ?? "Ziguinchor";
    const depart = new Date(Date.now() + (o.inHours ?? 72) * HOUR);
    const cloture = new Date(depart.getTime() - (o.closesHoursBefore ?? 1) * HOUR);
    const { id } = await this.one<{ id: string }>(
      `insert into public.trips (bus_label, origin, departure_at, boarding_time,
         registration_closes_at, capacity, payment_url, is_published)
       values ($1, $2, $3, '17:30', $4, $5, $6, $7) returning id`,
      [
        o.bus ?? `Bus ${Math.floor(Math.random() * 1e6)}`,
        origin,
        depart.toISOString(),
        cloture.toISOString(),
        o.capacity ?? 60,
        o.paymentUrl === undefined ? PAYMENT_URL : o.paymentUrl,
        o.published ?? true,
      ],
    );
    await this.query(
      `insert into public.trip_stops (trip_id, position, name, fare)
       select $1, position, name, fare from public.route_template_stops where origin = $2`,
      [id, origin],
    );
    await this.query(
      `insert into public.boarding_points (trip_id, stop_id, name, position)
       select $1, s.id, p.name, p.position
       from public.route_template_points p
       left join public.trip_stops s on s.trip_id = $1 and s.name = p.stop_name
       where p.origin = $2`,
      [id, origin],
    );
    return id;
  }

  /** Réservation d'un passager, écrite directement. Expire dans 4 h par défaut. */
  async passenger(tripId: string, o: Partial<PassengerOptions> = {}): Promise<PassengerIds> {
    const name = o.name ?? "Awa Diop";
    const phone = o.phone ?? "771234567";
    const state = o.state ?? "pending";
    const { id: booking } = await this.one<{ id: string }>(
      `insert into public.bookings (trip_id, booker_name, booker_phone, code_hash,
         policy_version, terms_text, consent_mode)
       values ($1, $2, $3, 'empreinte-secrete', 'TEST', 'Conditions de test', 'self') returning id`,
      [tripId, name, phone],
    );
    const { id } = await this.one<{ id: string }>(
      `insert into public.passengers (booking_id, trip_id, full_name, phone, stop_id,
         boarding_point_id, price, deposit_amount, paid_amount, state, expires_at,
         seat_no, confirmed_at, cancelled_at)
       select $1, $2, $3, $4, s.id, b.id, s.fare, 1500,
              case when $5 = 'confirmed' then 1500 else 0 end, $5::public.passenger_state,
              now() + make_interval(secs => $6), $7,
              case when $5 = 'confirmed' then now() end, case when $5 = 'cancelled' then now() end
       from public.trip_stops s, public.boarding_points b
       where s.trip_id = $2 and s.name = 'Kaolack' and b.trip_id = $2
       limit 1
       returning id`,
      [booking, tripId, name, phone, state, o.expiresInSeconds ?? 4 * 3600, o.seat ?? null],
    );
    return { booking, passenger: id };
  }

  async freeSeats(tripId: string): Promise<number> {
    return (await this.one<{ n: number }>(`select private.free_seats($1) as n`, [tripId])).n;
  }
}

export interface TripOptions {
  bus: string;
  origin: "Ziguinchor" | "Dakar";
  /** Départ dans … heures (négatif = déjà parti). */
  inHours: number;
  closesHoursBefore: number;
  capacity: number;
  published: boolean;
  paymentUrl: string | null;
}

export interface PassengerOptions {
  name: string;
  phone: string;
  state: "pending" | "confirmed" | "refused" | "cancelled";
  /** Négatif = déjà expirée. */
  expiresInSeconds: number;
  seat: number;
}

export interface PassengerIds {
  booking: string;
  passenger: string;
}

/** Vérifie qu'une promesse échoue avec ce code d'erreur Postgres. */
async function expectSqlState(p: Promise<unknown>, code: string, what: string): Promise<Error> {
  try {
    await p;
  } catch (e) {
    expect((e as { code?: string }).code, (e as Error).message).toBe(code);
    return e as Error;
  }
  throw new Error(`${what} attendu, mais la requête a réussi`);
}

/** Refus faute de droits. */
export const expectDenied = (p: Promise<unknown>) => expectSqlState(p, "42501", "Refus d'accès");

/** Refus par une contrainte « check », dont on vérifie le nom. */
export async function expectCheck(p: Promise<unknown>, constraint: string): Promise<void> {
  const e = await expectSqlState(p, "23514", "Refus de la contrainte");
  expect(e.message).toContain(constraint);
}

/** Refus d'un doublon (index unique). */
export const expectDuplicate = (p: Promise<unknown>) =>
  expectSqlState(p, "23505", "Refus du doublon");
