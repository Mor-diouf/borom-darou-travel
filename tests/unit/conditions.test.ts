import { describe, expect, it } from "vitest";

import {
  acceptLabel,
  conditionGroups,
  essentials,
  POLICY_VERSION,
  termsText,
} from "@/content/conditions";

const regles = {
  wave_auto: false,
  deposit_amount: 1500,
  booking_expiry_hours: 4,
  gathering_hours: 2,
  notice_hours: 48,
};

describe("conditions de voyage", () => {
  it("compte exactement 13 conditions, comme l'annonce la case d'acceptation", () => {
    const n = conditionGroups(regles).reduce((t, g) => t + g.items.length, 0);
    expect(n).toBe(13);
    expect(acceptLabel("BROM DAROU TRAVEL")).toContain("13 conditions");
  });

  it("les délais viennent des paramètres", () => {
    expect(termsText({ ...regles, booking_expiry_hours: 6 }, "BDT")).toContain("6 heures");
    expect(termsText({ ...regles, wave_auto: true }, "BDT")).toContain("30 minutes");
    expect(essentials(regles).map((e) => e.value)).toContain("Au moins 48 h avant");
  });

  it("tarif complet ou acompte, et le reste le jour du départ", () => {
    const texte = termsText({ ...regles, deposit_amount: 2000 }, "BDT").replace(/\s/g, " ");
    expect(texte).toContain("le tarif complet de votre arrêt ou un acompte de 2 000 F CFA");
    expect(texte).toContain("le reste se paie à l'organisateur le jour du départ");
  });

  it("un acompte plus petit que la retenue n'est pas remboursé, et c'est dit", () => {
    const phrase = "Un acompte n'est donc pas remboursé";
    expect(termsText(regles, "BDT")).toContain(phrase);
    expect(termsText({ ...regles, deposit_amount: 2000 }, "BDT")).not.toContain(phrase);
    const exemples = conditionGroups(regles).flatMap((g) =>
      g.items.flatMap((i) => i.example ?? []),
    );
    expect(exemples[0]!.rows).toEqual([
      [8000, 1500, 6500],
      [1500, 1500, 0],
    ]);
  });

  it("texte enregistré : version, numérotation, sans balise de mise en forme", () => {
    const lignes = termsText(regles, "BROM DAROU TRAVEL").split("\n");
    expect(lignes[0]).toBe(`Conditions de voyage BROM DAROU TRAVEL (${POLICY_VERSION})`);
    expect(lignes).toHaveLength(14);
    expect(lignes[1]).toMatch(/^01\. /);
    expect(lignes[13]).toMatch(/^13\. /);
    expect(lignes.join("\n")).not.toContain("**");
  });
});
