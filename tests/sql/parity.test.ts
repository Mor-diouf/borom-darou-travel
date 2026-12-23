/**
 * Parité TS / SQL (ARCHITECTURE §14.2) : le même jeu de fiches est évalué par
 * lib/domain/status.ts et par private.passenger_status(). Même résultat exigé.
 * Idem pour la normalisation des codes et des noms.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { normalizeCode } from "@/lib/domain/codes";
import { normalizeName } from "@/lib/domain/identity";
import { passengerStatus, type StatusInput } from "@/lib/domain/status";
import type { PassengerState } from "@/lib/domain/types";

import { TestDb } from "./harness";

let db: TestDb;
beforeAll(async () => {
  db = await TestDb.create();
});
afterAll(() => db.close());

const NOW = new Date("2027-01-10T12:00:00Z");
const PAST = new Date("2027-01-10T11:00:00Z");
const FUTURE = new Date("2027-01-10T13:00:00Z");

function cases(): StatusInput[] {
  const states: PassengerState[] = [
    "awaiting_payment",
    "waitlisted",
    "seated",
    "paid_no_seat",
    "cancelled",
  ];
  const out: StatusInput[] = [];
  for (const state of states)
    for (const paid of [0, 1500, 8000])
      for (const payUntil of [null, PAST, NOW, FUTURE])
        for (const balanceManualHold of [false, true])
          for (const balanceDeadlineOverride of [null, PAST, FUTURE])
            for (const tripBalanceDeadline of [PAST, FUTURE])
              for (const hasRefund of [false, true])
                for (const hasPendingDeclaration of [false, true]) {
                  // Contraintes de la table : assis ⇒ versé > 0.
                  if (state === "seated" && paid === 0) continue;
                  out.push({
                    state,
                    paid,
                    price: 8000,
                    payUntil,
                    balanceManualHold,
                    balanceDeadlineOverride,
                    tripBalanceDeadline,
                    hasRefund,
                    hasPendingDeclaration,
                  });
                }
  return out;
}

describe("statuts dérivés : TS = SQL", () => {
  it("donne le même statut pour toutes les combinaisons", async () => {
    const all = cases();
    expect(all.length).toBeGreaterThan(2000);
    const rows = await db.query<{ i: number; s: string }>(
      `select (x->>'i')::int as i, private.passenger_status(
         (x->>'state')::public.passenger_state, (x->>'paid')::int, (x->>'price')::int,
         (x->>'payUntil')::timestamptz, (x->>'balanceManualHold')::boolean,
         (x->>'balanceDeadlineOverride')::timestamptz, (x->>'tripBalanceDeadline')::timestamptz,
         (x->>'hasRefund')::boolean, (x->>'hasPendingDeclaration')::boolean, $2::timestamptz) as s
       from jsonb_array_elements($1::jsonb) x`,
      [JSON.stringify(all.map((c, i) => ({ ...c, i }))), NOW.toISOString()],
    );
    const diff = rows.filter((r) => r.s !== passengerStatus(all[r.i]!, NOW));
    expect(
      diff.map((d) => ({ input: all[d.i], sql: d.s, ts: passengerStatus(all[d.i]!, NOW) })),
    ).toEqual([]);
  });
});

describe("normalisations : TS = SQL", () => {
  it("codes confidentiels", async () => {
    const samples = [
      "abcd-efgh",
      " o0il-L1 x9 ",
      "ABCD EFGH",
      "ab-cd-ef-gh",
      "3f2504e0-4f89-11d3-9a0c-0305e82c3301",
    ];
    for (const s of samples) {
      const { n } = await db.one<{ n: string }>(`select private.normalize_code($1) as n`, [s]);
      expect(n).toBe(normalizeCode(s));
    }
  });

  it("noms (accents conservés)", async () => {
    const samples = ["  Awa   NDIAYE ", "Élodie\tSÈNE", "Mame  Diarra\n Bousso"];
    for (const s of samples) {
      const { n } = await db.one<{ n: string }>(`select private.normalize_name($1) as n`, [s]);
      expect(n).toBe(normalizeName(s));
    }
  });

  it("code généré au format XXXX-XXXX et vérifiable par son hachage", async () => {
    const { code } = await db.one<{ code: string }>(`select private.generate_code() as code`);
    expect(code).toMatch(/^[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/);
    const { ok, ko, lower } = await db.one<{ ok: boolean; ko: boolean; lower: boolean }>(
      `select private.code_matches($1, h) as ok, private.code_matches('0000-0000', h) as ko,
              private.code_matches(lower(replace($1, '-', ' ')), h) as lower
       from (select private.hash_code($1) as h) x`,
      [code],
    );
    expect([ok, ko, lower]).toEqual([true, false, true]);
  });
});
