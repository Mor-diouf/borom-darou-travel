/** Aucun débordement, du petit téléphone (320 px) au grand écran. */
import { expect, test } from "@playwright/test";

import { debordements, LARGEURS } from "./debordements";
import { ALLER, connecte, fauxSupabase, fiche, PLEIN, RESERVATION, RETOUR } from "./faux-supabase";

const NOMS = ["Awa Diop", "Mouhamadou Moustapha Ndiaye-Sarr", "Ndeye"];

const PAGES: [string, string][] = [
  ["accueil", "/"],
  ["université", "/universites/ziguinchor"],
  ["université, retour", "/universites/ziguinchor?sens=retour"],
  ["fiche de l'aller", `/voyages/${ALLER.id}`],
  ["fiche du retour", `/voyages/${RETOUR.id}`],
  ["fiche d'un bus complet, noms longs", `/voyages/${PLEIN.id}`],
  ["réserver un bus complet", `/reserver/${PLEIN.id}`],
  ["réserver", `/reserver/${RETOUR.id}`],
  ["paiement", `/paiement/${RESERVATION}`],
  ["merci", "/paiement/merci?retour=ok"],
  ["mes billets", "/mes-billets"],
  ["responsable", "/informations"],
  ["engagements", "/informations/engagements"],
  ["avantages", "/informations/avantages"],
  ["conditions", "/informations/conditions"],
  ["guide", "/guide"],
];

for (const [nom, adresse] of PAGES) {
  test(`${nom} : rien ne dépasse`, async ({ page }, info) => {
    const faux = await fauxSupabase(page);
    await connecte(page, faux, [
      fiche("pending", NOMS),
      fiche("confirmed", NOMS, { id: "b" }),
      fiche("expired", NOMS, { id: "c" }),
    ]);
    await page.goto(adresse);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.waitForLoadState("networkidle");
    // Tout est déplié : le texte caché est contrôlé aussi.
    await page.evaluate(() => document.querySelectorAll("details").forEach((d) => (d.open = true)));
    for (const width of LARGEURS[info.project.name as keyof typeof LARGEURS]) {
      await page.setViewportSize({ width, height: 800 });
      expect(await debordements(page), `à ${width} px`).toEqual([]);
    }
  });
}

test("fenêtres et étapes de la réservation : rien ne dépasse", async ({ page }, info) => {
  await fauxSupabase(page);
  const largeurs = LARGEURS[info.project.name as keyof typeof LARGEURS];
  const controler = async (etape: string) => {
    for (const width of largeurs) {
      await page.setViewportSize({ width, height: 700 });
      expect(await debordements(page), `${etape} à ${width} px`).toEqual([]);
    }
  };
  const continuer = page.getByRole("button", { name: /^Continuer/ }).filter({ visible: true });
  await page.goto(`/reserver/${RETOUR.id}`);
  await continuer.click();
  await controler("erreurs de saisie");
  await page.getByLabel("Prénom et nom").fill(NOMS[1]!);
  await page.getByLabel("Téléphone").fill("77 123 45 67");
  await page.getByLabel("Ma destination").selectOption({ label: "Dakar · dès 8 500 F" });
  await page.getByLabel("Point de descente à Dakar").selectOption({ index: 1 });
  await controler("fiche remplie");
  await continuer.click();
  await expect(page.getByRole("heading", { name: "Vérifiez votre réservation" })).toBeVisible();
  await controler("résumé");
  await page.getByRole("button", { name: "Lire les conditions" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await controler("conditions");
});
