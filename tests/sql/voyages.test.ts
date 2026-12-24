/** Voyages, arrêts, points, corbeille et réglages (owner). */
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { PublicTripDetail } from "@/lib/domain/public-types";

import { groupe } from "../payload";
import { ANON, expectRefused, PAYMENT_URL, TestDb, type Actor } from "./harness";

let db: TestDb;
let owner: Actor;
beforeAll(async () => {
  db = await TestDb.create();
  owner = await db.account("owner");
});
afterAll(() => db.close());

let n = 0;
const tel = () => String(700000000 + ++n);
const DEPART = "2027-01-02T19:30:00.000Z";

type Version = { id: string; version: number };
const creer = (o: object = {}) =>
  db.rpc<Version>(owner, "admin_create_trip", {
    p_payload: {
      bus_label: ` Bus ${++n} `,
      origin: "Ziguinchor",
      departure_at: DEPART,
      capacity: 50,
      payment_url: PAYMENT_URL,
      is_published: true,
      ...o,
    },
  });
const modifier = (v: Version, p_payload: object) =>
  db.rpc<Version>(owner, "admin_update_trip", {
    p_trip_id: v.id,
    p_version: v.version,
    p_payload,
  });
const publier = (v: Version, p_published: boolean) =>
  db.rpc<Version>(owner, "admin_set_trip_published", {
    p_trip_id: v.id,
    p_version: v.version,
    p_published,
  });
const arrets = (v: Version, p_stops: unknown) =>
  db.rpc<Version>(owner, "admin_save_stops", {
    p_trip_id: v.id,
    p_version: v.version,
    p_stops: JSON.stringify(p_stops),
  });
const points = (v: Version, p_points: unknown) =>
  db.rpc<Version>(owner, "admin_save_boarding_points", {
    p_trip_id: v.id,
    p_version: v.version,
    p_points: JSON.stringify(p_points),
  });
const voyage = (id: string) =>
  db.one<Record<string, unknown>>(`select * from public.trips where id = $1`, [id]);
const fiche = (id: string) =>
  db.rpc<PublicTripDetail | null>(ANON, "get_public_trip", { p_trip_ref: id });

describe("créer une caravane", () => {
  it("itinéraire recopié du modèle, valeurs par défaut", async () => {
    const v = await creer({ origin: "Dakar", bus_label: "  Bus 12 " });
    expect(await voyage(v.id)).toMatchObject({
      bus_label: "Bus 12",
      bus_number: 12,
      boarding_time: "15:30:00",
      registration_closes_at: new Date("2027-01-02T18:30:00Z"),
      created_by: owner.uid,
    });
    const f = (await fiche(v.id))!;
    expect(f.stops).toHaveLength(16);
    // 3 points à Dakar, 1 à Mbour, et un point au nom de l'arrêt pour les 14 autres.
    expect(f.boarding_points).toHaveLength(18);
  });

  it("brouillon possible sans lien de paiement, publication non", async () => {
    await expectRefused(creer({ payment_url: " " }), "BDT_PAYMENT_LINK_REQUIRED");
    const v = await creer({ payment_url: null, is_published: false });
    await expectRefused(publier(v, true), "BDT_PAYMENT_LINK_REQUIRED");
    const v2 = await modifier(v, { payment_url: PAYMENT_URL });
    const v3 = await publier(v2, true);
    await expectRefused(modifier(v3, { payment_url: "" }), "BDT_PAYMENT_LINK_REQUIRED");
    expect(await fiche(v.id)).not.toBeNull();
    await publier(v3, false);
    expect(await fiche(v.id)).toBeNull();
  });

  it("valeurs refusées", async () => {
    await expectRefused(creer({ departure_at: "2020-01-01T10:00:00Z" }), "BDT_DEPARTURE_PAST");
    for (const o of [
      { departure_at: null },
      { departure_at: "demain" },
      { origin: "Thiès" },
      { capacity: 0 },
      { bus_label: " " },
      { payment_url: "http://pay.wave.com" },
      { registration_closes_at: "2027-01-02T20:00:00Z" },
    ]) {
      await expectRefused(creer(o), "BDT_INVALID_INPUT");
    }
    await creer({ bus_label: "Bus 99" });
    await expectRefused(creer({ bus_label: "bus 99" }), "BDT_BUS_ALREADY_SCHEDULED");
  });
});

