import { Card, SectionTitle } from "@/components/ui/card";
import { CANCELLATION_FEE } from "@/content/conditions";
import { holdLabel } from "@/lib/domain/deadlines";
import { formatMoney } from "@/lib/domain/money";
import type { PublicSettings } from "@/lib/domain/public-types";

/** « Réserver en 3 étapes » : le parcours complet, en une lecture. */
export function Steps({ settings: s }: { settings: PublicSettings }) {
  const etapes = [
    {
      title: "Choisissez votre université",
      text: `Puis le sens, le départ et votre arrêt. Vous pouvez inscrire jusqu'à ${s.max_seats_per_booker} passagers.`,
    },
    {
      title: "Payez avec Wave",
      text: `Tout le tarif, ou un acompte de ${formatMoney(s.deposit_amount)} par passager. Vos places sont gardées ${holdLabel(s)}, le temps du paiement.`,
    },
    {
      title: "Recevez votre billet",
      text: s.wave_auto
        ? "Wave confirme le paiement, et votre billet apparaît aussitôt dans « Mes billets »."
        : "L'organisateur vérifie le paiement, puis votre billet apparaît dans « Mes billets ».",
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
          Avec un acompte, le reste se paie à l&apos;organisateur le jour du départ. En cas
          d&apos;annulation définitive après le paiement, {formatMoney(CANCELLATION_FEE)} par
          personne sont retenus.
        </p>
      </Card>
    </section>
  );
}
