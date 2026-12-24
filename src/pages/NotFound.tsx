import { SearchX } from "lucide-react";

import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { usePageTitle } from "@/hooks/usePageTitle";

/** Adresse inconnue, ou voyage retiré. */
export function NotFound({
  title = "Page introuvable",
  text = "Cette adresse n'existe pas ou n'existe plus.",
}: {
  title?: string;
  text?: string;
}) {
  usePageTitle(title);
  return (
    <Card className="flex flex-col items-center gap-3 py-12 text-center">
      <SearchX aria-hidden className="size-10 text-sky-700" />
      <h1 className="text-2xl font-extrabold tracking-tight">{title}</h1>
      <p className="text-muted-foreground">{text}</p>
      <ButtonLink to="/" className="mt-2">
        Revenir à l&apos;accueil
      </ButtonLink>
    </Card>
  );
}
