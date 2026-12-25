/** Notifications, signal en direct et code perdu. Le service d'envoi du navigateur est simulé. */
import { expect, test, type Page } from "@playwright/test";

import { connecter, fauxAdmin } from "./faux-admin";
import { CODE, connecte, fauxSupabase, fiche, RESERVATION, RETOUR } from "./faux-supabase";

const JETON = JSON.stringify({ endpoint: "https://fcm.googleapis.com/x", p256dh: "p", auth: "a" });

/** Chromium de test n'a pas de service d'envoi : l'inscription est remplacée. */
async function fauxPush(page: Page) {
  await page.context().grantPermissions(["notifications"]);
  await page.addInitScript((jeton) => {
    const { endpoint, ...keys } = JSON.parse(jeton) as Record<string, string>;
    const lire = () => sessionStorage.getItem("inscrit");
    const inscription = () => ({
      // La clé du serveur, relue telle quelle
      options: { applicationServerKey: octets(lire()!) },
      toJSON: () => ({ endpoint, keys }),
      unsubscribe: () => Promise.resolve(sessionStorage.removeItem("inscrit")),
    });
    const octets = (cle: string) =>
      Uint8Array.from(atob(cle.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0))
        .buffer;
    Object.assign(PushManager.prototype, {
      getSubscription: () => Promise.resolve(lire() ? inscription() : null),
      subscribe: ({ applicationServerKey }: { applicationServerKey: string }) => {
        sessionStorage.setItem("inscrit", applicationServerKey);
        return Promise.resolve(inscription());
      },
    });
    Notification.requestPermission = () => Promise.resolve("granted");
    Object.defineProperty(Notification, "permission", { get: () => "granted" });
  }, JETON);
}

test.describe("avec le travail en arrière-plan", () => {
  test.use({ serviceWorkers: "allow" });

  test("l'étudiant est prévenu sur son téléphone, jusqu'à sa déconnexion", async ({ page }) => {
    await fauxPush(page);
    const faux = await fauxSupabase(page);
    await connecte(page, faux, [fiche("pending", ["Awa Diop"])]);
    await page.goto("/mes-billets");
    await page.getByRole("button", { name: "Me prévenir sur ce téléphone" }).click();
    await expect(page.getByText("Ce téléphone sera prévenu de la réponse.")).toBeVisible();
    expect(faux.appels.find(([f]) => f === "passenger_register_device")![1]).toEqual({
      p_session: "jeton-de-test",
      p_device_token: JETON,
      p_platform: "web",
    });

    await page.getByRole("button", { name: "Se déconnecter" }).click();
    await expect(page.getByLabel("Code de réservation")).toBeVisible();
    expect(faux.appels.find(([f]) => f === "passenger_logout")![1]).toEqual({
      p_session: "jeton-de-test",
      p_device_token: JETON,
    });
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem("inscrit"))).toBeNull();
  });

  test("l'équipe active les notifications, puis se déconnecte", async ({ page }) => {
    await fauxPush(page);
    const { faux } = await fauxAdmin(page, "agent");
    await connecter(page);
    await page.goto("/admin/reglages");
    await page.getByRole("link", { name: /^Notifications/ }).click();
    await expect(page.getByText("Messages WhatsApp")).toHaveCount(0); // réservé au responsable
    await page.getByRole("button", { name: "Activer sur cet appareil" }).click();
    await expect(page.getByText("Notification d'essai envoyée")).toBeVisible();
    await expect(page.getByText("Activées", { exact: true })).toBeVisible();
    expect(faux.appels.find(([f]) => f === "admin_register_device")![1]).toEqual({
      p_device_token: JETON,
      p_platform: "web",
    });
    expect(faux.appels.findLast(([f]) => f === "notifications")![1]).toEqual({
      action: "essai",
      appareil: JETON,
    });

    await page.getByRole("button", { name: "Se déconnecter" }).filter({ visible: true }).click();
    await expect(page.getByLabel("Adresse e-mail")).toBeVisible();
    expect(faux.appels.find(([f]) => f === "admin_unregister_device")![1]).toEqual({
      p_device_token: JETON,
    });
  });
});

test("la validation s'affiche dès le signal de la base", async ({ page }) => {
  const faux = await fauxSupabase(page);
  await connecte(page, faux, [fiche("pending", ["Awa Diop"])]);
  await page.goto(`/paiement/${RESERVATION}`);
  await expect(page.getByRole("heading", { name: "Paiement par Wave" })).toBeVisible();
  // Changer de page garde le direct : l'ancien canal se ferme, le nouveau s'ouvre.
  await page.getByRole("link", { name: "Voir mes billets" }).click();
  await expect(page.getByRole("link", { name: "Payer avec Wave" })).toBeVisible();

  faux.bookings = [fiche("confirmed", ["Awa Diop"])];
  await expect(async () => {
    faux.signaler(RESERVATION);
    await expect(page.getByRole("article", { name: "Billet de Awa Diop" })).toBeVisible({
      timeout: 1000,
    });
  }).toPass({ timeout: 10_000 }); // bien avant la relecture des 30 secondes
});

test("WhatsApp relié : le code part aussi par message, et se redemande", async ({ page }) => {
  const faux = await fauxSupabase(page);
  faux.whatsapp = true;
  await page.goto("/mes-billets");
  const renvoyer = page.getByRole("button", { name: "Recevoir un nouveau code" });
  await expect(renvoyer).toBeDisabled();
  await page.getByLabel("Numéro de téléphone").fill("77 123 45 67");
  await renvoyer.click();
  await expect(page.getByText("Regardez vos messages WhatsApp")).toBeVisible();
  expect(faux.appels.findLast(([f]) => f === "notifications")![1]).toEqual({
    action: "oublie",
    telephone: "771234567",
  });

  await page.goto(`/reserver/${RETOUR.id}`);
  await page.getByLabel("Prénom et nom").fill("Awa Diop");
  await page.getByLabel("Téléphone").fill("77 123 45 67");
  await page.getByLabel("Ma destination").selectOption({ label: "Dakar · dès 8 500 F" });
  await page.getByLabel("Point de descente à Dakar").selectOption({ index: 1 });
  await page
    .getByRole("button", { name: /^Continuer/ })
    .filter({ visible: true })
    .click();
  await page.getByRole("checkbox").first().check();
  await page
    .getByRole("button", { name: /^Réserver/ })
    .filter({ visible: true })
    .click();
  await expect(page.getByTestId("code")).toHaveText(CODE);
  expect(
    faux.appels.findLast(([f, p]) => f === "notifications" && p.action === "code")![1],
  ).toEqual({ action: "code", session: "jeton-de-test", booking_id: RESERVATION, code: CODE });
});

test("le responsable relie WhatsApp", async ({ page }) => {
  const { faux } = await fauxAdmin(page);
  await connecter(page);
  await page.goto("/admin/reglages/notifications");
  await page.getByRole("button", { name: "Activer WhatsApp" }).click();
  await expect(page.getByText("Activés", { exact: true })).toBeVisible();
  expect(faux.appels.find(([f]) => f === "admin_update_settings")![1]).toEqual({
    p_payload: { whatsapp_enabled: true },
  });
});
