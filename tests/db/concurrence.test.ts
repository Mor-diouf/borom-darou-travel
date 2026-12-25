/**
 * Plusieurs personnes au même instant, sur le vrai serveur : ce que la base
 * locale des tests, à une seule connexion, ne sait pas reproduire.
 * Numéros : tableau d'ARCHITECTURE V1.12.
 *
 * La limite anti-robot est de 30 réservations par 10 minutes et par connexion
 * internet : ce fichier en fait une quinzaine. Relancé plus de deux fois de suite,
 * il échoue avec BDT_RATE_LIMITED ; attendre 10 minutes.
 *
 * À savoir : ces demandes partent toutes du même ordinateur, et le compteur
 * anti-robot, commun à une adresse IP, les fait déjà passer l'une après l'autre.
 * C'est donc le cas 12 qui échoue si l'on retire le verrou des voyages, pas le 11.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { MyBooking, PassengerReply, ReserveResult } from "@/lib/domain/booking-types";
import type { PublicTripDetail } from "@/lib/domain/public-types";

import { groupe, reservePayload, type Passager } from "../payload";
import { anon, cleanup, createTrip, service, signedIn } from "./helpers";

let agentA: SupabaseClient;
let agentB: SupabaseClient;
beforeAll(async () => {
  [agentA, agentB] = await Promise.all([signedIn("agent"), signedIn("agent")]);
});
afterAll(cleanup);

/** Numéro de téléphone tiré au hasard, pour ne pas gêner un autre essai. */
const tel = () => `70${String(Math.floor(Math.random() * 1e7)).padStart(7, "0")}`;

/** Prépare la demande maintenant ; la fonction renvoyée l'envoie. */
async function demande(tripId: string, passagers: Passager[]) {
  const { data } = await anon.rpc("get_public_trip", { p_trip_ref: tripId });
  const p_payload = reservePayload(data as PublicTripDetail, passagers);
  return async () => {
    const r = await anon.rpc("passenger_reserve", { p_payload });
    if (r.error) throw new Error(r.error.message);
    return r.data as PassengerReply<ReserveResult>;
  };
}

async function reserver(tripId: string, passagers: Passager[]): Promise<ReserveResult> {
  const r = await (await demande(tripId, passagers))();
  if (!r.ok) throw new Error(r.code);
  return r;
}

async function placesLibres(tripId: string): Promise<number> {
  const { data } = await anon.rpc("get_public_trip", { p_trip_ref: tripId });
  return (data as PublicTripDetail).free_seats;
}

describe("au même instant", () => {
  it("six étudiants, une seule place : un seul l'obtient (11)", async () => {
    const t = await createTrip({ capacite: 1 });
    const envois = await Promise.all(
      Array.from({ length: 6 }, (_, i) => demande(t, groupe(1, tel(), `Course ${i}`))),
    );
    const reponses = await Promise.all(envois.map((envoyer) => envoyer()));
    expect(reponses.filter((r) => r.ok)).toHaveLength(1);
    expect(reponses.filter((r) => !r.ok)).toEqual(
      Array(5).fill({ ok: false, code: "BDT_BUS_FULL", details: { free_seats: 0 } }),
    );
    expect(await placesLibres(t)).toBe(0);
  });

  it("valider une expirée et réserver la même place : une seule des deux réussit (12)", async () => {
    for (let essai = 0; essai < 2; essai++) {
      const t = await createTrip({ capacite: 1 });
      const expiree = await reserver(t, groupe(1, tel()));
      await service
        .from("passengers")
        .update({ expires_at: new Date(Date.now() - 1000).toISOString() })
        .eq("booking_id", expiree.booking_id);
      const envoyer = await demande(t, groupe(1, tel()));
      const [validation, reservation] = await Promise.all([
        agentA.rpc("admin_validate", { p_booking_id: expiree.booking_id }),
        envoyer(),
      ]);
      const reussites = [validation.error === null, reservation.ok];
      expect(reussites.filter(Boolean)).toHaveLength(1);
      const refus = validation.error?.message ?? (reservation.ok ? null : reservation.code);
      expect(refus).toBe("BDT_BUS_FULL");
      const { count } = await service
        .from("passengers")
        .select("id", { count: "exact", head: true })
        .eq("trip_id", t)
        .or("state.eq.confirmed,expires_at.gt.now()");
      expect(count).toBe(1);
    }
  });

  it("deux admins valident : une seule validation, un seul message (13)", async () => {
    const t = await createTrip();
    const r = await reserver(t, groupe(2, tel()));
    await anon.rpc("passenger_register_device", {
      p_session: r.session,
      p_device_token: `test-${r.booking_id}`,
      p_platform: "android",
    });
    const reponses = await Promise.all(
      [agentA, agentB, agentA, agentB].map((a) =>
        a.rpc("admin_validate", { p_booking_id: r.booking_id }),
      ),
    );
    const donnees = reponses.map((x) => x.data as { validated: number; already: boolean });
    expect(donnees.filter((d) => !d.already)).toEqual([{ validated: 2, already: false }]);
    expect(donnees.filter((d) => d.already)).toHaveLength(3);
    const { data } = await service
      .from("outbound_messages")
      .select("id")
      .eq("booking_id", r.booking_id)
      .eq("kind", "booking_validated");
    expect(data).toHaveLength(1);
  });

  it("la même demande envoyée trois fois : une seule réservation", async () => {
    const t = await createTrip();
    const envoyer = await demande(t, groupe(1, tel()));
    const r = await Promise.all([envoyer(), envoyer(), envoyer()]);
    expect(new Set(r.map((x) => x.ok && x.booking_id)).size).toBe(1);
    expect(await placesLibres(t)).toBe(9);
  });
});

it("le parcours complet : réserver, choisir l'acompte, valider, retrouver son billet", async () => {
  const t = await createTrip();
  const num = tel();
  const r = await reserver(t, groupe(2, num, "Parcours"));
  expect(r).toMatchObject({ total: 16000, deposit_total: expect.any(Number) });
  const choix = await anon.rpc("passenger_choose_payment", {
    p_session: r.session,
    p_booking_id: r.booking_id,
    p_deposit: true,
  });
  expect(choix.data).toEqual({ ok: true });
  const { data: attente } = await agentA
    .from("admin_passengers")
    .select("full_name, status")
    .eq("booking_id", r.booking_id)
    .order("created_at");
  expect(attente).toEqual([
    { full_name: "Parcours A", status: "pending" },
    { full_name: "Parcours B", status: "pending" },
  ]);
  await agentB.rpc("admin_validate", { p_booking_id: r.booking_id });

  const { data: connexion } = await anon.rpc("passenger_login", { p_phone: num, p_code: r.code });
  const { data: billets } = await anon.rpc("passenger_get_bookings", {
    p_session: (connexion as { session: string }).session,
  });
  const [b] = (billets as { bookings: MyBooking[] }).bookings;
  expect(b!.passengers.map((p) => p.status)).toEqual(["confirmed", "confirmed"]);
  for (const p of b!.passengers) {
    expect(p.paid_amount).toBe(p.deposit);
    expect(p.remaining).toBe(p.price - p.deposit);
  }
});
