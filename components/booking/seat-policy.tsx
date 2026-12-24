import { BadgeCheck, Hourglass, ShieldAlert } from "lucide-react";

/** « Comment une place est-elle garantie ? » (ARCHITECTURE §9.1, étape 1). */
export function SeatPolicy({ minutes }: { minutes: number }) {
  const points = [
    {
      icon: Hourglass,
      text: `Après la réservation, vous avez ${minutes} minutes pour payer (acompte ou totalité).`,
    },
    {
      icon: ShieldAlert,
      text: "Tant que votre paiement n'est pas vérifié, aucune place n'est bloquée pour vous.",
    },
    {
      icon: BadgeCheck,
      text: "Premier paiement vérifié, premier servi : l'heure réelle du versement fait foi.",
    },
  ];
  return (
    <div className="rounded-xl bg-sky-50 p-4">
      <p className="font-bold">Comment une place est-elle garantie ?</p>
      <ul className="mt-2 space-y-2">
        {points.map(({ icon: Icon, text }) => (
          <li key={text} className="flex gap-2.5">
            <Icon aria-hidden className="mt-0.5 size-5 shrink-0 text-orange-700" />
            <span>{text}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