describe("modifier", () => {
  it("deux admins en même temps : le second doit relire", async () => {
    const v = await creer();
    await modifier(v, { boarding_time: "16:00" });
    await expectRefused(modifier(v, { boarding_time: "17:00" }), "BDT_VERSION_CONFLICT");
    expect((await voyage(v.id)).boarding_time).toBe("16:00:00");
  });

  it("la capacité ne descend pas sous les places occupées", async () => {
    const v = await creer();
    await db.reserveOk(v.id, groupe(3, tel()));
    await expectRefused(modifier(v, { capacity: 2 }), "BDT_CAPACITY_TOO_SMALL");
    await modifier(v, { capacity: 3 });
    expect((await fiche(v.id))!.free_seats).toBe(0);
  });

  it("départ avancé : une réservation en attente ne dépasse pas la nouvelle heure", async () => {
    const v = await creer();
    const r = await db.reserveOk(v.id, groupe(1, tel()));
    const depart = new Date(Date.now() + 2 * 3_600_000);
    await modifier(v, {
      departure_at: depart.toISOString(),
      registration_closes_at: new Date(depart.getTime() - 3_600_000).toISOString(),
    });
    const { expires_at } = await db.one<{ expires_at: Date }>(
      `select expires_at from public.passengers where booking_id = $1`,
      [r.booking_id],
    );
    expect(expires_at).toEqual(depart);
  });

  it("le sens change tant que personne n'est inscrit", async () => {
    const v = await creer();
    const v2 = await modifier(v, { origin: "Dakar" });
    expect((await fiche(v.id))!.stops[0]!.name).toBe("Dakar");
    await db.reserveOk(v.id, groupe(1, tel()));
    await expectRefused(modifier(v2, { origin: "Ziguinchor" }), "BDT_ORIGIN_LOCKED");
  });
});

describe("arrêts et tarifs", () => {
  it("ajouter, retirer, réordonner, changer un tarif sans toucher aux inscrits", async () => {
    const v = await creer({ origin: "Dakar" });
    const r = await db.reserveOk(v.id, groupe(1, tel()));
    const avant = (await fiche(v.id))!.stops;
    const kaolack = avant.find((s) => s.name === "Kaolack")!;
    const mbour = avant.find((s) => s.name === "Mbour")!;
    await arrets(v, [{ ...mbour }, { ...kaolack, fare: 9000 }, { name: "Touba", fare: 7000 }]);
    const f = (await fiche(v.id))!;
    expect(f.stops.map((s) => [s.position, s.name, s.fare])).toEqual([
      [1, "Mbour", 8500],
      [2, "Kaolack", 9000],
      [3, "Touba", 7000],
    ]);
    // Un arrêt de montée ajouté reçoit son point.
    expect(f.boarding_points.map((b) => b.name).sort()).toEqual(["Kaolack", "Pamecas", "Touba"]);
    expect(await db.one(`select price from public.passengers where id = $1`, [r.ids[0]])).toEqual({
      price: 8000,
    });
  });

  it("un arrêt choisi par un passager ne peut être ni supprimé ni renommé", async () => {
    const v = await creer();
    await db.reserveOk(v.id, groupe(1, tel()));
    const liste = (await fiche(v.id))!.stops;
    await expectRefused(
      arrets(
        v,
        liste.filter((s) => s.name !== "Kaolack"),
      ),
      "BDT_STOP_IN_USE",
      { stop: "Kaolack" },
    );
    await expectRefused(
      arrets(
        v,
        liste.map((s) => (s.name === "Kaolack" ? { ...s, name: "Kaolak" } : s)),
      ),
      "BDT_STOP_IN_USE",
    );
  });

  it("valeurs refusées", async () => {
    const v = await creer();
    await expectRefused(arrets(v, []), "BDT_INVALID_INPUT");
    await expectRefused(arrets(v, { name: "Mbour" }), "BDT_INVALID_INPUT");
    await expectRefused(arrets(v, [{ name: "Mbour", fare: -1 }]), "BDT_INVALID_INPUT");
    await expectRefused(
      arrets(v, [
        { name: "Mbour", fare: 1 },
        { name: "mbour", fare: 1 },
      ]),
      "BDT_INVALID_INPUT",
    );
    // L'arrêt d'un autre voyage n'est pas modifiable d'ici.
    const autre = (await fiche((await creer()).id))!.stops[0]!;
    await expectRefused(arrets(v, [autre]), "BDT_NOT_FOUND");
    expect((await fiche(v.id))!.stops).toHaveLength(16);
  });
});

