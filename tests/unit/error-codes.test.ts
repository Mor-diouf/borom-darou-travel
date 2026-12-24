/**
 * Chaque code d'erreur « BDT_… » levé par une fonction SQL doit avoir un
 * message français dans src/lib/domain/errors.ts (sinon l'utilisateur verrait un
 * message générique).
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { ERROR_MESSAGES } from "@/lib/domain/errors";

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
});
