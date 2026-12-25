import { GraduationCap, Luggage, School, Snowflake } from "lucide-react";

import { PendingReminder } from "@/components/booking/pending-reminder";
import { WaveEdge } from "@/components/brand/waves";
import { ContactBox } from "@/components/info/contact-box";
import { Steps } from "@/components/info/steps";
import { UniversityList } from "@/components/trips/university-list";
import { ButtonLink } from "@/components/ui/button";
import { SectionTitle } from "@/components/ui/card";
import { SLOGAN } from "@/content/avantages";
import { usePageTitle } from "@/hooks/usePageTitle";
import { useSettings } from "@/hooks/useSettings";

const ATOUTS = [
  { icon: School, label: "Départ à l'université" },
  { icon: Luggage, label: "Bagages gratuits" },
  { icon: Snowflake, label: "Bus climatisés" },
];

export function Accueil() {
  usePageTitle();
  const settings = useSettings();
  return (
    <>
      {/* Bandeau marine sur toute la largeur. Bas sur un téléphone : les universités
          se voient sans faire défiler la page. */}
      <section className="plein relative -mt-5 overflow-hidden bg-linear-[120deg] from-navy-950 via-navy-900 to-navy-600 text-white md:-mt-8">
        {/* Lueur bleue derrière le bus */}
        <div
          aria-hidden
          className="absolute -top-1/4 right-0 aspect-square h-[150%] bg-radial from-sky-500/45 to-transparent to-70%"
        />
        <div className="relative mx-auto grid max-w-[66rem] grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] items-center px-4 pt-6 pb-13 md:grid-cols-2 md:pt-10 md:pb-24">
          <div className="relative z-10">
            <p className="text-sm font-bold text-orange-400 md:text-lg">Caravanes étudiantes</p>
            <h1 className="mt-1 text-[clamp(1.55rem,7.6vw,2.2rem)] leading-[1.08] font-extrabold tracking-tight md:text-6xl">
              {settings.tagline || "Réservez par université"}
            </h1>
            <p className="mt-2.5 text-sm leading-snug text-white/85 md:mt-4 md:text-xl">{SLOGAN}</p>
            <div className="mt-7 hidden gap-3 md:flex">
              <ButtonLink to="/#universites" size="lg" className="px-5 whitespace-nowrap lg:px-7">
                <GraduationCap aria-hidden /> Choisir mon université
              </ButtonLink>
              <ButtonLink
                to="/mes-billets"
                variant="outlineLight"
                size="lg"
                className="px-5 whitespace-nowrap lg:px-7"
              >
                Mes billets
              </ButtonLink>
            </div>
          </div>
          <img
            src="/brand/bus.webp"
            alt="Autocar de la caravane"
            width={868}
            height={586}
            fetchPriority="high"
            className="h-auto w-[118%] max-w-none justify-self-start drop-shadow-2xl md:w-full"
          />
        </div>
        <WaveEdge className="absolute inset-x-0 -bottom-px h-10 w-full md:h-24" />
      </section>

      <div className="mt-3 space-y-8 md:mt-4 md:space-y-12">
        <PendingReminder />

        <section id="universites" className="scroll-mt-20 space-y-4">
          <SectionTitle className="md:text-3xl">Choisissez votre université</SectionTitle>
          <UniversityList />
          <ContactBox settings={settings} />
        </section>

        <ul className="grid grid-cols-3 gap-2 rounded-[20px] bg-white p-4 text-center shadow-card md:p-6">
          {ATOUTS.map(({ icon: Icon, label }) => (
            <li
              key={label}
              className="flex flex-col items-center gap-2 text-[13px] leading-tight font-semibold md:flex-row md:justify-center md:text-base"
            >
              <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-orange-100">
                <Icon aria-hidden className="size-6 text-orange-700" />
              </span>
              {label}
            </li>
          ))}
        </ul>

        <Steps settings={settings} />
      </div>
    </>
  );
}
