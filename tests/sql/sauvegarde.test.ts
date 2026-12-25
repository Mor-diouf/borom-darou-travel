/** Sauvegarde du responsable, puis remise des données perdues. */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { afterAll, beforeAll, expect, it } from "vitest";

import { groupe } from "../payload";
import { TestDb, type Actor } from "./harness";

interface Sauvegarde {
  site: string;
  at: string;
  tables: Record<string, Record<string, unknown>[]>;
}

let db: TestDb;
let owner: Actor;
let trip: string;
let booking: string;

beforeAll(async () => {
  db = await TestDb.create();
  owner = await db.account("owner");
  trip = await db.trip({ bus: "Bus 7" });
  booking = (await db.reserveOk(trip, groupe(2, "771234567"))).booking_id;
  await db.rpc(owner, "admin_validate", { p_booking_id: booking });
});
afterAll(() => db.close());

const compter = async (table: string) =>
  (await db.one<{ n: number }>(`select count(*)::int as n from public.${table}`)).n;

/** Efface pour de bon le voyage et ses réservations. */
async function perdre() {
  for (const sql of [
    `delete from public.passengers`,
    `delete from public.bookings`,
    `delete from public.trips`,
  ]) {
    await db.query(sql);
  }
}

it("toutes les tables du site sont sauvegardées, sauf les comptes et les messages", async () => {
  const tables = await db.query<{ t: string }>(
    `select table_name as t from information_schema.tables
     where table_schema = 'public' and table_type = 'BASE TABLE' order by 1`,
  );
  const { liste } = await db.one<{ liste: string[] }>(`select private.backup_tables() as liste`);
  // Une nouvelle table doit être ajoutée à private.backup_tables(), ou ici.
  expect([...liste, "admins", "outbound_messages"].sort()).toEqual(tables.map((x) => x.t));
});

it("un agent ne peut pas prendre les données", async () => {
  const agent = await db.account("agent");
  await expect(db.rpc(agent, "admin_backup")).rejects.toThrow("BDT_OWNER_ONLY");
});

it("ce qui a été perdu revient à l'identique, par le texte à coller", async () => {
  const s = await db.rpc<Sauvegarde>(owner, "admin_backup");
  expect(s.tables.passengers).toHaveLength(2);
  const { n } = await db.one<{ n: number }>(
    `select count(*)::int as n from public.admin_journal where action = 'Sauvegarde téléchargée'`,
  );
  expect(n).toBe(1);

  await perdre();
  // Entre-temps, un réglage a changé : il doit rester comme il est.
  await db.query(`update public.public_settings set deposit_amount = 2000`);

  const dossier = mkdtempSync(join(tmpdir(), "bdt-"));
  writeFileSync(join(dossier, "s.json"), JSON.stringify(s));
  execFileSync(process.execPath, [resolve("scripts/a-coller.mjs"), "s.json"], { cwd: dossier });
  const r = await db.one<{ lignes_remises: Record<string, number> }>(
    readFileSync(join(dossier, "a-coller", "restauration.sql"), "utf8"),
  );
  expect(r.lignes_remises).toMatchObject({
    trips: 1,
    bookings: 1,
    passengers: 2,
    universities: 0,
    public_settings: 0,
  });

  const apres = await db.rpc<Sauvegarde>(owner, "admin_backup");
  for (const table of Object.keys(s.tables).filter((t) => t !== "public_settings")) {
    expect(apres.tables[table], table).toEqual(expect.arrayContaining(s.tables[table]!));
    expect(apres.tables[table]).toHaveLength(s.tables[table]!.length);
  }
  expect(apres.tables.public_settings![0]!.deposit_amount).toBe(2000);
  expect(await db.statuses(booking)).toEqual(["confirmed", "confirmed"]);
});

it("un voyage encore présent garde ses arrêts actuels", async () => {
  const s = await db.rpc<Sauvegarde>(owner, "admin_backup");
  const { id, position } = await db.one<{ id: string; position: number }>(
    `select id, position from public.trip_stops where trip_id = $1 and name = 'Fatick'`,
    [trip],
  );
  await db.query(`delete from public.boarding_points where stop_id = $1`, [id]);
  await db.query(`delete from public.trip_stops where id = $1`, [id]);
  await db.query(
    `insert into public.trip_stops (trip_id, position, name, fare) values ($1, $2, 'Foundiougne', 8000)`,
    [trip, position],
  );
  const n = await compter("trip_stops");
  await db.query(`select private.restore_backup($1)`, [JSON.stringify(s)]);
  expect(await compter("trip_stops")).toBe(n);
});

it("restaurer deux fois ne double rien ; un autre fichier est refusé", async () => {
  const s = await db.rpc<Sauvegarde>(owner, "admin_backup");
  await db.query(`select private.restore_backup($1)`, [JSON.stringify(s)]);
  expect(await compter("passengers")).toBe(2);
  await expect(db.query(`select private.restore_backup('{"a":1}')`)).rejects.toThrow(
    "n'est pas une sauvegarde",
  );
});

it("tout revient aussi dans une base neuve", async () => {
  const s = await db.rpc<Sauvegarde>(owner, "admin_backup");
  const neuve = await TestDb.create();
  try {
    // Comme dans docs/SAUVEGARDES.md : les lignes d'une base neuve ont d'autres identifiants.
    await neuve.query(`delete from public.routes`);
    await neuve.query(`delete from public.universities`);
    await neuve.query(`delete from public.public_settings`);
    await neuve.query(`select private.restore_backup($1)`, [JSON.stringify(s)]);
    const apres = await neuve.rpc<Sauvegarde>(await neuve.account("owner"), "admin_backup");
    for (const [table, lignes] of Object.entries(s.tables)) {
      expect(apres.tables[table], table).toHaveLength(lignes.length);
      expect(apres.tables[table], table).toEqual(expect.arrayContaining(lignes));
    }
  } finally {
    await neuve.close();
  }
});
