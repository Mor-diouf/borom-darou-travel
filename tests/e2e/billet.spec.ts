/** Le billet en image : enregistré sur l'appareil, ou envoyé. Et lisible sans réseau. */
import { readFileSync } from "node:fs";

import { expect, test } from "@playwright/test";
import { decodeQR } from "qr/decode.js";
import sharp from "sharp";

import { connecter, fauxAdmin, NOM, PASSAGER } from "./faux-admin";
import { connecte, fauxSupabase, fiche } from "./faux-supabase";

test("l'étudiant enregistre son billet : le QR code de l'image se lit", async ({ page }, info) => {
  const faux = await fauxSupabase(page);
  await connecte(page, faux, [fiche("confirmed", ["Mouhamadou Moustapha Ndiaye-Sarr"])]);
  await page.goto("/mes-billets");
  await page.getByRole("button", { name: "Enregistrer ou envoyer" }).click();
  await expect(
    page.getByRole("img", { name: /^Billet de Mouhamadou .*, en image$/ }),
  ).toBeVisible();
  const attente = page.waitForEvent("download");
  await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
  const fichier = await attente;
  expect(fichier.suggestedFilename()).toMatch(
    /^billet-mouhamadou-moustapha-ndiaye-sarr-\d{4}-\d\d-\d\d\.png$/,
  );
  await expect(page.getByText("Le billet est dans les téléchargements")).toBeVisible();

  const chemin = info.outputPath("billet.png");
  await fichier.saveAs(chemin);
  const { data, info: image } = await sharp(readFileSync(chemin))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  expect(image.width).toBe(1080);
  expect(decodeQR({ data, width: image.width, height: image.height }, { timeLimit: 5000 })).toBe(
    "BDT:00000000-0000-4000-8000-000000000300",
  );
});

test("l'organisateur envoie le billet d'un passager validé", async ({ page }) => {
  // Le menu « Partager » du téléphone est remplacé par un carnet.
  await page.addInitScript(() => {
    navigator.canShare = () => true;
    navigator.share = (d) => {
      const [f] = d!.files!;
      document.title = `${f!.name} ${f!.type}`;
      return Promise.resolve();
    };
  });
  const { etat } = await fauxAdmin(page);
  await connecter(page);
  etat.passager = { ...PASSAGER, status: "confirmed", remaining: 7000, paid_amount: 1500 };
  await page.goto("/admin/passagers?passager=p1");
  await page.getByRole("button", { name: "Envoyer le billet" }).click();
  await expect(page.getByRole("img", { name: `Billet de ${NOM}, en image` })).toBeVisible();
  await page.getByRole("button", { name: "Envoyer", exact: true }).click();
  await expect(page).toHaveTitle(/^billet-mouhamadou-.*\.png image\/png$/);
});

test.describe("avec le travail en arrière-plan", () => {
  test.use({ serviceWorkers: "allow" });

  test("le site se rouvre sans réseau, billets compris", async ({ page, context }) => {
    const faux = await fauxSupabase(page);
    await connecte(page, faux, [fiche("confirmed", ["Awa Diop"])]);
    // Une seule visite, sur l'accueil : « Mes billets » est gardé quand même.
    await page.goto("/");
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.goto("/mes-billets");
    await expect(page.getByRole("article", { name: "Billet de Awa Diop" })).toBeVisible();
    await page.waitForLoadState("networkidle");

    await context.setOffline(true);
    await page.goto("/mes-billets");
    await expect(page.getByText(/Vous êtes hors connexion/)).toBeVisible();
    await expect(page.getByRole("article", { name: "Billet de Awa Diop" })).toBeVisible();
    await page.getByRole("button", { name: "Enregistrer ou envoyer" }).click();
    await expect(page.getByRole("img", { name: "Billet de Awa Diop, en image" })).toBeVisible();
  });
});
