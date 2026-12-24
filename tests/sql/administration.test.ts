/** Ce que lisent les pages de l'administration (migration 0014). */
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { AdminTrip, JournalEntry } from "@/lib/domain/admin-types";
import type { PublicTripDetail } from "@/lib/domain/public-types";

import { groupe } from "../payload";
import { ANON, expectRefused, PAYMENT_URL, TestDb, type Actor } from "./harness";

let db: TestDb;
let owner: Actor;
let agent: Actor;
let inconnu: Actor;
beforeAll(async () => {
  db = await TestDb.create();
  owner = await db.account("owner");
  agent = await db.account("agent");
  inconnu = await db.account();
});
afterAll(() => db.close());

let n = 0;
const tel = () => String(760000000 + ++n);

describe("créer une caravane avec les arrêts du formulaire", () => {
  const creer = (o: object) =>
    db.rpc<{ id: string }>(owner, "admin_create_trip", {
      p_payload: {
        bus_label: `Bus ${++n}`,
        origin: "Ziguinchor",
        departure_at: "2027-01-02T19:30:00Z",
        capacity: 50,
        payment_url: PAYMENT_URL,
        is_published: true,
        stops: [{ name: "Kaolack", fare: 9000 }],
        points: [{ stop: null, name: "Entre-pavillon" }],
        ...o,
      },
    });
  const fiche = async (id: string) =>
    (await db.rpc<PublicTripDetail | null>(ANON, "get_public_trip", { p_trip_ref: id }))!;

  it("depuis Ziguinchor : exactement ce qui était affiché", async () => {
    const { id } = await creer({
      stops: [
        { name: " Kaolack ", fare: 9000 },
        { name: "Dakar", fare: 10000 },
      ],
      points: [{ name: "Entre-pavillon" }, { name: "Gare routière" }],
    });
    const f = await fiche(id);
    expect(f.stops.map((s) => [s.position, s.name, s.fare])).toEqual([
      [1, "Kaolack", 9000],
      [2, "Dakar", 10000],
    ]);
    expect(f.boarding_points.map((b) => [b.position, b.name, b.stop_id])).toEqual([
      [1, "Entre-pavillon", null],
      [2, "Gare routière", null],
    ]);
  });

  it("depuis Dakar : chaque point va à son arrêt, un arrêt sans point reçoit le sien", async () => {
    const { id } = await creer({
      origin: "Dakar",
      stops: [
        { name: "Dakar", fare: 9000 },
        { name: "Mbour", fare: 8000 },
      ],
      points: [
        { stop: "Dakar", name: "Sédiment" },
        { stop: "dakar", name: "Diamniadio" },
      ],
    });
    const f = await fiche(id);
    const arret = (nom: string) => f.stops.find((s) => s.name === nom)!.id;
    expect(
      f.boarding_points
        .map((b) => [b.stop_id, b.position, b.name])
        .sort((a, b) => (a < b ? -1 : 1)),
    ).toEqual(
      [
        [arret("Dakar"), 1, "Sédiment"],
        [arret("Dakar"), 2, "Diamniadio"],
        [arret("Mbour"), 1, "Mbour"],
      ].sort((a, b) => (a < b ? -1 : 1)),
    );
  });

  it("itinéraire refusé : rien n'est créé", async () => {
    const compte = () => db.one<{ n: number }>(`select count(*)::int as n from public.trips`);
    const avant = await compte();
    for (const o of [
      { stops: [] },
      { stops: null },
      { points: [] },
      { stops: [{ name: " ", fare: 8000 }] },
      { stops: [{ name: "Kaolack", fare: -1 }] },
      {
        stops: [
          { name: "Kaolack", fare: 1 },
          { name: "KAOLACK", fare: 2 },
        ],
      },
      { points: [{ stop: "Kaolack", name: "Depuis Ziguinchor, le lieu de départ est commun" }] },
      { origin: "Dakar", points: [{ stop: "Arrêt inconnu", name: "Sédiment" }] },
    ]) {
      await expectRefused(creer(o), "BDT_INVALID_INPUT");
    }
    expect(await compte()).toEqual(avant);
  });
});

