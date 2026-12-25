/**
 * Travail en arrière-plan du site (« service worker »), écrit sans bibliothèque :
 *   1. affiche les notifications, même quand le site est fermé ;
 *   2. garde le site sur le téléphone : « Mes billets » s'ouvre sans réseau.
 * Les réponses de Supabase ne passent jamais par ici : rien de personnel n'est gardé.
 */
const CACHE = "bdt-site";
/** Toutes les adresses du site renvoient la même page : une seule copie suffit. */
const PAGE = "/";
/** Au-delà, les fichiers les plus anciens (versions précédentes) sont retirés. */
const FICHIERS_MAX = 120;
/** Réseau très lent : la copie s'affiche après ce délai. */
const PATIENCE_MS = 4000;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

// ---------------------------------------------------------------------------
// Hors connexion
// ---------------------------------------------------------------------------

self.addEventListener("fetch", (e) => {
  const { request } = e;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (request.mode === "navigate") e.respondWith(reseauPuisCopie(e, PAGE));
  // Le nom de ces fichiers change à chaque version : la copie est toujours bonne.
  else if (url.pathname.startsWith("/assets/")) e.respondWith(copiePuisReseau(request));
  else if (url.pathname.startsWith("/brand/")) e.respondWith(reseauPuisCopie(e, request));
});

async function garder(cle, reponse) {
  const cache = await caches.open(CACHE);
  await cache.put(cle, reponse);
  const cles = await cache.keys();
  await Promise.all(cles.slice(0, -FICHIERS_MAX).map((vieux) => cache.delete(vieux)));
}

/** « ignoreVary » : une copie reste valable, quelle que soit la façon de la demander. */
const copieDe = (cle) => caches.match(cle, { ignoreVary: true });

async function copiePuisReseau(request) {
  const copie = await copieDe(request);
  if (copie) return copie;
  const reponse = await fetch(request);
  if (reponse.ok) await garder(request, reponse.clone());
  return reponse;
}

async function reseauPuisCopie(e, cle) {
  const reseau = fetch(e.request).then((reponse) => {
    // Une image ouverte seule dans un onglet ne doit pas remplacer la page du site.
    const page = reponse.headers.get("content-type")?.includes("text/html");
    if (reponse.ok && (cle !== PAGE || page)) e.waitUntil(garder(cle, reponse.clone()));
    return reponse;
  });
  const lent = new Promise((ok) => setTimeout(ok, PATIENCE_MS));
  const reponse = await Promise.race([reseau, lent]).catch(() => null);
  return reponse ?? (await copieDe(cle)) ?? reseau;
}

/** Première visite : la page donne la liste des fichiers déjà chargés sans nous. */
self.addEventListener("message", (e) => {
  if (!Array.isArray(e.data?.garder)) return;
  e.waitUntil(
    Promise.all(
      [PAGE, ...e.data.garder].map(async (adresse) => {
        if (await copieDe(adresse)) return;
        const reponse = await fetch(adresse).catch(() => null);
        if (reponse?.ok) await garder(adresse, reponse);
      }),
    ),
  );
});

// ---------------------------------------------------------------------------
// Notifications : { titre, texte, page, nom }, envoyées par la fonction en ligne
// ---------------------------------------------------------------------------

self.addEventListener("push", (e) => {
  const { titre, texte, page, nom } = e.data?.json() ?? {};
  e.waitUntil(
    self.registration.showNotification(titre ?? "BROM DAROU TRAVEL", {
      body: texte,
      lang: "fr",
      icon: "/icons/icon-192.png",
      badge: "/icons/badge-96.png",
      tag: nom, // le même message ne s'affiche jamais deux fois
      data: page ?? "/",
    }),
  );
});

/** Un appui ouvre la bonne page, ou revient sur l'onglet déjà ouvert. */
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(ouvrir(e.notification.data));
});

async function ouvrir(page) {
  const fenetres = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  const deja = fenetres.find((f) => new URL(f.url).pathname.startsWith(page));
  return deja ? deja.focus() : self.clients.openWindow(page);
}
