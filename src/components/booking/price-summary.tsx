import { formatMoneyShort } from "@/lib/domain/money";

/** Total, acompte à payer maintenant et reste à payer le jour du départ. */
export function PriceSummary({
  total,
  payNow,
  later,
  count,
}: {
  total: number;
  payNow: number;
  later: number;
  count: number;
}) {
  return (
    <dl className="space-y-2.5">
      <Ligne
        label={count > 1 ? `Tarif pour ${count} passagers` : "Tarif du voyage"}
        valeur={total}
      />
      <Ligne label="Reste à payer le jour du départ" valeur={later} />
      <div className="flex items-center justify-between gap-3 rounded-xl bg-navy-900 px-4 py-3 text-white">
        <dt className="leading-tight font-semibold">À payer maintenant</dt>
        <dd className="text-2xl font-extrabold tracking-tight whitespace-nowrap text-orange-400">
          {formatMoneyShort(payNow)}
        </dd>
      </div>
    </dl>
  );
}

function Ligne({ label, valeur }: { label: string; valeur: number }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="leading-snug text-muted-foreground">{label}</dt>
      <dd className="font-bold whitespace-nowrap tabular-nums">{formatMoneyShort(valeur)}</dd>
    </div>
  );
}
