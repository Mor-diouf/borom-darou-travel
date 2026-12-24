import { KeyRound } from "lucide-react";

import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { forgetCode } from "@/hooks/useBookings";

/**
 * Code confidentiel d'une nouvelle réservation. La base ne le renvoie qu'une
 * fois : la carte reste affichée jusqu'à « J'ai noté mon code ».
 */
export function CodeCard({ bookingId, code }: { bookingId: string; code: string }) {
  return (
    <section
      aria-label="Votre code"
      className="rounded-[20px] border-2 border-orange-450 bg-orange-100 p-5 md:p-6"
    >
      <div className="flex items-start gap-3">
        <KeyRound aria-hidden className="mt-0.5 size-6 shrink-0 text-orange-700" />
        <div>
          <h2 className="leading-snug font-bold">Notez votre code</h2>
          <p className="text-[15px] leading-snug">
            Avec votre numéro, il ouvre « Mes billets » sur n&apos;importe quel téléphone. Ne le
            donnez à personne.
          </p>
        </div>
      </div>
      <p
        data-testid="code"
        className="my-4 rounded-xl bg-white py-3 text-center text-[clamp(1.75rem,9vw,2.25rem)] leading-none font-extrabold tracking-[.08em] whitespace-nowrap tabular-nums select-all"
      >
        {code}
      </p>
      <div className="grid gap-2 sm:grid-cols-2">
        <CopyButton text={code} label="Copier le code" />
        <Button variant="navy" onClick={() => forgetCode(bookingId)}>
          J&apos;ai noté mon code
        </Button>
      </div>
    </section>
  );
}
