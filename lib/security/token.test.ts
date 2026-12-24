import { describe, expect, it } from "vitest";

import { saltedHash } from "./hash";
import { MAX_SESSION_BOOKINGS, SESSION_TTL_SECONDS, signSession, verifySession } from "./token";

const SECRET = "s".repeat(40);
const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const NOW = Date.UTC(2027, 0, 10, 12);

describe("jeton de session « Mes billets »", () => {
  it("restitue les réservations d'un jeton valide", () => {
    const t = signSession([A, B], SECRET, NOW);
    expect(verifySession(t, SECRET, NOW + 1000)).toEqual([A, B]);
  });

  it("refuse un jeton expiré (12 h)", () => {
    const t = signSession([A], SECRET, NOW);
    expect(verifySession(t, SECRET, NOW + SESSION_TTL_SECONDS * 1000 - 1000)).toEqual([A]);
    expect(verifySession(t, SECRET, NOW + SESSION_TTL_SECONDS * 1000)).toBeNull();
  });

  it("refuse un autre secret ou une charge utile modifiée", () => {
    const t = signSession([A], SECRET, NOW);
    expect(verifySession(t, "x".repeat(40), NOW)).toBeNull();
    const [v, , sig] = t.split(".");
    const forge = Buffer.from(JSON.stringify({ b: [A, B], exp: 9_999_999_999 })).toString(
      "base64url",
    );
    expect(verifySession(`${v}.${forge}.${sig}`, SECRET, NOW)).toBeNull();
  });

  it("ignore les identifiants invalides et les doublons", () => {
    const t = signSession([A, "pas-un-uuid", A], SECRET, NOW);
    expect(verifySession(t, SECRET, NOW)).toEqual([A]);
  });

  it("garde au plus les dernières réservations", () => {
    const ids = Array.from(
      { length: MAX_SESSION_BOOKINGS + 3 },
      (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
    );
    const r = verifySession(signSession(ids, SECRET, NOW), SECRET, NOW);
    expect(r).toHaveLength(MAX_SESSION_BOOKINGS);
    expect(r?.at(-1)).toBe(ids.at(-1));
  });

  it("refuse les jetons mal formés", () => {
    for (const t of [undefined, "", "v1.abc", "v2.a.b", "v1..", "x".repeat(5000)]) {
      expect(verifySession(t, SECRET, NOW)).toBeNull();
    }
  });
});

describe("empreinte salée", () => {
  it("est stable, dépend du sel et ne contient pas la valeur", () => {
    const h = saltedHash("771234567", "sel-1");
    expect(h).toBe(saltedHash("771234567", "sel-1"));
    expect(h).not.toBe(saltedHash("771234567", "sel-2"));
    expect(h).not.toContain("771234567");
    expect(h).toHaveLength(32);
  });
});
