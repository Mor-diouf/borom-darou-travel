/**
 * Le projet de test en ligne : les migrations y sont appliquées et la sécurité
 * est la même que dans les tests locaux, à travers la vraie API.
 */
import { afterAll, describe, expect, it } from "vitest";

import type { PublicTrip, PublicTripDetail } from "@/lib/domain/public-types";

import { LIEN_FICTIF } from "../../scripts/voyage-test";
import { anon, cleanup, createTrip, service, signedIn } from "./helpers";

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
  "route_template_points",
  "route_template_stops",
  "route_templates",
  "trip_stops",
  "trips",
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

  it("lit les réglages, les départs et la fiche d'un départ, sans le lien de paiement", async () => {
    const id = await createTrip({ origin: "Dakar", capacite: 12 });
    const [reglages, liste, fiche] = await Promise.all([
      anon.rpc("get_public_settings"),
      anon.rpc("get_public_trips"),
      anon.rpc("get_public_trip", { p_trip_ref: id }),
    ]);
    expect(reglages.data).toMatchObject({ deposit_amount: 1500, booking_expiry_hours: 4 });
    expect((liste.data as PublicTrip[]).find((t) => t.id === id)?.free_seats).toBe(12);
    const f = fiche.data as PublicTripDetail;
    expect(f.stops).toHaveLength(16);
    expect(f.boarding_points).toHaveLength(18);
    expect(JSON.stringify([liste.data, f])).not.toContain(LIEN_FICTIF);
  });
});

describe("comptes connectés", () => {
  it("un compte sans rôle ne voit rien, un agent lit mais n'écrit pas", async () => {
    const id = await createTrip();
    const [inconnu, agent] = await Promise.all([signedIn(null), signedIn("agent")]);
    expect((await inconnu.from("trips").select("id")).data).toEqual([]);
    const lu = await agent.from("trips").select("payment_url").eq("id", id).single();
    expect(lu.data).toEqual({ payment_url: LIEN_FICTIF });
    const ecrit = await agent.from("trips").update({ capacity: 1 }).eq("id", id);
    expect(ecrit.error?.code).toBe("42501");
  });
});

it("données de départ : 32 arrêts de modèle", async () => {
  const { data, error } = await service.from("route_template_stops").select("origin");
  expect(error).toBeNull();
  expect(data).toHaveLength(32);
});
