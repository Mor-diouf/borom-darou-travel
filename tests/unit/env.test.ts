import { describe, expect, it } from "vitest";

import { publicEnvSchema, testEnvSchema, validerEnv, VRAIE_BASE } from "@/lib/env-schema";

/** Ancienne clé Supabase (JWT) fictive avec le rôle donné. */
const jwt = (role: string) => `e30.${btoa(JSON.stringify({ role })).replace(/=+$/, "")}.x`;

const base = {
  VITE_SUPABASE_URL: "https://abcdefghijklmnopqrst.supabase.co",
  VITE_SUPABASE_ANON_KEY: "sb_publishable_abc",
  VITE_SITE_URL: "http://localhost:3000/",
};

describe("variables d'environnement", () => {
  it("accepte une configuration minimale et retire la barre finale", () => {
    const r = validerEnv(publicEnvSchema, base);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.env.VITE_SITE_URL).toBe("http://localhost:3000");
  });

  it("refuse la clé secrète à la place de la clé publique", () => {
    for (const cle of ["sb_secret_abc", jwt("service_role"), "a.b.c"]) {
      expect(validerEnv(publicEnvSchema, { ...base, VITE_SUPABASE_ANON_KEY: cle }).ok).toBe(false);
    }
    expect(validerEnv(publicEnvSchema, { ...base, VITE_SUPABASE_ANON_KEY: jwt("anon") }).ok).toBe(
      true,
    );
  });

  it("refuse une adresse qui n'est pas celle d'un projet Supabase", () => {
    const r = validerEnv(publicEnvSchema, { ...base, VITE_SUPABASE_URL: "https://exemple.com" });
    expect(r.ok).toBe(false);
  });

  it("les tests refusent la vraie base", () => {
    const essai = (ref: string) =>
      validerEnv(testEnvSchema, {
        ...base,
        VITE_SUPABASE_URL: `https://${ref}.supabase.co`,
        SUPABASE_SERVICE_ROLE_KEY: "sb_secret_abc",
        SUPABASE_TEST_PROJECT_REF: ref,
      });
    expect(essai("abcdefghijklmnopqrst").ok).toBe(true);
    const r = essai(VRAIE_BASE);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erreurs.join()).toContain("vraie base");
  });

  it("signale chaque variable manquante, en français", () => {
    const r = validerEnv(testEnvSchema, {});
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.erreurs).toHaveLength(5);
      expect(r.erreurs.join()).toContain("VITE_SUPABASE_URL : obligatoire");
    }
  });
});
