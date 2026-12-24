import { Hammer } from "lucide-react";

import { ButtonLink } from "@/components/ui/button";
import { Card, Eyebrow } from "@/components/ui/card";
import { usePageTitle } from "@/hooks/usePageTitle";

/** Page provisoire : l'adresse existe déjà, le contenu arrive dans une phase suivante. */
export function EnPreparation({ title, text }: { title: string; text: string }) {
  usePageTitle(title);
  return (
    <Card className="flex flex-col items-center gap-3 py-12 text-center">
      <span className="flex size-14 items-center justify-center rounded-full bg-orange-100">
        <Hammer aria-hidden className="size-7 text-orange-700" />
      </span>
      <Eyebrow>En préparation</Eyebrow>
      <h1 className="text-2xl font-extrabold tracking-tight md:text-3xl">{title}</h1>
      <p className="max-w-prose text-balance text-muted-foreground">{text}</p>
      <ButtonLink to="/" variant="outline" className="mt-2">
        Revenir à l&apos;accueil
      </ButtonLink>
    </Card>
  );
}
