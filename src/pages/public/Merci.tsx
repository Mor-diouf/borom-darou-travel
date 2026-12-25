import { CircleCheck, TriangleAlert } from "lucide-react";
import { useSearchParams } from "react-router";

import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { usePageTitle } from "@/hooks/usePageTitle";

/**
 * Retour de Wave dans un navigateur qui ne connaît pas la réservation : elle a été
 * faite dans l'application Android, ou dans un autre navigateur.
 */
export function Merci() {
  usePageTitle("Paiement");
  const [params] = useSearchParams();
  const ok = params.get("retour") === "ok";
  return (
    <Card className="mx-auto flex max-w-xl flex-col items-center gap-3 py-10 text-center">
      {ok ? (
        <CircleCheck aria-hidden className="size-12 text-success" />
      ) : (
        <TriangleAlert aria-hidden className="size-12 text-orange-700" />
      )}
      <h1 className="text-2xl font-extrabold tracking-tight text-balance">
        {ok ? "Merci, votre paiement est envoyé" : "Le paiement n'a pas abouti"}
      </h1>
      <p className="max-w-prose text-balance">
        {ok
          ? "Revenez là où vous avez réservé : vos billets s'y affichent dès que Wave confirme le paiement."
          : "Revenez là où vous avez réservé pour réessayer."}
      </p>
      <p className="max-w-prose text-[15px] text-balance text-muted-foreground">
        Vous pouvez aussi les ouvrir ici, avec votre numéro et votre code.
      </p>
      <ButtonLink to="/mes-billets" variant="outline" className="mt-2">
        Mes billets
      </ButtonLink>
    </Card>
  );
}
