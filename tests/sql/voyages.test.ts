/** Voyages, lignes, universités, corbeille et réglages (owner). */
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import type { Route, RouteStop } from "@/lib/domain/admin-types";
import type { PublicTripDetail } from "@/lib/domain/public-types";

import { groupe } from "../payload";
import { ANON, expectRefused, PAYMENT_URL, TestDb, type Actor } from "./harness";

let db: TestDb;
let owner: Actor;
/** La ligne Dakar – Mbour – Ziguinchor. */
let dakar: string;
beforeAll(async () => {
  db = await TestDb.create();
  owner = await db.account("owner");
  dakar = await db.route();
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
      route_id: dakar,
      direction: "from_campus",
      departure_at: DEPART,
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
const ligne = (id = dakar) => db.one<Route>(`select * from public.routes where id = $1`, [id]);
/** « Arrêts et tarifs » : enregistre la ligne telle qu'elle est, sauf ce qui est donné. */
async function enregistrer(o: object, id = dakar) {
  const { version, cities, stops } = await ligne(id);
  return db.rpc<Version & { trips: number }>(owner, "admin_save_route", {
    p_route_id: id,
    p_version: version,
    p_payload: { cities, stops, ...o },
  });
}
const voyage = (id: string) =>
  db.one<Record<string, unknown>>(`select * from public.trips where id = $1`, [id]);
const fiche = (id: string) =>
  db.rpc<PublicTripDetail | null>(ANON, "get_public_trip", { p_trip_ref: id });

describe("créer une caravane", () => {
  it("itinéraire recopié de la ligne, valeurs par défaut", async () => {
    const v = await creer({ direction: "to_campus", bus_label: "  Bus 12 " });
    expect(await voyage(v.id)).toMatchObject({
      bus_label: "Bus 12",
      bus_number: 12,
      boarding_time: "15:30:00",
      registration_closes_at: new Date("2027-01-02T18:30:00Z"),
      created_by: owner.uid,
    });
    const f = (await fiche(v.id))!;
    expect(f.stops).toHaveLength(16);
    // 4 points à Dakar, 1 à Mbour, et un point au nom de l'arrêt pour les 14 autres.
    expect(f.boarding_points).toHaveLength(19);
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

  it("une ligne sans tarif ne se publie pas", async () => {
    const route_id = await db.route("kolda", "Touba");
    await expectRefused(creer({ route_id }), "BDT_FARES_MISSING");
    const v = await creer({ route_id, is_published: false });
    await expectRefused(publier(v, true), "BDT_FARES_MISSING");
    // Le tarif arrive par la ligne : le brouillon est à jour.
    expect(await enregistrer({ stops: [{ name: "Touba", fare: 9000 }] }, route_id)).toMatchObject({
      trips: 1,
    });
    await publier(v, true);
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

  it("deux bus à la même heure sur des lignes différentes ; pas deux fois sur la même", async () => {
    await creer({ bus_label: "Bus 16h" });
    await creer({ bus_label: "Bus 16h", route_id: await db.route("kolda"), is_published: false });
    await expectRefused(creer({ bus_label: "bus 16H" }), "BDT_BUS_ALREADY_SCHEDULED");
  });

  it("valeurs refusées", async () => {
    await expectRefused(creer({ departure_at: "2020-01-01T10:00:00Z" }), "BDT_DEPARTURE_PAST");
    for (const o of [
      { departure_at: null },
      { departure_at: "demain" },
      { direction: "Dakar" },
      { route_id: crypto.randomUUID() },
      { route_id: null },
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

  it("la ligne et le sens changent tant que personne n'est inscrit", async () => {
    const v = await creer();
    const v2 = await modifier(v, { direction: "to_campus" });
    expect((await fiche(v.id))!.stops[0]!.name).toBe("Dakar");
    // Kolda n'a pas encore de tarif : une caravane publiée ne peut pas y passer.
    await expectRefused(modifier(v2, { route_id: await db.route("kolda") }), "BDT_FARES_MISSING");
    await db.reserveOk(v.id, groupe(1, tel()));
    await expectRefused(modifier(v2, { direction: "from_campus" }), "BDT_ORIGIN_LOCKED");
  });
});

describe("arrêts et tarifs d'une ligne", () => {
  let depart: RouteStop[];
  beforeAll(async () => {
    depart = (await ligne()).stops;
  });
  // Chaque essai retrouve la ligne d'origine.
  afterEach(() => enregistrer({ stops: depart }));

  const arret = (nom: string) => depart.find((s) => s.name === nom)!;
  const noms = (f: PublicTripDetail | null, stop: string | null) => {
    const id = stop && f!.stops.find((s) => s.name === stop)!.id;
    return f!.boarding_points.filter((b) => b.stop_id === id).map((b) => b.name);
  };

  it("met à jour les voyages à venir dans les deux sens, sans toucher aux inscrits", async () => {
    const [aller, retour] = [await creer({ direction: "to_campus" }), await creer()];
    const r = await db.reserveOk(retour.id, groupe(1, tel()));
    await enregistrer({
      stops: [
        { name: "Thiès", fare: 9000, points: [{ name: "Gare" }, { name: "Stade", fare: 9500 }] },
        { ...arret("Mbour"), fare: 8800 },
        { ...arret("Kaolack"), fare: 8200 },
      ],
    });
    const [a, b] = [(await fiche(aller.id))!, (await fiche(retour.id))!];
    expect(a.stops.map((s) => [s.position, s.name, s.fare])).toEqual([
      [1, "Thiès", 9000],
      [2, "Mbour", 8800],
      [3, "Kaolack", 8200],
    ]);
    expect(b.stops.map((s) => s.name)).toEqual(["Kaolack", "Mbour", "Thiès"]);
    expect([noms(a, "Thiès"), noms(b, "Thiès")]).toEqual([
      ["Gare", "Stade"],
      ["Stade", "Gare"],
    ]);
    expect(a.boarding_points.find((p) => p.name === "Stade")!.fare).toBe(9500);
    expect(await db.one(`select price from public.passengers where id = $1`, [r.ids[0]])).toEqual({
      price: 8000,
    });
  });

  it("un voyage parti ou à la corbeille ne change pas", async () => {
    const [parti, jete] = [await db.trip({ inHours: -5 }), await db.trip()];
    await db.query(`update public.trips set deleted_at = now() where id = $1`, [jete]);
    await enregistrer({ stops: [arret("Mbour")] });
    for (const id of [parti, jete]) {
      expect(
        await db.query(`select id from public.trip_stops where trip_id = $1`, [id]),
      ).toHaveLength(16);
    }
  });

  it("un arrêt ou un point retiré reste sur les billets, mais n'est plus proposé", async () => {
    const v = await creer({ direction: "to_campus" });
    const r = await db.reserveOk(v.id, [
      { nom: "Awa Diop", tel: tel(), arret: "Dakar", point: "Sédiment" },
      { nom: "Modou Fall", tel: tel(), arret: "Kaolack" },
    ]);
    const sansSediment = { ...arret("Dakar"), points: [{ name: "Diamniadio" }] };
    await enregistrer({ stops: [sansSediment, arret("Mbour")] });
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
    // Remis dans la ligne : proposé de nouveau, sans doublon.
    await enregistrer({ stops: depart });
    const g = (await fiche(v.id))!;
    expect(g.stops).toHaveLength(16);
    expect(noms(g, "Dakar")).toHaveLength(4);
  });

  it("un point renommé suit sur les billets déjà émis", async () => {
    const v = await creer({ direction: "to_campus" });
    const r = await db.reserveOk(v.id, [
      { nom: "Awa Diop", tel: tel(), arret: "Dakar", point: "Sédiment" },
    ]);
    const renomme = {
      ...arret("Dakar"),
      points: [{ name: "Sédiment / Station Shell", was: "Sédiment" }],
    };
    await enregistrer({ stops: [renomme] });
    expect(
      await db.one(`select boarding_point from public.admin_passengers where id = $1`, [r.ids[0]]),
    ).toEqual({ boarding_point: "Sédiment / Station Shell" });
    // « was » ne sert qu'à l'enregistrement.
    expect((await ligne()).stops[0]!.points).toEqual([
      { name: "Sédiment / Station Shell", fare: null },
    ]);
  });

  it("valeurs refusées, et deux admins en même temps", async () => {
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
      await expectRefused(enregistrer({ stops }), "BDT_INVALID_INPUT");
    }
    await expectRefused(enregistrer({ cities: [" "] }), "BDT_INVALID_INPUT");
    await expectRefused(
      db.rpc(owner, "admin_save_route", {
        p_route_id: dakar,
        p_version: (await ligne()).version - 1,
        p_payload: { stops: depart },
      }),
      "BDT_VERSION_CONFLICT",
    );
    expect((await ligne()).stops).toEqual(depart);
  });

  it("ajouter une ligne, puis la supprimer si elle n'a jamais servi", async () => {
    const ajouter = (cities: string[]) =>
      db.rpc<Version>(owner, "admin_save_route", {
        p_route_id: null,
        p_version: null,
        p_payload: { university_id: "kolda", cities, stops: [{ name: "Fatick", fare: 7000 }] },
      });
    const { id } = await ajouter([" Fatick ", ""]);
    expect(await ligne(id)).toMatchObject({
      cities: ["Fatick"],
      position: 6,
      university_id: "kolda",
    });
    await expectRefused(ajouter(["Fatick"]), "BDT_ROUTE_EXISTS");
    const supprimer = (p_route_id: string) => db.rpc(owner, "admin_delete_route", { p_route_id });
    const v = await creer({ route_id: id });
    await expectRefused(supprimer(id), "BDT_ROUTE_IN_USE");
    await db.query(`delete from public.boarding_points where trip_id = $1`, [v.id]);
    await db.query(`delete from public.trips where id = $1`, [v.id]);
    await supprimer(id);
    await expectRefused(supprimer(id), "BDT_NOT_FOUND");
  });
});

describe("universités", () => {
  const modifierUniversite = (p_id: string, p_payload: object) =>
    db.rpc(owner, "admin_save_university", { p_id, p_payload });

  it("les lieux de rendez-vous changent sur les voyages de retour à venir", async () => {
    const [retour, aller] = [await creer(), await creer({ direction: "to_campus" })];
    const r = await db.reserveOk(retour.id, groupe(1, tel()));
    await modifierUniversite("ziguinchor", {
      campus_points: [{ name: "Pavillon ABC", was: "ENTRE-PAVILLON ABC" }, { name: "Portail" }],
    });
    const rdv = async (id: string) =>
      (await fiche(id))!.boarding_points.filter((b) => b.stop_id === null).map((b) => b.name);
    expect(await rdv(retour.id)).toEqual(["Pavillon ABC", "Portail"]);
    expect(await rdv(aller.id)).toEqual([]);
    expect(
      await db.one(`select boarding_point from public.admin_passengers where id = $1`, [r.ids[0]]),
    ).toEqual({ boarding_point: "Pavillon ABC" });
    await modifierUniversite("ziguinchor", { campus_points: [{ name: "ENTRE-PAVILLON ABC" }] });
  });

  it("ouvrir, renommer ; valeurs refusées", async () => {
    await modifierUniversite("bambey", { is_open: true, short_name: " UADB " });
    expect(
      await db.one(`select short_name, is_open, city from public.universities where id = 'bambey'`),
    ).toEqual({ short_name: "UADB", is_open: true, city: "Bambey" });
    await modifierUniversite("bambey", { is_open: false, short_name: "UABD" });
    await expectRefused(modifierUniversite("inconnue", {}), "BDT_NOT_FOUND");
    for (const p of [{ name: " " }, { is_open: null }, { campus_points: [{ name: "" }] }]) {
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
