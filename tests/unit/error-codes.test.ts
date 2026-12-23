/**
 * Chaque code d'erreur « BDT_… » levé par une fonction SQL doit avoir un
 * message français dans lib/domain/errors.ts (sinon l'utilisateur verrait un
 * message générique).
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { ERROR_MESSAGES, errorMessage, parseDbError } from "@/lib/domain/errors";

const dir = fileURLToPath(new URL("../../supabase/migrations/", import.meta.url));

function sqlCodes(): Set<string> {
  const codes = new Set<string>();
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".sql"))) {
    const sql = readFileSync(join(dir, f), "utf8");
    for (const m of sql.matchAll(/'(BDT_[A-Z_]+)'/g)) codes.add(m[1]!);
  }
  // Code interne de begin_action (erreur de programmation, jamais montrée).
  codes.delete("BDT_INVALID_ACTOR");
  return codes;
}

describe("codes d'erreur SQL", () => {
  it("ont tous un message français", () => {
    const missing = [...sqlCodes()].filter((c) => !Object.hasOwn(ERROR_MESSAGES, c));
    expect(missing).toEqual([]);
  });

  it("lit le code et les détails renvoyés par PostgREST", () => {
    const e = parseDbError({
      message: "BDT_INVALID_AMOUNT",
      details: '{"expected":[1500,8000],"passenger_id":"x"}',
    });
    expect(e.code).toBe("BDT_INVALID_AMOUNT");
    // formatMoney utilise des espaces insécables : on les remplace pour comparer.
    expect(errorMessage(e.code, e.details).replace(/[\u00a0\u202f]/g, " ")).toBe(
      "Montant refusé. Montants acceptés : 1 500 F CFA ou 8 000 F CFA.",
    );
  });
});
