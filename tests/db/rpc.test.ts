/**
 * Fonctions SQL appelées comme le fera l'application : via PostgREST, avec de
 * vrais comptes Supabase Auth (owner, agent, non admin) et la clé publique.
 * La logique détaillée est couverte localement (tests/sql) ; ici on vérifie
 * les droits réels du projet en ligne. Cas 10 et 16 de §14.3.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { parseDbError } from "@/lib/domain/errors";

import {
  anon,
  call,
  cleanup,
  createTrip,
  phone,
  reservePayload,
  row,
  service,
  signedIn,
  type OnlineTrip,
} from "./helpers";

let owner: SupabaseClient;
let agent: SupabaseClient;
let stranger: SupabaseClient;
let trip: OnlineTrip;
let booking: string;
let pid: string;

beforeAll(async () => {
  [owner, agent, stranger] = await Promise.all([
    signedIn("owner"),
    signedIn("agent"),
    signedIn(null),
  ]);
  trip = await createTrip(owner, 4);
  const r = await call<{ booking_id: string; passengers: { id: string }[] }>(
    service,
    "passenger_reserve",
    reservePayload(trip, [row(trip, "Passager Confidentiel", "779990001", 2)]),
  );
  booking = r.booking_id;
  pid = r.passengers[0]!.id;
});
afterAll(cleanup);

describe("droits réels (PostgREST)", () => {
  it("le public lit les voyages, sans aucune donnée personnelle (cas 16)", async () => {
    await call(agent, "admin_record_payment", {
      p_booking_id: booking,
      p_method: "wave",
      p_reference: `TEST-${pid}`,
      p_paid_at: new Date().toISOString(),
      p_allocations: [{ passenger_id: pid, amount: 1500 }],
    });
    const list = await call<{ id: string }[]>(anon, "get_public_trips");
    expect(list.some((t) => t.id === trip.id)).toBe(true);
    const detail = await call<{ seats: { state: string }[] }>(anon, "get_public_trip", {
      p_trip_ref: trip.id,
    });
    expect(detail.seats[1]!.state).toBe("deposit");
    const json = JSON.stringify([list, detail]);
    expect(json).not.toContain("Confidentiel");
    expect(json).not.toContain("779990001");
    expect(json).not.toContain(pid);
  });

  it("le public ne peut appeler ni les fonctions passager, ni admin, ni système", async () => {
    for (const [fn, args] of [
      ["passenger_reserve", reservePayload(trip, [row(trip, "Pirate", phone())])],
      ["passenger_login", { p_phone: "779990001", p_code: "AAAA-AAAA" }],
      ["passenger_get_bookings", { p_booking_ids: [booking] }],
      ["system_purge", {}],
    ] as const) {
      const { error } = await anon.rpc(fn, args);
      expect(error, fn).not.toBeNull();
      expect(error!.message, fn).not.toMatch(/^BDT_/);
    }
    const { error } = await anon.rpc("admin_trip_summary", { p_trip_id: trip.id });
    expect(error).not.toBeNull();
  });

  it("un compte non admin reçoit BDT_FORBIDDEN, l'agent BDT_OWNER_ONLY sur une action owner (cas 10)", async () => {
    const { error: e1 } = await stranger.rpc("admin_trip_summary", { p_trip_id: trip.id });
    expect(parseDbError(e1).code).toBe("BDT_FORBIDDEN");
    const { error: e2 } = await agent.rpc("admin_cancel_passenger", {
      p_passenger_id: pid,
      p_reason: "x",
    });
    expect(parseDbError(e2).code).toBe("BDT_OWNER_ONLY");
    const { data } = await stranger.from("passengers").select("id").eq("id", pid);
    expect(data ?? []).toEqual([]);
    const { data: seen } = await agent.from("passengers").select("id").eq("id", pid);
    expect(seen).toHaveLength(1);
  });

  it("les détails d'erreur arrivent jusqu'au client (tarif changé, B18)", async () => {
    const { error } = await service.rpc(
      "passenger_reserve",
      reservePayload(trip, [{ ...row(trip, "Tarif", phone()), fare: 1 }]),
    );
    const e = parseDbError(error);
    expect(e.code).toBe("BDT_FARE_CHANGED");
    expect(e.details).toMatchObject({ old_fare: 1, new_fare: 8000 });
  });

  it("aucune écriture directe, même connecté en owner", async () => {
    const { error } = await owner.from("passengers").update({ paid_amount: 8000 }).eq("id", pid);
    const { data } = await service.from("passengers").select("paid_amount").eq("id", pid).single();
    expect(error !== null || data?.paid_amount === 1500).toBe(true);
    expect(data?.paid_amount).toBe(1500);
  });
});
