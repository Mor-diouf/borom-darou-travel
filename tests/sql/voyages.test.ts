/** Voyages et leur trajet, universités, corbeille et réglages (owner). */
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { PublicTripDetail } from "@/lib/domain/public-types";
import type { Direction } from "@/lib/domain/types";

import { groupe } from "../payload";
import { DAKAR, trajet } from "../trajets";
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
/** Au retour par défaut : l'arrêt est la destination. */
const creer = (o: object = {}) =>
  db.rpc<Version>(owner, "admin_create_trip", {
    p_payload: {
      bus_label: ` Bus ${++n} `,
      university_id: "ziguinchor",
      direction: "from_campus",
      stops: trajet((o as { direction?: Direction }).direction ?? "from_campus"),
      departure_at: DEPART,
      boarding_time: "17:30",
      capacity: 50,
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
/** Change le trajet, comme le formulaire : tout est renvoyé. */
const tracer = (v: Version, stops: unknown, o: object = {}) =>
  modifier(v, { university_id: "ziguinchor", direction: "from_campus", stops, ...o });
/** Lieux d'un arrêt, ou de l'université (null). */
const noms = (f: PublicTripDetail | null, stop: string | null) => {
  const id = stop && f!.stops.find((s) => s.name === stop)!.id;
  return f!.boarding_points.filter((b) => b.stop_id === id).map((b) => b.name);
};
const voyage = (id: string) =>
  db.one<Record<string, unknown>>(`select * from public.trips where id = $1`, [id]);
const fiche = (id: string) =>
  db.rpc<PublicTripDetail | null>(ANON, "get_public_trip", { p_trip_ref: id });

describe("créer une caravane", () => {
  it("trajet écrit par l'organisateur, valeurs par défaut", async () => {
    const v = await creer({
      direction: "to_campus",
      bus_label: "  Bus 12 ",
      stops: [
        {
          name: " Touba ",
          fare: 9000,
          points: [{ name: "Grande Mosquée" }, { name: "Gare", fare: 9500 }],
        },
        { name: "Kaolack", fare: 7000 },
      ],
    });
    expect(await voyage(v.id)).toMatchObject({
      bus_label: "Bus 12",
      bus_number: 12,
      boarding_time: "17:30:00",
      registration_closes_at: new Date("2027-01-02T18:30:00Z"),
      created_by: owner.uid,
    });
    const f = (await fiche(v.id))!;
    expect(f).toMatchObject({ cities: ["Touba", "Ziguinchor"], min_fare: 7000 });
    expect(f.stops.map((s) => [s.position, s.name, s.fare])).toEqual([
      [1, "Touba", 9000],
      [2, "Kaolack", 7000],
    ]);
    // Sans lieu précis, on monte à un point au nom de l'arrêt.
    expect(noms(f, "Touba")).toEqual(["Grande Mosquée", "Gare"]);
    expect(noms(f, "Kaolack")).toEqual(["Kaolack"]);
  });

  it("retour : l'arrivée donne le nom du trajet, on monte aux rendez-vous choisis", async () => {
    const o = {
      stops: [
        { name: "Kaolack", fare: 7000 },
        { name: "Touba", fare: 9000 },
      ],
    };
    const f = (await fiche((await creer({ ...o, campus_points: [{ name: "Portail" }] })).id))!;
    expect(f.cities).toEqual(["Ziguinchor", "Touba"]);
    expect(noms(f, null)).toEqual(["Portail"]);
    // Rien d'écrit : ceux de l'université.
    expect(noms(await fiche((await creer(o)).id), null)).toEqual(["ENTRE-PAVILLON ABC"]);
  });

  it("les bus d'un même trajet sont réunis ; Bambey et Thiès sont ouvertes", async () => {
    const [a, b] = [await creer(), await creer({ direction: "to_campus" })];
    expect((await voyage(a.id)).route_id).toBe((await voyage(b.id)).route_id);
    for (const university_id of ["bambey", "thies"]) {
      const f = (await fiche((await creer({ university_id })).id))!;
      expect(f).toMatchObject({ is_open: true, university: { id: university_id } });
    }
  });

  it("sans lien Wave dans les réglages : brouillon possible, publication non", async () => {
    const lien = (url: string | null) =>
      db.query(`update public.public_settings set wave_link = $1`, [url]);
    await lien(null);
    await expectRefused(creer(), "BDT_PAYMENT_LINK_REQUIRED");
    const v = await creer({ is_published: false });
    await expectRefused(publier(v, true), "BDT_PAYMENT_LINK_REQUIRED");
    await lien(PAYMENT_URL);
    const v2 = await publier(v, true);
    expect(await fiche(v.id)).not.toBeNull();
    await publier(v2, false);
    expect(await fiche(v.id)).toBeNull();
  });

  it("un trajet sans prix ne se publie pas", async () => {
    const stops = [{ name: "Touba", fare: 0 }];
    await expectRefused(creer({ stops }), "BDT_FARES_MISSING");
    const v = await creer({ stops, is_published: false });
    await expectRefused(publier(v, true), "BDT_FARES_MISSING");
    await publier(await tracer(v, [{ name: "Touba", fare: 9000 }]), true);
    expect((await fiche(v.id))!.min_fare).toBe(9000);
  });

  it("tant qu'une caravane est en vente, il reste toujours un moyen de payer", async () => {
    const regler = (p_payload: object) => db.rpc(owner, "admin_update_settings", { p_payload });
    await creer();
    await expectRefused(regler({ wave_link: " " }), "BDT_PAYMENT_LINK_REQUIRED");
    // Compte Wave relié : le lien ne sert plus.
    await regler({ wave_auto: true, wave_link: null });
    await creer();
    await expectRefused(regler({ wave_auto: false }), "BDT_PAYMENT_LINK_REQUIRED");
    await regler({ wave_auto: false, wave_link: PAYMENT_URL });
  });

  it("deux bus à la même heure sur des trajets différents ; pas deux fois sur le même", async () => {
    await creer({ bus_label: "Bus 16h" });
    await creer({ bus_label: "Bus 16h", university_id: "kolda" });
    await expectRefused(creer({ bus_label: "bus 16H" }), "BDT_BUS_ALREADY_SCHEDULED");
  });

  it("valeurs refusées", async () => {
    await expectRefused(creer({ departure_at: "2020-01-01T10:00:00Z" }), "BDT_DEPARTURE_PAST");
    for (const o of [
      { departure_at: null },
      { departure_at: "demain" },
      { direction: "Dakar" },
      { direction: null },
      { university_id: "inconnue" },
      { university_id: null },
      { boarding_time: null },
      { campus_points: [{ name: "Portail" }, { name: "portail" }] },
      { capacity: 0 },
      { bus_label: " " },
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

  it("le trajet et le sens changent tant que personne n'est inscrit", async () => {
    const v = await creer();
    await expectRefused(modifier(v, { direction: "to_campus" }), "BDT_INVALID_INPUT");
    const v2 = await tracer(v, trajet("to_campus"), { direction: "to_campus" });
    const f = (await fiche(v.id))!;
    expect(f.stops[0]!.name).toBe("Dakar");
    expect(noms(f, null)).toEqual([]);
    const v3 = await tracer(v2, trajet("from_campus"), { university_id: "kolda" });
    expect((await fiche(v.id))!.cities).toEqual(["Kolda", "Dakar"]);
    await db.reserveOk(v.id, groupe(1, tel()));
    for (const o of [{}, { university_id: "kolda", direction: "to_campus" }]) {
      await expectRefused(tracer(v3, trajet("from_campus"), o), "BDT_ORIGIN_LOCKED");
    }
    const sansDakar = trajet("from_campus").slice(0, -1);
    await expectRefused(tracer(v3, sansDakar, { university_id: "kolda" }), "BDT_ORIGIN_LOCKED");
    // Changer autre chose ne demande pas de renvoyer le trajet.
    await modifier(v3, { capacity: 40 });
    expect((await fiche(v.id))!.stops).toHaveLength(6);
  });
});

describe("arrêts d'une caravane", () => {
  const ALLER = { direction: "to_campus" };
  const arret = (nom: string) => DAKAR.find((s) => s.name === nom)!;

  it("changer un prix ou un arrêt ne touche ni aux inscrits, ni aux autres caravanes", async () => {
    const [v, autre] = [await creer(), await creer()];
    const r = await db.reserveOk(v.id, groupe(1, tel()));
    await tracer(v, [
      { ...arret("Kaolack"), fare: 8200 },
      { name: "Thiès", fare: 9000 },
      { ...arret("Dakar"), fare: 8800 },
    ]);
    expect((await fiche(v.id))!.stops.map((s) => [s.position, s.name, s.fare])).toEqual([
      [1, "Kaolack", 8200],
      [2, "Thiès", 9000],
      [3, "Dakar", 8800],
    ]);
    expect((await fiche(autre.id))!.stops).toHaveLength(6);
    expect(await db.one(`select price from public.passengers where id = $1`, [r.ids[0]])).toEqual({
      price: 8000,
    });
  });

  it("un arrêt ou un point retiré reste sur les billets, mais n'est plus proposé", async () => {
    const v = await creer({ direction: "to_campus" });
    const r = await db.reserveOk(v.id, [
      { nom: "Awa Diop", tel: tel(), arret: "Dakar", point: "Sédiment" },
      { nom: "Modou Fall", tel: tel(), arret: "Kaolack" },
    ]);
    const sansSediment = { ...arret("Dakar"), points: [{ name: "Diamniadio" }] };
    const v2 = await tracer(v, [sansSediment, arret("Mbour")], ALLER);
    const f = (await fiche(v.id))!;
    expect(f.stops.map((s) => s.name)).toEqual(["Dakar", "Mbour"]);
    expect(noms(f, "Dakar")).toEqual(["Diamniadio"]);
    expect(
      await db.query(
        `select stop, boarding_point from public.admin_passengers where booking_id = $1
         order by created_at`,
        [r.booking_id],
      ),
    ).toEqual([
      { stop: "Dakar", boarding_point: "Sédiment" },
      { stop: "Kaolack", boarding_point: "Kaolack" },
    ]);
    // Remis : proposé de nouveau, sans doublon.
    await tracer(v2, DAKAR, ALLER);
    const g = (await fiche(v.id))!;
    expect(g.stops).toHaveLength(6);
    expect(noms(g, "Dakar")).toHaveLength(4);
  });

  it("un arrêt ou un lieu renommé suit sur les billets déjà émis", async () => {
    const v = await creer();
    const r = await db.reserveOk(v.id, groupe(1, tel()));
    await tracer(
      v,
      trajet("from_campus").map((s) =>
        s.name === "Kaolack" ? { ...s, name: "Kaolack Ville", was: "Kaolack" } : s,
      ),
      { campus_points: [{ name: "Pavillon ABC", was: "ENTRE-PAVILLON ABC" }, { name: "Portail" }] },
    );
    expect(noms(await fiche(v.id), null)).toEqual(["Pavillon ABC", "Portail"]);
    expect(
      await db.one(
        `select stop, boarding_point, price from public.admin_passengers where id = $1`,
        [r.ids[0]],
      ),
    ).toEqual({ stop: "Kaolack Ville", boarding_point: "Pavillon ABC", price: 8000 });
  });

  it("valeurs refusées : rien ne change", async () => {
    const v = await creer();
    for (const stops of [
      [],
      null,
      { name: "Mbour" },
      [{ name: " ", fare: 1 }],
      [{ name: "Mbour", fare: -1 }],
      [{ name: "Mbour" }],
      [{ name: "Mbour", fare: "cher" }],
      [{ name: "Mbour", fare: 1, points: [{ name: "" }] }],
      [{ name: "Mbour", fare: 1, points: [{ name: "Gare", fare: 0 }] }],
      [{ name: "Mbour", fare: 1, points: [{ name: "Gare" }, { name: "gare" }] }],
      [
        { name: "Mbour", fare: 1 },
        { name: "mbour", fare: 1 },
      ],
    ]) {
      await expectRefused(tracer(v, stops), "BDT_INVALID_INPUT");
    }
    expect((await fiche(v.id))!.stops).toHaveLength(6);
  });
});

describe("universités", () => {
  const modifierUniversite = (p_id: string, p_payload: object) =>
    db.rpc(owner, "admin_save_university", { p_id, p_payload });

  it("les rendez-vous habituels servent aux nouvelles caravanes, sans changer les autres", async () => {
    const ancienne = await creer();
    await modifierUniversite("ziguinchor", { campus_points: [" Pavillon ABC ", "Portail"] });
    expect(noms(await fiche(ancienne.id), null)).toEqual(["ENTRE-PAVILLON ABC"]);
    expect(noms(await fiche((await creer()).id), null)).toEqual(["Pavillon ABC", "Portail"]);
    await modifierUniversite("ziguinchor", { campus_points: ["ENTRE-PAVILLON ABC"] });
  });

  it("ouvrir, renommer ; valeurs refusées", async () => {
    await modifierUniversite("bambey", { is_open: false, short_name: " UADB " });
    expect(
      await db.one(`select short_name, is_open, city from public.universities where id = 'bambey'`),
    ).toEqual({ short_name: "UADB", is_open: false, city: "Bambey" });
    await modifierUniversite("bambey", { is_open: true, short_name: "UABD" });
    await expectRefused(modifierUniversite("inconnue", {}), "BDT_NOT_FOUND");
    for (const p of [
      { name: " " },
      { is_open: null },
      { campus_points: [""] },
      { campus_points: ["A", "a"] },
    ]) {
      await expectRefused(modifierUniversite("bambey", p), "BDT_INVALID_INPUT");
    }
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
      wave_auto: true,
      wave_link: "https://pay.wave.com/m/M_AUTRE/c/sn/",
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
    const lire = async () =>
      (
        await db.one<{ r: Record<string, unknown> }>(
          `select to_jsonb(s) - 'id' - 'updated_at' - 'updated_by' as r from public.public_settings s`,
        )
      ).r;
    const avant = await lire();
    await regler(valeurs);
    // Si une colonne est oubliée dans admin_update_settings, elle garde son ancienne valeur.
    expect(await lire()).toEqual(valeurs);
    await regler({ notice_hours: 12 });
    expect(await lire()).toEqual({ ...valeurs, notice_hours: 12 });
    await regler(avant);
    expect(await lire()).toEqual(avant);
    // Le site public voit tout, sauf le lien Wave : on ne paie qu'après avoir réservé.
    const { wave_link, ...publics } = avant;
    expect(wave_link).toBe(PAYMENT_URL);
    expect(await db.rpc(ANON, "get_public_settings")).toEqual(publics);
  });

  it("lien Wave collé avec un montant : seul le lien est gardé", async () => {
    await regler({ wave_link: ` ${PAYMENT_URL}?amount=8000 ` });
    const { wave_link } = await db.one<{ wave_link: string }>(
      `select wave_link from public.public_settings`,
    );
    expect(wave_link).toBe(PAYMENT_URL);
  });

  it("valeurs refusées", async () => {
    for (const p of [
      { wave_auto: null },
      { booking_expiry_hours: null },
      { contact_phone: "77 12" },
      { whatsapp_group_url: "http://x" },
      { wave_link: "https://example.com/m/x" },
      { deposit_amount: 0 },
      { photo_zoom: "grand" },
    ]) {
      await expectRefused(regler(p), "BDT_INVALID_INPUT");
    }
  });
});
