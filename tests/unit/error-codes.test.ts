/**
 * Chaque code d'erreur « BDT_… » d'une fonction SQL ou en ligne doit avoir un
 * message français dans src/lib/domain/errors.ts (sinon l'utilisateur verrait un
 * message générique).
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { ERROR_MESSAGES } from "@/lib/domain/errors";

const dossier = (nom: string) => fileURLToPath(new URL(`../../supabase/${nom}/`, import.meta.url));

function codesDe(dir: string, fin: string): string[] {
  return readdirSync(dir)
    .filter((x) => x.endsWith(fin))
    .flatMap((f) => [...readFileSync(join(dir, f), "utf8").matchAll(/['"](BDT_[A-Z_]+)['"]/g)])
    .map((m) => m[1]!);
}

function tousLesCodes(): Set<string> {
  const codes = new Set([
    ...codesDe(dossier("migrations"), ".sql"),
    ...codesDe(dossier("functions/_shared"), ".ts"),
  ]);
  // Code interne de begin_action (erreur de programmation, jamais montrée).
  codes.delete("BDT_INVALID_ACTOR");
  return codes;
}

describe("codes d'erreur de la base et des fonctions en ligne", () => {
  it("ont tous un message français", () => {
    const missing = [...tousLesCodes()].filter((c) => !Object.hasOwn(ERROR_MESSAGES, c));
    expect(missing).toEqual([]);
  });
});