describe("points d'embarquement", () => {
  it("un point utilisé se désactive, il ne se supprime pas", async () => {
    const v = await creer();
    await db.reserveOk(v.id, groupe(1, tel()));
    const abc = (await fiche(v.id))!.boarding_points[0]!;
    await expectRefused(points(v, [{ name: "Portail UASZ" }]), "BDT_POINT_IN_USE", {
      point: "ENTRE-PAVILLON ABC",
    });
    await points(v, [{ ...abc, is_active: false }, { name: " Portail UASZ " }]);
    expect((await fiche(v.id))!.boarding_points.map((b) => b.name)).toEqual(["Portail UASZ"]);
  });

  it("depuis Dakar, chaque point appartient à un arrêt du voyage", async () => {
    const v = await creer({ origin: "Dakar" });
    const mbour = (await fiche(v.id))!.stops.find((s) => s.name === "Mbour")!;
    await expectRefused(points(v, [{ name: "Sans arrêt" }]), "BDT_INVALID_INPUT");
    const ailleurs = (await fiche((await creer({ origin: "Dakar" })).id))!.stops[0]!;
    await expectRefused(
      points(v, [{ name: "Ailleurs", stop_id: ailleurs.id }]),
      "BDT_INVALID_INPUT",
    );
    await points(v, [{ name: "Saly", stop_id: mbour.id }]);
    expect((await fiche(v.id))!.boarding_points).toMatchObject([
      { name: "Saly", stop_id: mbour.id, position: 1 },
    ]);
  });
});

describe("corbeille", () => {
  it("le voyage disparaît du site, ses réservations restent ; restauré, il est en brouillon", async () => {
    const v = await creer({ bus_label: "Bus 55" });
    const r = await db.reserveOk(v.id, groupe(1, tel()));
    const supprimer = () =>
      db.rpc(owner, "admin_delete_trip", { p_trip_id: v.id, p_version: v.version });
    const restaurer = () => db.rpc(owner, "admin_restore_trip", { p_trip_id: v.id });
    await expectRefused(restaurer(), "BDT_NOT_FOUND");
    await supprimer();
    expect(await fiche(v.id)).toBeNull();
    expect(await db.statuses(r.booking_id)).toEqual(["pending"]);
    await expectRefused(modifier({ ...v, version: 1 }, { capacity: 60 }), "BDT_TRIP_DELETED");
    const remplacant = await creer({ bus_label: "Bus 55" });
    await expectRefused(restaurer(), "BDT_BUS_ALREADY_SCHEDULED");
    await modifier(remplacant, { bus_label: "Bus 56" });
    await restaurer();
    expect(await voyage(v.id)).toMatchObject({ deleted_at: null, is_published: false });
  });
});

describe("réglages", () => {
  const regler = (p_payload: object) => db.rpc(owner, "admin_update_settings", { p_payload });

  it("chaque réglage est modifiable, seul ou avec d'autres", async () => {
    const colonnes = await db.query<{ nom: string }>(
      `select column_name as nom from information_schema.columns
       where table_schema = 'public' and table_name = 'public_settings'
         and column_name not in ('id', 'updated_at', 'updated_by')`,
    );
    const valeurs: Record<string, unknown> = {
      photo_focus_y: 40,
      photo_zoom: 1.5,
      deposit_amount: 2000,
      booking_expiry_hours: 6,
      max_seats_per_booker: 4,
      gathering_hours: 3,
      notice_hours: 24,
      whatsapp_enabled: true,
      brand_suffix: "TEST",
      tagline: "TEST",
    };
    for (const { nom } of colonnes) {
      valeurs[nom] ??= /_url$/.test(nom)
        ? "https://example.com/x"
        : /(phone|number)$/.test(nom)
          ? "771234567"
          : "Texte";
    }
    const avant = await db.rpc<Record<string, unknown>>(ANON, "get_public_settings");
    await regler(valeurs);
    // Si une colonne est oubliée dans admin_update_settings, elle garde son ancienne valeur.
    expect(await db.rpc(ANON, "get_public_settings")).toEqual(valeurs);
    await regler({ deposit_amount: 1500 });
    expect(await db.rpc(ANON, "get_public_settings")).toEqual({ ...valeurs, deposit_amount: 1500 });
    await regler(avant);
    expect(await db.rpc(ANON, "get_public_settings")).toEqual(avant);
  });

  it("valeurs refusées", async () => {
    for (const p of [
      { deposit_amount: 0 },
      { booking_expiry_hours: null },
      { contact_phone: "77 12" },
      { whatsapp_group_url: "http://x" },
      { photo_zoom: "grand" },
    ]) {
      await expectRefused(regler(p), "BDT_INVALID_INPUT");
    }
  });
});
