/**
 * Banc d'essai SQL : les migrations de supabase/migrations/ sont exécutées dans
 * PGlite (Postgres embarqué, en mémoire). Aucun réseau, aucun projet Supabase.
 *
 * Ce que Supabase fournit est remplacé par des bouchons minimaux (build.ts) :
 * rôles anon, authenticated et service_role, schémas auth, storage et vault.
 *
 * Ce qui demande plusieurs connexions (concurrence) ou la vraie API est testé
 * en ligne (tests/db).
 */
import type { PGlite } from "@electric-sql/pglite";
import { expect } from "vitest";

import type { ReserveResult } from "@/lib/domain/booking-types";
import type { PublicTripDetail } from "@/lib/domain/public-types";
import type { Direction } from "@/lib/domain/types";

import { reservePayload, type Passager } from "../payload";
import { DAKAR, trajet, type Arret } from "../trajets";
import { openDatabase } from "./build";

export type Role = "anon" | "authenticated" | "service_role";

/** Celui qui appelle : un rôle de l'API, et son compte s'il est connecté. */
export interface Actor {
  role: Role;
  uid?: string;
  /** En-têtes HTTP de la requête, dont l'adresse IP. */
  headers?: Record<string, string>;
}

export const ANON: Actor = { role: "anon" };
export const SERVICE: Actor = { role: "service_role" };

/** Lien Wave fictif, dans les réglages. */
export const PAYMENT_URL = "https://pay.wave.com/m/M_TEST/c/sn/";

const HOUR = 3_600_000;

export class TestDb {
  private constructor(readonly pg: PGlite) {}

  static async create(): Promise<TestDb> {
    const db = new TestDb(await openDatabase());
    await db.query(`update public.public_settings set wave_link = $1`, [PAYMENT_URL]);
    return db;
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
      await tx.query(`select set_config('request.headers', $1, true)`, [
        actor.headers ? JSON.stringify(actor.headers) : "",
      ]);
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

  /** Ligne d'une université, par le bout qui n'est pas l'université. */
  async route(university: University = "ziguinchor", city = "Dakar"): Promise<string> {
    return (
      await this.one<{ id: string }>(`select private.route_for($1, $2) as id`, [university, city])
    ).id;
  }

  /**
   * Voyage publié entre Dakar et l'université, au retour par défaut (l'arrêt est alors
   * la destination). Départ dans 3 jours.
   */
  async trip(o: Partial<TripOptions> = {}): Promise<string> {
    const depart = new Date(Date.now() + (o.inHours ?? 72) * HOUR);
    const sens = o.direction ?? "from_campus";
    const arrets = o.stops ?? DAKAR;
    const cloture = new Date(depart.getTime() - (o.closesHoursBefore ?? 1) * HOUR);
    const { id } = await this.one<{ id: string }>(
      `insert into public.trips (bus_label, route_id, direction, departure_at, boarding_time,
         registration_closes_at, capacity, is_published)
       values ($1, $2, $3, $4, '17:30', $5, $6, $7) returning id`,
      [
        o.bus ?? `Bus ${Math.floor(Math.random() * 1e6)}`,
        await this.route(o.university, arrets[0]!.name),
        sens,
        depart.toISOString(),
        cloture.toISOString(),
        o.capacity ?? 60,
        o.published ?? true,
      ],
    );
    await this.query(`select private.apply_trip_route($1, $2)`, [
      id,
      JSON.stringify(trajet(sens, arrets)),
    ]);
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
         confirmed_at, cancelled_at)
       select $1, $2, $3, $4, s.id, b.id, s.fare, 1500,
              case when $5 = 'confirmed' then s.fare else 0 end, $5::public.passenger_state,
              now() + make_interval(secs => $6),
              case when $5 = 'confirmed' then now() end, case when $5 = 'cancelled' then now() end
       from public.trip_stops s, public.boarding_points b
       where s.trip_id = $2 and s.name = 'Kaolack' and b.trip_id = $2
       limit 1
       returning id`,
      [booking, tripId, name, phone, state, o.expiresInSeconds ?? 4 * 3600],
    );
    return { booking, passenger: id };
  }

  /** Réserve par la vraie fonction, comme le site. Renvoie la réponse, refus compris. */
  async reserve(
    tripId: string,
    passagers: Passager[],
    extra: Record<string, unknown> = {},
    session: string | null = null,
  ): Promise<Reply<ReserveResult>> {
    const fiche = await this.rpc<PublicTripDetail>(ANON, "get_public_trip", { p_trip_ref: tripId });
    return this.rpc(ANON, "passenger_reserve", {
      p_payload: { ...reservePayload(fiche, passagers), ...extra },
      p_session: session,
    });
  }

  /** Comme reserve(), mais échoue si la réservation est refusée. */
  async reserveOk(
    ...args: Parameters<TestDb["reserve"]>
  ): Promise<ReserveResult & { ids: string[] }> {
    const r = await this.reserve(...args);
    if (!r.ok) throw new Error(`Réservation refusée : ${JSON.stringify(r)}`);
    const rows = await this.query<{ id: string }>(
      `select id from public.passengers where booking_id = $1 order by created_at`,
      [r.booking_id],
    );
    return { ...r, ids: rows.map((x) => x.id) };
  }

  /** Fait comme si l'heure limite de cette réservation était passée. */
  async expire(bookingId: string): Promise<void> {
    await this.query(
      `update public.passengers set expires_at = now() - interval '1 minute' where booking_id = $1`,
      [bookingId],
    );
  }

  /** Statuts affichés des passagers d'une réservation, dans l'ordre de saisie. */
  async statuses(bookingId: string): Promise<string[]> {
    const rows = await this.query<{ status: string }>(
      `select status from public.admin_passengers where booking_id = $1 order by created_at`,
      [bookingId],
    );
    return rows.map((r) => r.status);
  }

  /** Messages en file pour cette réservation. */
  async messages(bookingId: string): Promise<{ channel: string; kind: string; body: string }[]> {
    return this.query(
      `select channel, kind, body from public.outbound_messages where booking_id = $1 order by id`,
      [bookingId],
    );
  }

  async freeSeats(tripId: string): Promise<number> {
    return (await this.one<{ n: number }>(`select private.free_seats($1) as n`, [tripId])).n;
  }
}

export type University = "ziguinchor" | "kolda" | "bambey" | "thies";

export interface TripOptions {
  bus: string;
  university: University;
  /** Dans l'ordre de l'aller ; le trajet de Dakar par défaut. */
  stops: Arret[];
  direction: Direction;
  /** Départ dans … heures (négatif = déjà parti). */
  inHours: number;
  closesHoursBefore: number;
  capacity: number;
  published: boolean;
}

export interface PassengerOptions {
  name: string;
  phone: string;
  state: "pending" | "confirmed" | "refused" | "cancelled";
  /** Négatif = déjà expirée. */
  expiresInSeconds: number;
}

export interface PassengerIds {
  booking: string;
  passenger: string;
}

/** Réponse d'une fonction passenger_* : réussite, ou refus avec un code. */
export type Reply<T> =
  ({ ok: true } & T) | { ok: false; code: string; details: Record<string, unknown> | null };

/** Vérifie qu'une fonction admin_* refuse avec ce code « BDT_… ». */
export async function expectRefused(
  p: Promise<unknown>,
  code: string,
  details?: Record<string, unknown>,
): Promise<void> {
  const e = (await expectSqlState(p, "P0001", `Refus ${code}`)) as Error & { detail?: string };
  expect(e.message).toBe(code);
  if (details) expect(JSON.parse(e.detail ?? "null")).toEqual(details);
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
