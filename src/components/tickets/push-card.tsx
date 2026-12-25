import { useQuery } from "@tanstack/react-query";
import { BellRing } from "lucide-react";

import { IphoneSteps } from "@/components/info/iphone-steps";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";
import { usePush, useRenewPush } from "@/hooks/usePush";
import { pushKey } from "@/lib/push";
import { KEYS } from "@/lib/storage";

/**
 * Sous une réservation en attente : être prévenu sur ce téléphone quand les billets
 * sont prêts. Rien ne s'affiche si le navigateur ou le serveur ne sait pas le faire.
 */
export function PushCard({ bookingIds }: { bookingIds: string[] }) {
  const { support, jeton, activer } = usePush(KEYS.push);
  useRenewPush(KEYS.push, bookingIds.join());
  const { isSuccess: serveurPret } = useQuery({
    queryKey: ["cle-notifications"],
    queryFn: pushKey,
    enabled: support === "ok" && !jeton,
    retry: false,
    staleTime: Infinity,
  });

  if (jeton && support === "ok") {
    return (
      <p
        role="status"
        className="flex items-center justify-center gap-2 px-4 text-center text-[15px] font-semibold text-success"
      >
        <BellRing aria-hidden className="size-5 shrink-0" />
        Ce téléphone sera prévenu de la réponse.
      </p>
    );
  }
  if (support === "iphone") {
    return (
      <Card>
        <details>
          <summary className="flex min-h-8 cursor-pointer items-center gap-2 font-bold">
            <BellRing aria-hidden className="size-5 shrink-0 text-orange-700" />
            Être prévenu sur mon iPhone
          </summary>
          <IphoneSteps className="mt-3">
            Ouvrez le site depuis cette icône, puis « Mes billets » avec votre numéro et votre code.
          </IphoneSteps>
        </details>
      </Card>
    );
  }
  if (!serveurPret && !activer.error) return null;
  return (
    <Card className="space-y-3">
      <div className="flex items-start gap-3">
        <BellRing aria-hidden className="mt-0.5 size-6 shrink-0 text-orange-700" />
        <p className="leading-snug">
          <strong className="block">Soyez prévenu quand vos billets sont prêts</strong>
          <span className="text-muted-foreground">
            Une notification sur ce téléphone, même si le site est fermé.
          </span>
        </p>
      </div>
      {activer.error && (
        <Notice tone="warning" role="alert">
          {activer.error.message}
        </Notice>
      )}
      <Button variant="outline" block disabled={activer.isPending} onClick={() => activer.mutate()}>
        {activer.isPending ? "Activation…" : "Me prévenir sur ce téléphone"}
      </Button>
    </Card>
  );
}
