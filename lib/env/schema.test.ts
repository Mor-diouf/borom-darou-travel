import { describe, expect, it } from "vitest";

import { publicEnvSchema, serverEnvSchema, validerEnv, whatsappConfigure } from "./schema";

const secret = "x".repeat(43);
const base = {
  NEXT_PUBLIC_SUPABASE_URL: "https://abcdefghijklmnopqrst.supabase.co",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "sb_publishable_abc",
  NEXT_PUBLIC_SITE_URL: "http://localhost:3000/",
  SUPABASE_SERVICE_ROLE_KEY: "sb_secret_abc",
  PASSENGER_SESSION_SECRET: secret,
  RATE_LIMIT_SALT: secret,
  VOTE_SALT: secret,
  CRON_SECRET: secret,
};

describe("variables d'environnement", () => {
  it("accepte une configuration minimale complète", () => {
    const r = validerEnv(serverEnvSchema, base);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.env.NEXT_PUBLIC_SITE_URL).toBe("http://localhost:3000");
      expect(r.env.WAVE_PAYMENT_URL).toBeUndefined();
      expect(whatsappConfigure(r.env)).toBe(false);
    }
  });

  it("traite une valeur vide comme non configurée", () => {
    const r = validerEnv(serverEnvSchema, { ...base, WAVE_PAYMENT_URL: "  ", WA_TOKEN: "" });
    expect(r.ok).toBe(true);
  });

  it("refuse un secret trop court, en français", () => {
    const r = validerEnv(serverEnvSchema, { ...base, CRON_SECRET: "court" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erreurs.join()).toMatch(/CRON_SECRET : trop court/);
  });

  it("refuse une URL Supabase qui n'est pas celle d'un projet", () => {
    const r = validerEnv(publicEnvSchema, {
      ...base,
      NEXT_PUBLIC_SUPABASE_URL: "https://exemple.com",
    });
    expect(r.ok).toBe(false);
  });

  it("signale chaque variable manquante", () => {
    const r = validerEnv(serverEnvSchema, {});
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erreurs.length).toBeGreaterThanOrEqual(8);
  });

  it("refuse un lien Wave non sécurisé", () => {
    const r = validerEnv(serverEnvSchema, { ...base, WAVE_PAYMENT_URL: "http://pay.wave.com/m/x" });
    expect(r.ok).toBe(false);
  });

  it("active WhatsApp seulement si tout est fourni", () => {
    const r = validerEnv(serverEnvSchema, {
      ...base,
      WA_TOKEN: "t",
      WA_PHONE_ID: "123",
      WA_VERSION: "v21.0",
      WA_TEMPLATE: "alerte",
      WA_LANGUAGE: "fr",
    });
    expect(r.ok && whatsappConfigure(r.env)).toBe(true);
  });
});
