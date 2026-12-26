import { createBrowserRouter } from "react-router";

import { ErrorPage } from "./pages/ErrorPage";
import { NotFound } from "./pages/NotFound";
import { Accueil } from "./pages/public/Accueil";
import { PublicLayout } from "./pages/public/PublicLayout";

/**
 * Toutes les adresses du site et de l'application.
 *
 * L'accueil est chargé tout de suite. Les autres pages (« lazy ») sont
 * téléchargées à la première visite : un étudiant ne charge jamais
 * le code de l'administration.
 */
export const router = createBrowserRouter([
  {
    element: <PublicLayout />,
    errorElement: <ErrorPage />,
    // Affiché une fraction de seconde pendant le téléchargement d'une page « lazy ».
    hydrateFallbackElement: <></>,
    children: [
      { index: true, element: <Accueil /> },
      {
        path: "universites/:id",
        lazy: async () => ({ Component: (await import("./pages/public/Universite")).Universite }),
      },
      {
        path: "voyages/:ref",
        lazy: async () => ({ Component: (await import("./pages/public/Voyage")).Voyage }),
      },
      {
        path: "reserver/:ref",
        lazy: async () => ({ Component: (await import("./pages/public/Reserver")).Reserver }),
      },
      {
        // Retour de Wave pour une réservation faite dans l'application Android
        path: "paiement/merci",
        lazy: async () => ({ Component: (await import("./pages/public/Merci")).Merci }),
      },
      {
        path: "paiement/:id",
        lazy: async () => ({ Component: (await import("./pages/public/Paiement")).Paiement }),
      },
      {
        path: "mes-billets",
        lazy: async () => ({ Component: (await import("./pages/public/MesBillets")).MesBillets }),
      },
      {
        // Pages d'information : mêmes onglets en haut de page
        lazy: async () => ({
          Component: (await import("./pages/public/InformationLayout")).InformationLayout,
        }),
        children: [
          {
            path: "informations",
            lazy: async () => ({
              Component: (await import("./pages/public/Information")).Information,
            }),
          },
          {
            path: "informations/engagements",
            lazy: async () => ({
              Component: (await import("./pages/public/Engagements")).Engagements,
            }),
          },
          {
            path: "informations/avantages",
            lazy: async () => ({
              Component: (await import("./pages/public/Avantages")).Avantages,
            }),
          },
          {
            path: "informations/conditions",
            lazy: async () => ({
              Component: (await import("./pages/public/Conditions")).Conditions,
            }),
          },
          {
            path: "guide",
            lazy: async () => ({ Component: (await import("./pages/public/Guide")).Guide }),
          },
        ],
      },
      { path: "*", element: <NotFound /> },
    ],
  },
  {
    path: "admin",
    errorElement: <ErrorPage />,
    hydrateFallbackElement: <></>,
    lazy: async () => ({ Component: (await import("./pages/admin/AdminLayout")).AdminLayout }),
    // « handle » : titre de la page et page précédente, lus par AdminLayout
    children: [
      {
        index: true,
        handle: { title: "À valider" },
        lazy: async () => ({ Component: (await import("./pages/admin/AValider")).AValider }),
      },
      {
        path: "voyages",
        handle: { title: "Voyages" },
        lazy: async () => ({ Component: (await import("./pages/admin/Voyages")).Voyages }),
      },
      {
        path: "universites",
        handle: { title: "Universités", back: "/admin/reglages" },
        lazy: async () => ({ Component: (await import("./pages/admin/Universites")).Universites }),
      },
      {
        path: "voyages/nouveau",
        handle: { title: "Nouvelle caravane", back: "/admin/voyages" },
        lazy: async () => ({
          Component: (await import("./pages/admin/VoyageForm")).VoyageNouveau,
        }),
      },
      {
        path: "voyages/:id",
        handle: { title: "Caravane", back: "/admin/voyages" },
        lazy: async () => ({ Component: (await import("./pages/admin/Voyage")).Voyage }),
      },
      {
        path: "voyages/:id/modifier",
        handle: { title: "Modifier la caravane", back: ".." },
        lazy: async () => ({
          Component: (await import("./pages/admin/VoyageForm")).VoyageModifier,
        }),
      },
      {
        path: "voyages/:id/liste",
        handle: { title: "Liste des passagers", back: ".." },
        lazy: async () => ({ Component: (await import("./pages/admin/VoyageListe")).VoyageListe }),
      },
      {
        path: "scanner",
        handle: { title: "Scanner les billets" },
        lazy: async () => ({ Component: (await import("./pages/admin/Scanner")).Scanner }),
      },
      {
        path: "passagers",
        handle: { title: "Passagers" },
        lazy: async () => ({ Component: (await import("./pages/admin/Passagers")).Passagers }),
      },
      {
        path: "reglages",
        handle: { title: "Réglages" },
        lazy: async () => ({ Component: (await import("./pages/admin/Reglages")).Reglages }),
      },
      {
        path: "reglages/journal",
        handle: { title: "Journal", back: "/admin/reglages" },
        lazy: async () => ({ Component: (await import("./pages/admin/Journal")).Journal }),
      },
      {
        path: "reglages/notifications",
        handle: { title: "Notifications", back: "/admin/reglages" },
        lazy: async () => ({
          Component: (await import("./pages/admin/Notifications")).Notifications,
        }),
      },
      {
        path: "reglages/sauvegarde",
        handle: { title: "Sauvegarde", back: "/admin/reglages" },
        lazy: async () => ({ Component: (await import("./pages/admin/Sauvegarde")).Sauvegarde }),
      },
      {
        path: "reglages/:section",
        handle: { title: "Réglages", back: "/admin/reglages" },
        lazy: async () => ({ Component: (await import("./pages/admin/Reglages")).ReglagesSection }),
      },
    ],
  },
]);
