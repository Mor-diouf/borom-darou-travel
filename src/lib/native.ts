import { Capacitor } from "@capacitor/core";

/** Vrai dans l'application Android, faux sur le site. */
export const isNative = Capacitor.isNativePlatform();

/** Réglages propres à l'application Android. Sans effet sur le site. */
export async function initNative() {
  if (!isNative) return;
  const [{ App }, { SplashScreen }] = await Promise.all([
    import("@capacitor/app"),
    import("@capacitor/splash-screen"),
  ]);

  // Bouton « retour » du téléphone : page précédente, ou quitter depuis la première page.
  await App.addListener("backButton", ({ canGoBack }) => {
    if (canGoBack) window.history.back();
    else void App.exitApp();
  });

  await SplashScreen.hide();
}
