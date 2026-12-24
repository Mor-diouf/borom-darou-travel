import { expect, test } from "@playwright/test";

/**
 * Parcours complet d'un passager sur un départ ouvert du projet de TEST
 * (créer les départs fictifs avant : npm run demo:creer).
 * Réserver → code → Mes billets → signaler un paiement → se déconnecter →
 * se reconnecter avec le téléphone et le code.
 */
test("réserver, signaler un paiement puis retrouver ses billets", async ({ page }) => {
  test.setTimeout(120_000);
  const telephone = `70${String(Date.now()).slice(-7)}`;
  const nom = `Test Parcours ${telephone.slice(-4)}`;

  await page.goto("/");
  const reserver = page.locator('a[href^="/reserver/"]').first();
  await expect(reserver, "Aucun départ ouvert : lancez npm run demo:creer").toBeVisible();
  await reserver.click();

  // 1. Le voyage
  await page.getByRole("button", { name: /Continuer/ }).click();

  // 2. Les passagers
  await page.getByLabel("Prénom et nom").fill(nom);
  await page.getByLabel("Téléphone (9 chiffres)").fill(telephone);
  const arret = page.getByRole("combobox").nth(1);
  await arret.selectOption({ index: 1 });
  const point = page.getByLabel("Point d'embarquement précis");
  if (await point.isVisible()) await point.selectOption({ index: 1 });
  await page.getByRole("button", { name: /Continuer/ }).click();

  // 3. Les sièges : une demande de siège libre
  await page
    .getByRole("button", { name: /Siège \d+ : Libre/ })
    .first()
    .click();
  await page.getByRole("button", { name: /Continuer/ }).click();

  // 4. Le paiement : conditions et règle des 5 minutes
  await page.getByLabel(/J'ai lu, compris et accepté/).check();
  await page.getByLabel("J'ai compris").check();
  await page.getByRole("button", { name: /^Réserver ·/ }).click();

  // 5. Confirmation : le code confidentiel s'affiche une fois
  const codeEl = page.locator("p.font-mono").filter({ hasText: /^[A-Z0-9]{4}-[A-Z0-9]{4}$/ });
  await expect(codeEl).toBeVisible({ timeout: 20_000 });
  const code = (await codeEl.textContent())!.trim();
  await expect(page.getByText("Temps restant pour payer")).toBeVisible();

  // Mes billets : la session du navigateur ouvre déjà la réservation
  await page.goto("/mes-billets");
  await expect(page.getByText(nom).first()).toBeVisible();
  await expect(page.getByText(/Aucune place n'est bloquée/).first()).toBeVisible();

  // Signaler un paiement déjà effectué
  await page.getByLabel("Référence de la transaction").fill(`E2E${telephone}`);
  await page.getByRole("button", { name: "Signaler un paiement déjà effectué" }).click();
  await expect(page.getByText(/Ne payez pas une deuxième fois/).first()).toBeVisible({
    timeout: 15_000,
  });

  // Fermer la session puis revenir avec le téléphone et le code
  await page.getByRole("button", { name: /Fermer la session/ }).click();
  await expect(page.getByRole("button", { name: "Ouvrir mes billets" })).toBeVisible();
  await page.getByLabel("Téléphone du réservataire (9 chiffres)").fill(telephone);
  await page.getByLabel("Code confidentiel").fill(code.toLowerCase());
  await page.getByRole("button", { name: "Ouvrir mes billets" }).click();
  await expect(page.getByText(nom).first()).toBeVisible({ timeout: 15_000 });

  // Un mauvais code est refusé sans dire lequel des deux champs est faux
  await page.getByRole("button", { name: /Fermer la session/ }).click();
  await page.getByLabel("Téléphone du réservataire (9 chiffres)").fill(telephone);
  await page.getByLabel("Code confidentiel").fill("ZZZZ-ZZZZ");
  await page.getByRole("button", { name: "Ouvrir mes billets" }).click();
  await expect(page.getByRole("alert").first()).toBeVisible();
  await expect(page.getByText(nom)).toHaveCount(0);
});

test("l'entraînement ne réserve rien", async ({ page }) => {
  await page.goto("/entrainement");
  await expect(page.getByText("Simulation gratuite")).toBeVisible();
});
