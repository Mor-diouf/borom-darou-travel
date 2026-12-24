import { describe, expect, it } from "vitest";

import {
  acceptLabel,
  conditionGroups,
  essentials,
  POLICY_VERSION,
  termsText,
} from "@/content/conditions";

const regles = {
  deposit_amount: 1500,
  booking_expiry_hours: 4,
  gathering_hours: 2,
  notice_hours: 48,
};

describe("conditions de voyage", () => {
  it("compte exactement 13 conditions, comme l'annonce la case d'acceptation", () => {
    const n = conditionGroups(regles).reduce((t, g) => t + g.items.length, 0);
    expect(n).toBe(13);
    expect(acceptLabel("BOROM DAROU TRAVEL")).toContain("13 conditions");
  });

  it("les montants et délais viennent des paramètres", () => {
    const texte = termsText({ ...regles, deposit_amount: 2500 }, "BDT");
    expect(texte).toMatch(/2[\s\u202f]?500/);
    expect(termsText({ ...regles, booking_expiry_hours: 6 }, "BDT")).toContain("6 heures");
    expect(essentials(regles).map((e) => e.value)).toContain("Au moins 48 h avant");
  });

  it("texte enregistré : version, numérotation, sans balise de mise en forme", () => {
    const lignes = termsText(regles, "BOROM DAROU TRAVEL").split("\n");
    expect(lignes[0]).toBe(`Conditions de voyage BOROM DAROU TRAVEL (${POLICY_VERSION})`);
    expect(lignes).toHaveLength(14);
    expect(lignes[1]).toMatch(/^01\. /);
    expect(lignes[13]).toMatch(/^13\. /);
    expect(lignes.join("\n")).not.toContain("**");
  });
});
