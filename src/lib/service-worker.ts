import { isNative } from "./native";

const FICHIERS_DU_SITE = /^\/(assets|brand)\//;

/**
 * Installe le travail en arrière-plan du site (public/sw.js) : notifications, et
 * pages lisibles sans réseau. Inutile dans l'application Android, où tous les
 * fichiers sont déjà sur le téléphone. Renvoie false si le navigateur ne sait pas faire.
 */
export async function installServiceWorker(): Promise<boolean> {
  if (isNative || !("serviceWorker" in navigator)) return false;
  await navigator.serviceWorker.register("/sw.js");
  const { active } = await navigator.serviceWorker.ready;
  // Ces fichiers ont été chargés avant l'installation : on lui en donne la liste.
  const garder = performance
    .getEntriesByType("resource")
    .map((r) => new URL(r.name))
    .filter((u) => u.origin === window.location.origin && FICHIERS_DU_SITE.test(u.pathname))
    .map((u) => u.pathname);
  active?.postMessage({ garder });
  return true;
}
