import { SectionTitle } from "@/components/ui/card";
import { formatMoney } from "@/lib/domain/money";

/** « Réserver en 3 étapes » : le parcours complet, en une lecture. */
export function Steps({ deposit }: { deposit: number }) {
  const etapes = [
    {
      title: "Choisissez votre départ",
      text: "Comparez les dates, les arrêts et les places restantes, puis inscrivez de 1 à 5 passagers.",
    },
    {
      title: `Payez ${formatMoney(deposit)} par passager`,
      text: "Cet acompte se paie avec Wave, Orange Money ou Mixx by Yas. Vos places sont gardées en attendant la validation.",
    },
    {
      title: "Recevez votre billet",
      text: "L'organisateur vérifie le paiement et votre billet avec QR code apparaît dans « Mes billets ».",
    },
  ];
  return (
    <section className="space-y-4">
      <SectionTitle>Réserver en 3 étapes</SectionTitle>
      <ol className="grid gap-4 md:grid-cols-3">
        {etapes.map((e, i) => (
          <li
            key={e.title}
            className="rounded-[18px] border border-[#d6e4ef] bg-white p-5 shadow-sm"
          >
            <span className="flex size-10 items-center justify-center rounded-full bg-orange-450 text-lg font-extrabold">
              {i + 1}
            </span>
            <h3 className="mt-3 text-lg font-bold">{e.title}</h3>
            <p className="mt-1 text-muted-foreground">{e.text}</p>
          </li>
        ))}
      </ol>
      <p className="text-sm text-muted-foreground">
        Le reste du tarif est payé le jour du départ auprès de l&apos;organisateur. L&apos;acompte
        n&apos;est pas remboursable en cas de désistement.
      </p>
    </section>
  );
}
