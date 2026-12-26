/**
 * Le projet de test en ligne : les migrations y sont appliquées et la sécurité
 * est la même que dans les tests locaux, à travers la vraie API.
 */
import { randomUUID } from "node:crypto";

import { afterAll, describe, expect, it } from "vitest";

import type { PublicTrip, PublicTripDetail, PublicUniversity } from "@/lib/domain/public-types";

import { anon, cleanup, createTrip, signedIn } from "./helpers";

afterAll(cleanup);

const TABLES = [
  "admins",
  "boarding_points",
  "bookings",
  "outbound_messages",
  "passenger_moves",
  "passengers",
  "public_settings",
  "refunds",
  "routes",
  "trip_stops",
  "trips",
  "universities",
  "wave_payments",
];

describe("visiteur", () => {
  it("ne lit et n'écrit dans aucune table", async () => {
    const refus = await Promise.all(
      TABLES.map(async (t) => {
        const lecture = await anon.from(t).select("*").limit(1);
        const ecriture = await anon.from(t).insert({});
        return [t, lecture.error?.code, ecriture.error?.code];
      }),
    );
    expect(refus).toEqual(TABLES.map((t) => [t, "42501", "42501"]));
  });

  it("ne voit ni le journal ni les tables techniques", async () => {
    for (const [schema, table] of [
      ["audit", "log"],
      ["private", "passenger_sessions"],
    ] as const) {
      const { error } = await anon.schema(schema).from(table).select("*").limit(1);
      expect(error?.code).toBe("PGRST106"); // schéma non exposé
    }
  });

  it("lit les réglages, les universités et les départs, sans le lien de paiement", async () => {
    const id = await createTrip({ sens: "to_campus", capacite: 12 });
    const [reglages, universites, liste, fiche] = await Promise.all([
      anon.rpc("get_public_settings"),
      anon.rpc("get_public_universities"),
      anon.rpc("get_public_trips"),
      anon.rpc("get_public_trip", { p_trip_ref: id }),
    ]);
    expect(reglages.data).toMatchObject({
      wave_auto: expect.any(Boolean),
      deposit_amount: expect.any(Number),
    });
    // Le lien Wave n'est donné qu'avec une réservation.
    expect(reglages.data).not.toHaveProperty("wave_link");
    expect((universites.data as PublicUniversity[]).map((u) => u.id)).toEqual([
      "ziguinchor",
      "kolda",
      "bambey",
      "thies",
    ]);
    expect((liste.data as PublicTrip[]).find((t) => t.id === id)?.free_seats).toBe(12);
    const f = fiche.data as PublicTripDetail;
    expect(f.stops).toHaveLength(6);
    expect(f.boarding_points).toHaveLength(19);
  });
});

describe("comptes connectés", () => {
  it("un compte sans rôle ne voit rien, un agent lit mais n'écrit pas", async () => {
    const id = await createTrip();
    const [inconnu, agent] = await Promise.all([signedIn(null), signedIn("agent")]);
    expect((await inconnu.from("trips").select("id")).data).toEqual([]);
    const lu = await agent.from("trips").select("capacity").eq("id", id).single();
    expect(lu.data).toEqual({ capacity: 10 });
    const ecrit = await agent.from("trips").update({ capacity: 1 }).eq("id", id);
    expect(ecrit.error?.code).toBe("42501");
  });
});

it("deux bus de même nom partent à la même heure sur deux trajets", async () => {
  const depart = new Date(Date.now() + 12 * 86_400_000);
  const bus = `TEST-${randomUUID().slice(0, 8)}`;
  await createTrip({ bus, depart });
  // Même ligne et même sens : refusé. L'autre sens est un autre départ.
  await expect(createTrip({ bus, depart })).rejects.toThrow("BDT_");
  await createTrip({ bus, depart, sens: "to_campus" });
});
