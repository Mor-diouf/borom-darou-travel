import type { AdminPassenger } from "@/lib/domain/admin-types";
import { formatMoneyShort } from "@/lib/domain/money";
import { cn } from "@/lib/utils";

/**
 * Ce que l'organisateur a vraiment reçu dans Wave : l'acompte ou tout le tarif.
 * Le choix de l'étudiant est proposé ; on le corrige s'il a payé autre chose.
 */
export function AmountReceived({
  passengers,
  value,
  onChange,
}: {
  passengers: AdminPassenger[];
  /** Vrai : l'acompte. */
  value: boolean;
  onChange: (deposit: boolean) => void;
}) {
  const acompte = passengers.reduce((n, p) => n + p.deposit, 0);
  const tarif = passengers.reduce((n, p) => n + p.price, 0);
  if (acompte === tarif) return null; // tarif trop petit pour un acompte
  return (
    <fieldset className="grid grid-cols-2 gap-2">
      <legend className="mb-1.5 text-sm text-muted-foreground">Reçu dans Wave :</legend>
      {[
        { depot: true, nom: "Acompte", montant: acompte },
        { depot: false, nom: "Tout", montant: tarif },
      ].map(({ depot, nom, montant }) => (
        <button
          key={nom}
          type="button"
          aria-pressed={value === depot}
          onClick={() => onChange(depot)}
          className={cn(
            "min-h-14 rounded-xl border-2 px-2 py-1.5 leading-tight transition-colors",
            value === depot
              ? "border-navy-900 bg-navy-900 text-white"
              : "border-navy-900/15 bg-white",
          )}
        >
          <span className="block text-sm">{nom}</span>
          <strong className="whitespace-nowrap">{formatMoneyShort(montant)}</strong>
        </button>
      ))}
    </fieldset>
  );
}
