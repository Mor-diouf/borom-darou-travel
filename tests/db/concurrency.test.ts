/**
 * Concurrence réelle (plusieurs connexions simultanées au projet en ligne).
 * Cas 21 et 27 de §14.3 : aucune place n'est prise sans paiement, et une
 * dernière place ne peut être attribuée qu'une fois.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { parseDbError } from "@/lib/domain/errors";

import {
  call,
  cleanup,
  createTrip,
  phone,
  reservePayload,
  row,
  service,
  signedIn,
} from "./helpers";

let owner: SupabaseClient;
let agent: SupabaseClient;

beforeAll(async () => {
  [owner, agent] = await Promise.all([signedIn("owner"), signedIn("agent")]);
});
afterAll(cleanup);

async function freeSeats(tripId: string): Promise<number> {
  const s = await call<{ free: number }>(agent, "admin_trip_summary", { p_trip_id: tripId });
  return s.free;
}

describe("réservations simultanées (cas 21)", () => {
  it("toutes réussissent, aucune place n'est prise sans paiement", async () => {
    const trip = await createTrip(owner, 5);
    const results = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        service.rpc(
          "passenger_reserve",
          reservePayload(trip, [row(trip, `Simultané ${i}`, phone(), (i % 5) + 1)]),
        ),
      ),
    );
    expect(results.map((r) => r.error)).toEqual(Array(10).fill(null));
    expect(await freeSeats(trip.id)).toBe(5);
  });

  it("la même personne en double, en même temps : une seule inscription", async () => {
    const trip = await createTrip(owner, 5);
    const who = phone();
    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        service.rpc("passenger_reserve", reservePayload(trip, [row(trip, "Jumeau", who)])),
      ),
    );
    const ok = results.filter((r) => r.error === null);
    expect(ok).toHaveLength(1);
    for (const r of results.filter((x) => x.error))
      expect(parseDbError(r.error).code).toBe("BDT_DUPLICATE_PASSENGER");
  });
});

describe("dernière place, vérifications simultanées (cas 27)", () => {
  it("exactement un passager obtient le siège, les autres sont « sans place »", async () => {
    const trip = await createTrip(owner, 1);
    const bookings = await Promise.all(
      Array.from({ length: 5 }, (_, i) =>
        call<{ booking_id: string; passengers: { id: string }[] }>(
          service,
          "passenger_reserve",
          reservePayload(trip, [row(trip, `Dernière ${i}`, phone(), 1)]),
        ),
      ),
    );
    const results = await Promise.all(
      bookings.map((b, i) =>
        call<{ ok: boolean; results: { outcome: string }[] }>(agent, "admin_record_payment", {
          p_booking_id: b.booking_id,
          p_method: "wave",
          p_reference: `TEST-LAST-${trip.id}-${i}`,
          p_paid_at: new Date(Date.now() - (i + 1) * 1000).toISOString(),
          p_allocations: [{ passenger_id: b.passengers[0]!.id, amount: 8000 }],
        }),
      ),
    );
    const outcomes = results.map((r) => r.results[0]!.outcome).sort();
    expect(outcomes.filter((o) => o === "no_seat")).toHaveLength(4);
    expect(outcomes.filter((o) => o !== "no_seat")).toHaveLength(1);
    expect(await freeSeats(trip.id)).toBe(0);
    const { data: alerts } = await service
      .from("notifications")
      .select("id")
      .eq("trip_id", trip.id)
      .eq("title", "Paiement reçu sans place disponible");
    expect(alerts).toHaveLength(4);
  });
});

describe("notes simultanées avec le même jeton (cas 36)", () => {
  it("un seul vote compté", async () => {
    const token = `test-${crypto.randomUUID()}`;
    const res = await Promise.all(
      Array.from({ length: 5 }, () =>
        call<string>(service, "submit_rating", { p_voter_hash: token, p_score: 4 }),
      ),
    );
    expect(res.filter((r) => r === "ok")).toHaveLength(1);
    await service.from("ratings").delete().eq("voter_hash", token);
  });
});
