import { formatMoneyShort } from "@/lib/domain/money";
import { cn } from "@/lib/utils";

/** « Tout payer » ou « Payer un acompte », pour toute la réservation. */
export function PaymentChoice({
  full,
  deposit,
  count,
  value,
  onChange,
}: {
  full: number;
  deposit: number;
  /** Nombre de passagers. */
  count: number;
  /** Vrai : l'acompte. */
  value: boolean;
  onChange: (payDeposit: boolean) => void;
}) {
  const options = [
    { acompte: false, nom: "Tout payer", montant: full, suite: "Rien à payer le jour du départ." },
    {
      acompte: true,
      nom: "Payer un acompte",
      montant: deposit,
      suite: `Puis ${formatMoneyShort(full - deposit)} à l'organisateur, le jour du départ.`,
    },
  ];
  return (
    <fieldset className="space-y-2.5">
      <legend className="mb-3 w-full text-center leading-snug text-muted-foreground">
        Que voulez-vous payer{count > 1 && ` pour les ${count} passagers`}&nbsp;?
      </legend>
      {options.map((o) => (
        <label
          key={o.nom}
          className={cn(
            "flex cursor-pointer items-center gap-3 rounded-2xl border-2 p-4 transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-navy-900",
            value === o.acompte ? "border-navy-900 bg-sky-50" : "border-navy-900/15 bg-white",
          )}
        >
          <input
            type="radio"
            name="montant"
            checked={value === o.acompte}
            onChange={() => onChange(o.acompte)}
            className="size-5 shrink-0 accent-navy-900"
          />
          <span className="min-w-0 flex-1 leading-snug">
            <span className="flex flex-wrap items-baseline justify-between gap-x-3">
              <strong>{o.nom}</strong>
              <strong className="text-xl font-extrabold tracking-tight whitespace-nowrap">
                {formatMoneyShort(o.montant)}
              </strong>
            </span>
            <span className="block text-sm text-muted-foreground">{o.suite}</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}
