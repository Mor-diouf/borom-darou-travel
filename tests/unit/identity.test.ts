import { describe, expect, it } from "vitest";

import { identityKey, isValidPhone, normalizeName, normalizePhone } from "@/lib/domain/identity";
import { DEFAULT_SETTINGS, whatsappPhone } from "@/lib/domain/public-types";

describe("identité", () => {
  it("normalise téléphone et nom (accents conservés)", () => {
    expect(normalizePhone("+221 70 000 00 00")).toBe("700000000");
    expect(isValidPhone("700000000")).toBe(true);
    expect(isValidPhone("70000000")).toBe(false);
    expect(normalizeName("  Awa   NDIAYE ")).toBe("awa ndiaye");
    expect(normalizeName("Aïssatou")).toBe("aïssatou");
  });

  it("même personne = même téléphone et même nom ; un frère sur le même numéro est accepté", () => {
    const awa = identityKey("700000000", "Awa Ndiaye");
    expect(identityKey("+221700000000", " awa  ndiaye")).toBe(awa);
    expect(identityKey("700000000", "Modou Ndiaye")).not.toBe(awa);
  });
});

it("le bouton WhatsApp utilise le numéro dédié, sinon le numéro d'appel", () => {
  const s = { ...DEFAULT_SETTINGS, contact_phone: "771111111" };
  expect(whatsappPhone(s)).toBe("771111111");
  expect(whatsappPhone({ ...s, whatsapp_phone: "772222222" })).toBe("772222222");
  expect(whatsappPhone(DEFAULT_SETTINGS)).toBeNull();
});
