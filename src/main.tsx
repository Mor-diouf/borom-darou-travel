import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router";

import { router } from "./App";
import "./index.css";
import { initNative } from "./lib/native";
import { RpcError } from "./lib/rpc";
import { installServiceWorker } from "./lib/service-worker";

/**
 * TanStack Query garde en mémoire ce qui vient de Supabase et le relit au
 * retour sur la page. Un refus de la base (« BDT_… ») n'est pas retenté :
 * seule une panne de réseau l'est.
 */
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 10_000,
      retry: (essais, erreur) =>
        essais < 2 && !(erreur instanceof RpcError && erreur.code.startsWith("BDT_")),
    },
  },
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);

void initNative();

// Une fois la page affichée : le site est gardé sur le téléphone, « Mes billets » compris.
async function garderSurLeTelephone() {
  if (await installServiceWorker()) await import("./pages/public/MesBillets");
}
window.addEventListener("load", () => {
  garderSurLeTelephone().catch(() => undefined); // navigation privée : le site marche sans
});