describe("liste des voyages", () => {
  const lire = async (a: Actor, id: string) =>
    (await db.as<AdminTrip>(a, `select * from public.admin_trips where id = $1`, [id]))[0];

  it("places, acomptes reçus et reste à encaisser", async () => {
    const id = await db.trip({ capacity: 10 });
    const valide = await db.reserveOk(id, groupe(2, tel()));
    await db.rpc(agent, "admin_validate", { p_booking_id: valide.booking_id });
    await db.rpc(agent, "admin_board_passenger", { p_passenger_id: valide.ids[0] });
    await db.reserveOk(id, groupe(3, tel()));
    await db.expire((await db.reserveOk(id, groupe(1, tel()))).booking_id);
    await db.passenger(id, { state: "cancelled", phone: tel() });
    // Annulé après validation : l'acompte est conservé, moins ce qui a été rendu.
    const annule = await db.reserveOk(id, groupe(1, tel()));
    await db.rpc(agent, "admin_validate", { p_booking_id: annule.booking_id });
    await db.rpc(owner, "admin_cancel_passenger", { p_passenger_id: annule.ids[0] });
    await db.rpc(owner, "admin_record_refund", { p_passenger_id: annule.ids[0], p_amount: 500 });

    expect(await lire(agent, id)).toMatchObject({
      confirmed: 2,
      boarded: 1,
      pending: 3,
      expired: 1,
      free_seats: await db.freeSeats(id),
      received: 2 * 1500 + 1500 - 500,
      to_collect: 2 * (8000 - 1500),
    });
    expect(await db.freeSeats(id)).toBe(5);
  });

  it("invisible sans rôle dans l'équipe", async () => {
    const id = await db.trip();
    expect(await lire(agent, id)).toMatchObject({ pending: 0, free_seats: 60 });
    expect(await lire(inconnu, id)).toBeUndefined();
  });
});

it("recherche : sans accents, par nom ou par numéro, y compris celui qui a payé", async () => {
  const numero = tel();
  await db.passenger(await db.trip(), { name: "Ndèye Aïssatou SARR", phone: numero });
  const chercher = async (mot: string) =>
    (
      await db.as(agent, `select id from public.admin_passengers where search like $1`, [
        `%${mot}%`,
      ])
    ).length;
  expect(await chercher("ndeye aissatou sarr")).toBe(1);
  expect(await chercher(numero.slice(2))).toBe(1);
  expect(await chercher("inconnue")).toBe(0);
});

describe("journal", () => {
  const lire = (a: Actor) =>
    db.as<JournalEntry>(a, `select * from public.admin_journal order by at desc limit 3`);

  it("une ligne par action, avec l'auteur et ce qui a changé", async () => {
    const trip = await db.trip({ bus: "Bus du journal" });
    const { passenger } = await db.passenger(trip, { phone: tel() });
    await db.rpc(agent, "admin_update_passenger", {
      p_passenger_id: passenger,
      p_payload: { full_name: "Awa Fall", phone: "779999999" },
    });
    const [derniere] = await lire(owner);
    expect(derniere).toMatchObject({
      action: "Fiche passager modifiée",
      actor_kind: "admin",
      actor: "Test agent",
    });
    // La fiche et la réservation, dont le nom et le numéro suivent : une seule action.
    expect(derniere!.changes).toHaveLength(2);
    expect(derniere!.changes.find((c) => c.table === "passengers")).toMatchObject({
      op: "UPDATE",
      name: "Awa Fall",
      bus: "Bus du journal",
      fields: { full_name: ["Awa Diop", "Awa Fall"] },
    });
  });

  it("nomme le passager d'un remboursement", async () => {
    const { passenger } = await db.passenger(await db.trip(), {
      name: "Fatou Sow",
      phone: tel(),
      state: "confirmed",
    });
    await db.rpc(owner, "admin_record_refund", { p_passenger_id: passenger, p_amount: 500 });
    expect((await lire(owner))[0]!.changes[0]!.name).toBe("Fatou Sow");
  });

  it("réservé à l'owner", async () => {
    expect(await lire(owner)).not.toEqual([]);
    expect(await lire(agent)).toEqual([]);
    expect(await lire(inconnu)).toEqual([]);
  });
});
