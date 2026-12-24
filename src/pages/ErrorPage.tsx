import { TriangleAlert } from "lucide-react";

import { Button } from "@/components/ui/button";

/**
 * Affichée quand une page plante ou ne se télécharge pas (réseau coupé, ou
 * nouvelle version du site mise en ligne pendant la visite). Recharger suffit
 * dans les deux cas.
 */
export function ErrorPage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 p-6 text-center">
      <TriangleAlert aria-hidden className="size-12 text-orange-700" />
      <h1 className="text-2xl font-extrabold tracking-tight">Cette page ne s&apos;affiche pas</h1>
      <p className="text-muted-foreground">
        Vérifiez votre connexion, puis rechargez. Une réservation déjà enregistrée n&apos;est pas
        perdue.
      </p>
      <Button onClick={() => window.location.reload()}>Recharger la page</Button>
      <a href="/" className="font-semibold underline underline-offset-4">
        Revenir à l&apos;accueil
      </a>
    </main>
  );
}
