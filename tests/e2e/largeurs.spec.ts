/** Aucun débordement, du petit téléphone (320 px) au grand écran. */
import { expect, test, type Page } from "@playwright/test";

import { ALLER, connecte, fauxSupabase, fiche, RESERVATION, RETOUR } from "./faux-supabase";

const LARGEURS = { mobile: [320, 360, 390, 430], bureau: [768, 1024, 1440] };
const NOMS = ["Awa Diop", "Mouhamadou Moustapha Ndiaye-Sarr", "Ndeye"];

/**
 * Ce qui dépasse : la page plus large que l'écran, un élément qui en sort, ou un
 * texte plus large que sa boîte. Le bus de l'accueil et les onglets qui défilent
 * dépassent exprès.
 */
function debordements(page: Page) {
  return page.evaluate(() => {
    const ecran = document.documentElement.clientWidth;
    const trouves: string[] = [];
    if (document.documentElement.scrollWidth > ecran) trouves.push("la page entière");
    for (const el of document.querySelectorAll<HTMLElement>("body *")) {
      if (el.closest("svg, option, .sr-only, .overflow-x-auto, .plein img")) continue;
      const r = el.getBoundingClientRect();
      if (r.width <= 1 || r.height <= 1) continue; // masqué, ou réservé aux lecteurs d'écran
      const nom = `${el.tagName} « ${el.textContent.trim().slice(0, 40)} »`;
      if (el.tagName !== "IMG" && !el.classList.contains("absolute")) {
        if (r.right > ecran + 1 || r.left < -1) trouves.push(`${nom} sort de l'écran`);
      }
      const texteDirect = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim());
      if (texteDirect && el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1) {
        if (getComputedStyle(el).textOverflow !== "ellipsis") trouves.push(`${nom} trop large`);
      }
    }
    return trouves;
  });
}

const PAGES: [string, string][] = [
  ["accueil", "/"],
  ["fiche depuis Ziguinchor", `/voyages/${ALLER.id}`],
  ["fiche depuis Dakar", `/voyages/${RETOUR.id}`],
  ["réserver", `/reserver/${RETOUR.id}`],
  ["paiement", `/paiement/${RESERVATION}`],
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
  await page.getByLabel("Lieu de montée").selectOption({ index: 1 });
  await page.getByLabel("Point d'embarquement").selectOption({ index: 1 });
  await continuer.click();
  await expect(page.getByRole("heading", { name: "Vérifiez votre réservation" })).toBeVisible();
  await controler("résumé");
  await page.getByRole("button", { name: "Lire les conditions" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await controler("conditions");
});
