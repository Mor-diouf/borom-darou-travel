/**
 * Les règles écrites deux fois — en SQL (la base décide) et en TypeScript
 * (l'écran s'affiche sans attendre) — doivent donner le même résultat.
 */
import { afterAll, beforeAll, expect, it } from "vitest";

import { generateCode, looksLikeCode, normalizeCode } from "@/lib/domain/codes";
import { remainingToPay } from "@/lib/domain/amounts";
import { normalizeName } from "@/lib/domain/identity";
import { isActive, passengerStatus } from "@/lib/domain/status";
import type { PassengerState } from "@/lib/domain/types";

import { TestDb } from "./harness";

let db: TestDb;
beforeAll(async () => {
  db = await TestDb.create();
});
afterAll(() => db.close());

it("statut affiché et place occupée", async () => {
  const now = new Date("2027-01-02T12:00:00Z");
  const states: PassengerState[] = ["pending", "confirmed", "refused", "cancelled"];
  const limites = [-1000, 0, 1000].map((ms) => new Date(now.getTime() + ms));
  for (const state of states) {
    for (const expiresAt of limites) {
      for (const boardedAt of [null, now]) {
        const { status } = await db.one<{ status: string }>(
          `select private.passenger_status($1, $2, $3, $4) as status`,
          [state, expiresAt.toISOString(), boardedAt?.toISOString() ?? null, now.toISOString()],
        );
        const p = { state, expiresAt, boardedAt };
        expect(status, JSON.stringify(p)).toBe(passengerStatus(p, now));
        const { actif } = await db.one<{ actif: boolean }>(
          `select private.is_active(jsonb_populate_record(null::public.passengers, $1), $2) as actif`,
          [{ state, expires_at: expiresAt, boarded_at: boardedAt }, now.toISOString()],
        );
        expect(actif, JSON.stringify(p)).toBe(isActive(p, now));
      }
    }
  }
});

it("montant à payer pour réserver", async () => {
  for (const [price, deposit, choix, attendu] of [
    [8000, 1500, false, 8000],
    [8000, 1500, true, 1500],
    [1000, 1500, true, 1000],
  ] as const) {
    const { r } = await db.one<{ r: number }>(`select private.amount_due($1, $2, $3) as r`, [
      price,
      deposit,
      choix,
    ]);
    expect(r).toBe(attendu);
  }
});

it("reste à payer", async () => {
  for (const [price, paid] of [
    [8000, 0],
    [8000, 8000],
    [8500, 8000],
    [8000, 1500],
    [8000, 9000],
  ] as const) {
    const { r } = await db.one<{ r: number }>(`select private.remaining_to_pay($1, $2) as r`, [
      price,
      paid,
    ]);
    expect(r).toBe(remainingToPay({ price, paid }));
  }
});

it("noms et codes saisis", async () => {
  for (const nom of ["  Awa   DIOP ", "Élimane Sèye", "N'Diaye\tFatou", "ÉRIC"]) {
    const { r } = await db.one<{ r: string }>(`select private.normalize_name($1) as r`, [nom]);
    expect(r).toBe(normalizeName(nom));
  }
  for (const code of [" ab12-cd34 ", "oil0-1OIL", "3f2504e0-4f89-41d3-9a0c-0305e82c3301"]) {
    const { r } = await db.one<{ r: string }>(`select private.normalize_code($1) as r`, [code]);
    expect(r).toBe(normalizeCode(code));
  }
});

it("les codes créés par la base ont le format attendu par le site, et ne se répètent pas", async () => {
  const codes = await db.query<{ code: string }>(
    `select private.generate_code() as code from generate_series(1, 500)`,
  );
  expect(new Set(codes.map((c) => c.code)).size).toBe(500);
  expect(codes.filter((c) => !/^.{4}-.{4}$/.test(c.code) || !looksLikeCode(c.code))).toEqual([]);
  // Les 32 caractères servent tous.
  expect(new Set(codes.flatMap((c) => [...c.code.replace("-", "")])).size).toBe(32);
  expect(looksLikeCode(generateCode())).toBe(true);
});
