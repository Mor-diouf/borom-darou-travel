import { BusFront, Luggage, School, Snowflake } from "lucide-react";

import { Waves } from "@/components/brand/waves";
import { ContactBox } from "@/components/info/contact-box";
import { Steps } from "@/components/info/steps";
import { TripList } from "@/components/trips/trip-list";
import { ButtonLink } from "@/components/ui/button";
import { Eyebrow, SectionTitle } from "@/components/ui/card";
import { SLOGAN } from "@/content/avantages";
import { usePageTitle } from "@/hooks/usePageTitle";
import { useSettings } from "@/hooks/useSettings";
import { fullBrand } from "@/lib/domain/public-types";

const ATOUTS = [
  { icon: School, label: "Embarquement à l'université" },
  { icon: Luggage, label: "Bagages gratuits" },
  { icon: Snowflake, label: "Bus climatisés" },
];

export function Accueil() {
  usePageTitle();
  const settings = useSettings();
  return (
    <div className="space-y-10 md:space-y-14">
      {/* Bandeau d'accueil (DESIGN §3.2) */}
      <section className="relative animate-rise overflow-hidden rounded-[22px] border border-[#d6e4ef] bg-linear-[110deg] from-white to-[#cce9ff] shadow-sm">
        <div className="relative z-10 grid items-center gap-6 p-6 pb-0 md:grid-cols-[1fr_42%] md:p-10 md:pb-14">
          <div>
            <Eyebrow>{fullBrand(settings)}</Eyebrow>
            <h1 className="mt-2 text-4xl font-extrabold tracking-tight text-balance md:text-5xl">
              {settings.tagline || "Caravanes étudiantes"}
            </h1>
            <p className="mt-2 text-lg font-semibold text-sky-700">Ziguinchor ⇄ Dakar</p>
            <p className="mt-3 max-w-prose text-muted-foreground">{SLOGAN}</p>
            <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-1.5 text-sm font-semibold">
              {ATOUTS.map(({ icon: Icon, label }) => (
                <li key={label} className="flex items-center gap-1.5">
                  <Icon aria-hidden className="size-4 text-orange-700" /> {label}
                </li>
              ))}
            </ul>
            <div className="mt-6 flex flex-wrap gap-3">
              <ButtonLink to="/#voyages" size="lg">
                <BusFront aria-hidden /> Voir les départs
              </ButtonLink>
              {/* Sur mobile, « Mes billets » est déjà dans la barre du bas */}
              <ButtonLink
                to="/mes-billets"
                variant="outline"
                size="lg"
                className="hidden md:inline-flex"
              >
                Mes billets
              </ButtonLink>
            </div>
          </div>
          <img
            src="/brand/bus.webp"
            alt="Autocar de la caravane"
            width={444}
            height={301}
            fetchPriority="high"
            className="mx-auto h-auto w-full max-w-xs drop-shadow-xl md:max-w-md"
          />
        </div>
        <Waves className="absolute inset-x-0 bottom-0 h-14 w-full md:h-24" />
      </section>

      <section id="voyages" className="scroll-mt-24 space-y-4">
        <SectionTitle>Prochains départs</SectionTitle>
        <TripList />
        <ContactBox settings={settings} />
      </section>

      <Steps deposit={settings.deposit_amount} />
    </div>
  );
}
