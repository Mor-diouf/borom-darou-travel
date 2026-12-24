import { Check } from "lucide-react";

import { cn } from "@/lib/utils";

const ETAPES = ["Voyage", "Passagers", "Résumé", "Paiement"];

/** Avancement de la réservation : barres orange et nom de chaque étape. */
export function Stepper({ actuelle }: { actuelle: 2 | 3 | 4 }) {
  return (
    <ol className="grid grid-cols-4 gap-1.5 md:gap-3" aria-label="Étapes de la réservation">
      {ETAPES.map((nom, i) => {
        const n = i + 1;
        const ici = n === actuelle;
        return (
          <li key={nom} aria-current={ici ? "step" : undefined}>
            <span
              aria-hidden
              className={cn(
                "block h-1.5 rounded-full",
                n <= actuelle ? "bg-orange-450" : "bg-navy-900/15",
              )}
            />
            <span
              className={cn(
                "mt-1.5 flex items-center gap-1 text-xs md:text-sm",
                ici ? "font-bold" : "font-medium text-muted-foreground",
              )}
            >
              {n < actuelle && <Check aria-label="Terminé" className="size-3.5 text-orange-700" />}
              {nom}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
