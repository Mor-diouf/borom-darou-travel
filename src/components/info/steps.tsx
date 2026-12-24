import { Card, SectionTitle } from "@/components/ui/card";
import { formatMoney } from "@/lib/domain/money";
import type { PublicSettings } from "@/lib/domain/public-types";

/** « Réserver en 3 étapes » : le parcours complet, en une lecture. */
export function Steps({ settings }: { settings: PublicSettings }) {
  const etapes = [
    {
      title: "Choisissez votre départ",
      text: "Comparez les dates, les arrêts et les places libres, puis inscrivez de 1 à 5 passagers.",
    },
    {
      title: `Payez ${formatMoney(settings.deposit_amount)} par passager`,
      text: `Payez cet acompte avec Wave. Vos places sont gardées ${settings.booking_expiry_hours} heures, le temps que l'organisateur vérifie le paiement.`,
    },
    {
      title: "Recevez votre billet",
      text: "Dès la validation, votre billet électronique apparaît dans « Mes billets ».",
    },
  ];
  return (
    <section className="space-y-4">
      <SectionTitle className="md:text-3xl">Réserver en 3 étapes</SectionTitle>
      <Card>
        <ol className="grid gap-6 md:grid-cols-3 md:gap-8">
          {etapes.map((e, i) => (
            <li key={e.title} className="relative flex gap-4 md:block">
              {/* Trait qui relie les étapes sur un téléphone */}
              {i < etapes.length - 1 && (
                <span
                  aria-hidden
                  className="absolute top-11 -bottom-5 left-[19px] w-0.5 bg-orange-450/35 md:hidden"
                />
              )}
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-orange-450 text-lg font-extrabold">
                {i + 1}
              </span>
              <div>
                <h3 className="text-lg leading-snug font-bold md:mt-3">{e.title}</h3>
                <p className="mt-1 text-[15px] leading-snug text-muted-foreground">{e.text}</p>
              </div>
            </li>
          ))}
        </ol>
        <p className="mt-6 border-t border-[#e6eef6] pt-4 text-sm text-muted-foreground">
          Le reste du tarif se paie le jour du départ auprès de l&apos;organisateur. L&apos;acompte
          n&apos;est pas remboursable en cas de désistement.
        </p>
      </Card>
    </section>
  );
}
