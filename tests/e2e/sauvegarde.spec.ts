/** Le responsable garde une copie de ses données. */
import { readFileSync } from "node:fs";

import { expect, test } from "@playwright/test";

import { connecter, fauxAdmin, NOM } from "./faux-admin";

test("le rappel mène à la sauvegarde, puis disparaît une fois le fichier téléchargé", async ({
  page,
}) => {
  await fauxAdmin(page);
  await connecter(page);
  await page.getByRole("link", { name: "télécharger une sauvegarde" }).click();
  await expect(page.getByText("Aucune sauvegarde pour l'instant.")).toBeVisible();

  const attente = page.waitForEvent("download");
  await page.getByRole("button", { name: "Télécharger une sauvegarde" }).click();
  const fichier = await attente;
  expect(fichier.suggestedFilename()).toMatch(/^sauvegarde-brom-darou-\d{4}-\d\d-\d\d\.json$/);
  expect(readFileSync(await fichier.path(), "utf8")).toContain(NOM);
  await expect(page.getByText(/^Dernière sauvegarde : /)).toBeVisible();

  await page.getByRole("link", { name: "À valider" }).filter({ visible: true }).click();
  await expect(page.getByRole("button", { name: /^En attente/ })).toBeVisible();
  await expect(page.getByRole("link", { name: "télécharger une sauvegarde" })).toBeHidden();
});

test("un agent n'a ni le rappel ni la sauvegarde", async ({ page }) => {
  await fauxAdmin(page, "agent");
  await connecter(page);
  await expect(page.getByRole("link", { name: "télécharger une sauvegarde" })).toBeHidden();
  await page.goto("/admin/reglages/sauvegarde");
  await expect(page.getByText("La sauvegarde est réservée au responsable.")).toBeVisible();
});
