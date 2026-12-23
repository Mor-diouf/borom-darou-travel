/**
 * Droits et sécurité (ARCHITECTURE §7) : qui peut appeler quoi, lecture
 * publique sans donnée personnelle, matrice des rôles, notes, limitation de
 * débit, équipe. Cas 10, 16, 36 de §14.3.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { ANON, expectBdt, expectDenied, SERVICE, TestDb, type Actor, type Trip } from "./harness";

let db: TestDb;
let owner: Actor;
let agent: Actor;
let stranger: Actor;
let trip: Trip;
let booking: string;
let pid: string;

beforeAll(async () => {
  db = await TestDb.create();
  owner = await db.admin("owner");
  agent = await db.admin("agent");
  stranger = await db.stranger();
  trip = await db.trip(owner, { capacity: 4 });
  const r = await db.reserve(trip, [db.row(trip, "Aminata Sow", "771234567", { seat: 2 })]);
  booking = r.booking_id;
  pid = r.passengers[0]!.id;
  await db.pay(agent, booking, [{ passenger_id: pid, amount: 1500 }]);
});
afterAll(() => db.close());

describe("droits d'exécution", () => {
  it("anon : lecture publique seulement", async () => {
    await db.rpc(ANON, "get_public_settings");
    await db.rpc(ANON, "get_public_trips");
    await db.rpc(ANON, "get_public_rating_stats");
    await expectDenied(db.rpc(ANON, "passenger_login", { p_phone: "771234567", p_code: "X" }));
    await expectDenied(db.rpc(ANON, "passenger_rotate_codes", { p_phone: "771234567" }));
    await expectDenied(db.rpc(ANON, "submit_rating", { p_voter_hash: "x".repeat(32), p_score: 5 }));
    await expectDenied(
      db.rpc(ANON, "rate_limit_hit", { p_bucket: "x", p_max: 1, p_window_seconds: 60 }),
    );
    await expectDenied(db.rpc(ANON, "admin_trip_summary", { p_trip_id: trip.id }));
    await expectDenied(db.rpc(ANON, "system_purge"));
    await expectDenied(db.as(ANON, `select private.generate_code()`));
  });

  it("utilisateur connecté non admin : fonctions passager et système refusées, admin → BDT_FORBIDDEN", async () => {
    await expectDenied(db.rpc(stranger, "passenger_get_bookings", { p_booking_ids: [booking] }));
    await expectDenied(db.rpc(stranger, "system_collect_due_notifications"));
    await expectDenied(
      db.as(
        stranger,
        `select private.record_payment('admin', null, 'wave', 'x', now(), '[]', null)`,
      ),
    );
    await expectBdt(
      db.rpc(stranger, "admin_trip_summary", { p_trip_id: trip.id }),
      "BDT_FORBIDDEN",
    );
    await expectBdt(
      db.pay(stranger, booking, [{ passenger_id: pid, amount: 6500 }]),
      "BDT_FORBIDDEN",
    );
  });

  it("aucune écriture directe dans les tables, même pour un owner", async () => {
    await expectDenied(
      db.as(owner, `update public.passengers set paid_amount = 8000 where id = $1`, [pid]),
    );
    await expectDenied(
      db.as(owner, `insert into public.ratings (voter_hash, score) values ('x', 5)`),
    );
    await expectDenied(db.as(ANON, `select * from public.trips`));
  });

  it("lecture des tables : admins seulement (RLS), journal réservé à l'owner", async () => {
    expect(await db.as(stranger, `select id from public.passengers`)).toEqual([]);
    expect(
      (await db.as(agent, `select id from public.passengers where id = $1`, [pid])).length,
    ).toBe(1);
    expect(await db.as(agent, `select id from audit.log limit 1`)).toEqual([]);
    expect((await db.as(owner, `select id from audit.log limit 1`)).length).toBe(1);
    const inactive = await db.admin("agent", "inactif");
    await db.query(`update public.admins set is_active = false where user_id = $1`, [inactive.uid]);
    expect(await db.as(inactive, `select id from public.passengers`)).toEqual([]);
    await expectBdt(
      db.rpc(inactive, "admin_trip_summary", { p_trip_id: trip.id }),
      "BDT_FORBIDDEN",
    );
  });
});

describe("matrice des rôles (cas 10)", () => {
  const ownerOnly: [string, () => Record<string, unknown>][] = [
    ["admin_create_trip", () => ({ p_payload: {} })],
    ["admin_update_trip", () => ({ p_trip_id: trip.id, p_version: 0, p_payload: {} })],
    ["admin_save_stops", () => ({ p_trip_id: trip.id, p_version: 0, p_stops: [] })],
    ["admin_save_boarding_points", () => ({ p_trip_id: trip.id, p_version: 0, p_points: [] })],
    ["admin_restore_trip", () => ({ p_trip_id: trip.id })],
    ["admin_cancel_passenger", () => ({ p_passenger_id: pid, p_reason: "x" })],
    ["admin_update_public_settings", () => ({ p_payload: {} })],
    ["admin_update_private_settings", () => ({ p_payload: {} })],
    [
      "admin_save_team_member",
      () => ({ p_user_id: agent.uid, p_display_name: "x", p_role: "owner", p_active: true }),
    ],
  ];
  for (const [fn, args] of ownerOnly) {
    it(`${fn} : refusé à l'agent`, async () => {
      await expectBdt(db.rpc(agent, fn, args()), "BDT_OWNER_ONLY");
    });
  }

  it("l'agent enregistre un versement, attribue un siège, consulte les indicateurs", async () => {
    await db.rpc(agent, "admin_assign_seat", { p_passenger_id: pid, p_seat_no: 3 });
    expect((await db.passenger(pid)).seat_no).toBe(3);
    const s = await db.rpc<{ deposit: number }>(agent, "admin_trip_summary", {
      p_trip_id: trip.id,
    });
    expect(s.deposit).toBe(1);
  });
});

describe("lecture publique sans donnée personnelle (cas 16)", () => {
  it("aucun nom, téléphone ni identifiant de passager", async () => {
    await db.rpc(owner, "admin_update_public_settings", {
      p_payload: { contact_phone: "779998877" },
    });
    const payloads = [
      await db.rpc(ANON, "get_public_trips"),
      await db.rpc(ANON, "get_public_trip", { p_trip_ref: trip.id }),
      await db.rpc(ANON, "get_public_settings"),
    ].map((x) => JSON.stringify(x));
    for (const json of payloads) {
      expect(json).not.toContain("Aminata");
      expect(json).not.toContain("771234567");
      expect(json).not.toContain(pid);
      expect(json).not.toContain(booking);
      expect(json).not.toMatch(/admin_whatsapp_phone|code_hash/);
    }
    const pub = await db.rpc<{ seats: { seat_no: number; state: string }[] }>(
      ANON,
      "get_public_trip",
      { p_trip_ref: trip.id },
    );
    expect(pub.seats.map((s) => s.state)).toEqual(["free", "free", "deposit", "free"]);
    expect(Object.keys(pub.seats[0]!).sort()).toEqual(["seat_no", "state"]);
  });

  it("siège demandé affiché en violet (requested), sans bloquer", async () => {
    const r = await db.reserve(trip, [db.row(trip, "Demande", "772223344", { seat: 4 })]);
    const pub = await db.rpc<{ free_seats: number; seats: { seat_no: number; state: string }[] }>(
      ANON,
      "get_public_trip",
      {
        p_trip_ref: trip.id,
      },
    );
    expect(pub.seats[3]!.state).toBe("requested");
    expect(pub.free_seats).toBe(3);
    await db.query(
      `update public.passengers set pay_until = now() - interval '1 second' where id = $1`,
      [r.passengers[0]!.id],
    );
    const after = await db.rpc<{ seats: { state: string }[] }>(ANON, "get_public_trip", {
      p_trip_ref: trip.id,
    });
    expect(after.seats[3]!.state).toBe("free");
  });

  it("ancien lien « ?v=<legacy_id> » et réglages sans secret", async () => {
    await db.query(`update public.trips set legacy_id = 'ancien-42' where id = $1`, [trip.id]);
    expect(await db.rpc(ANON, "get_public_trip", { p_trip_ref: "ancien-42" })).toMatchObject({
      id: trip.id,
      is_open: true,
    });
    expect(await db.rpc(ANON, "get_public_trip", { p_trip_ref: "inconnu" })).toBeNull();
    const s = await db.rpc<Record<string, unknown>>(ANON, "get_public_settings");
    expect(s).toMatchObject({
      brand_name: "BOROM DAROU TRAVEL",
      deposit_amount: 1500,
      code_delivery_enabled: false,
    });
  });
});

describe("notes (cas 36)", () => {
  it("un vote par jeton, score 1 à 5, statistiques", async () => {
    await expectBdt(
      db.rpc(SERVICE, "submit_rating", { p_voter_hash: "", p_score: 4 }),
      "BDT_INVALID_INPUT",
    );
    await expectBdt(
      db.rpc(SERVICE, "submit_rating", { p_voter_hash: "a".repeat(32), p_score: 0 }),
      "BDT_INVALID_INPUT",
    );
    await expectBdt(
      db.rpc(SERVICE, "submit_rating", { p_voter_hash: "a".repeat(32), p_score: 6 }),
      "BDT_INVALID_INPUT",
    );
    expect(
      await db.rpc(SERVICE, "submit_rating", { p_voter_hash: "a".repeat(32), p_score: 5 }),
    ).toBe("ok");
    expect(
      await db.rpc(SERVICE, "submit_rating", { p_voter_hash: "a".repeat(32), p_score: 1 }),
    ).toBe("duplicate");
    expect(
      await db.rpc(SERVICE, "submit_rating", { p_voter_hash: "b".repeat(32), p_score: 3 }),
    ).toBe("ok");
    expect(await db.rpc(ANON, "get_public_rating_stats")).toEqual({ count: 2, average: 4 });
  });
});

describe("limitation de débit et purge", () => {
  it("compteur par fenêtre fixe", async () => {
    const hit = () =>
      db.rpc<boolean>(SERVICE, "rate_limit_hit", {
        p_bucket: "login:ip:abc",
        p_max: 2,
        p_window_seconds: 600,
      });
    expect([await hit(), await hit(), await hit()]).toEqual([true, true, false]);
    await db.query(`update private.rate_limits set window_start = now() - interval '2 days'`);
    const purged = await db.rpc<{ rate_limits: number }>(SERVICE, "system_purge");
    expect(purged.rate_limits).toBeGreaterThan(0);
    expect(await hit()).toBe(true);
  });
});

describe("équipe", () => {
  it("il reste toujours au moins un owner actif", async () => {
    await expectBdt(
      db.rpc(owner, "admin_save_team_member", {
        p_user_id: owner.uid,
        p_display_name: "Moi",
        p_role: "agent",
        p_active: true,
      }),
      "BDT_LAST_OWNER",
    );
    await db.rpc(owner, "admin_save_team_member", {
      p_user_id: agent.uid,
      p_display_name: "Second",
      p_role: "owner",
      p_active: true,
    });
    await db.rpc(owner, "admin_save_team_member", {
      p_user_id: owner.uid,
      p_display_name: "Moi",
      p_role: "agent",
      p_active: true,
    });
    await expectBdt(db.rpc(owner, "admin_restore_trip", { p_trip_id: trip.id }), "BDT_OWNER_ONLY");
  });
});
