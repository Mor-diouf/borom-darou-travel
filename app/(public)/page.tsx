import { BusFront, Luggage, School } from "lucide-react";
import Image from "next/image";
import { Suspense } from "react";

import { Waves } from "@/components/brand/waves";
import { TripCard } from "@/components/trips/trip-card";
import { ButtonLink } from "@/components/ui/button";
import { Card, Eyebrow, SectionTitle } from "@/components/ui/card";
import { SLOGAN } from "@/lib/content/guide";
import { fullBrand } from "@/lib/domain/public-types";
import { getOpenTrips, getPublicSettings } from "@/lib/server/data/public";

export default async function Accueil() {
  const settings = await getPublicSettings();
  return (
    <div className="space-y-10">
      {/* Bandeau d'accueil (DESIGN §3.2) */}
      <section className="relative animate-rise overflow-hidden rounded-[22px] border border-[#d6e4ef] bg-linear-[110deg] from-white to-[#cce9ff] shadow-sm">
        <div className="relative z-10 grid items-center gap-6 p-6 md:grid-cols-[1fr_38%] md:p-10">
          <div>
            <Eyebrow>{fullBrand(settings)}</Eyebrow>
            <h1 className="mt-2 text-4xl font-extrabold tracking-tight md:text-5xl">
              {settings.tagline || "Caravanes étudiantes"}
            </h1>
            <p className="mt-3 max-w-prose text-muted-foreground">{SLOGAN}</p>
            <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-1.5 text-sm font-semibold">
              <li className="flex items-center gap-1.5">
                <School aria-hidden className="size-4 text-orange-700" /> Embarquement à
                l&apos;université
              </li>
              <li className="flex items-center gap-1.5">
                <Luggage aria-hidden className="size-4 text-orange-700" /> Bagages gratuits
              </li>
              <li className="flex items-center gap-1.5">
                <BusFront aria-hidden className="size-4 text-orange-700" /> Bus climatisés
              </li>
            </ul>
            <div className="mt-6 flex flex-wrap gap-3">
              <ButtonLink href="#voyages" size="lg">
                Réserver ma place
              </ButtonLink>
              <ButtonLink href="/guide" variant="outline" size="lg">
                Comment réserver ?
              </ButtonLink>
              <ButtonLink href="/informations" variant="outline" size="lg">
                Nous contacter
              </ButtonLink>
            </div>
          </div>
          <Image
            src="/brand/bus.webp"
            alt="Autocar de la caravane"
            width={444}
            height={301}
            className="h-auto w-full max-w-md drop-shadow-xl"
            priority
          />
        </div>
        <Waves className="absolute inset-x-0 bottom-0 h-16 w-full md:h-[30%]" />
      </section>

      <section id="voyages" className="scroll-mt-4 space-y-4">
        <SectionTitle>Caravanes disponibles</SectionTitle>
        <Suspense fallback={<TripsSkeleton />}>
          <OpenTrips gatheringHours={settings.gathering_hours} />
        </Suspense>
      </section>

      <Card className="grid gap-4 md:grid-cols-[1fr_auto] md:items-center">
        <div>
          <Eyebrow>Première réservation ?</Eyebrow>
          <SectionTitle className="mt-1">Apprenez en deux minutes, sans payer</SectionTitle>
          <p className="mt-1 text-muted-foreground">
            Le guide explique chaque étape ; l&apos;entraînement vous fait réserver avec des
            voyageurs fictifs.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <ButtonLink href="/guide" variant="outline">
            Comment ça marche ?
          </ButtonLink>
          <ButtonLink href="/entrainement" variant="outline">
            S&apos;entraîner
          </ButtonLink>
          <ButtonLink href="/mes-billets" variant="navy">
            Mes billets
          </ButtonLink>
        </div>
      </Card>
    </div>
  );
}

async function OpenTrips({ gatheringHours }: { gatheringHours: number }) {
  const trips = await getOpenTrips();
  if (trips.length === 0) {
    return (
      <Card className="flex flex-col items-center gap-3 py-10 text-center">
        <BusFront aria-hidden className="size-10 text-sky-700" />
        <p className="font-semibold">Aucun départ ouvert pour le moment.</p>
        <p className="text-muted-foreground">
          Les prochaines caravanes seront annoncées ici et dans le groupe WhatsApp.
        </p>
        <ButtonLink href="/informations" variant="outline">
          Nous contacter
        </ButtonLink>
      </Card>
    );
  }
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {trips.map((t) => (
        <TripCard key={t.id} trip={t} gatheringHours={gatheringHours} />
      ))}
    </div>
  );
}

function TripsSkeleton() {
  return (
    <div className="grid gap-4 md:grid-cols-2" aria-busy="true" aria-label="Chargement des départs">
      {[0, 1].map((i) => (
        <div
          key={i}
          className="h-72 animate-pulse rounded-[18px] border border-[#d6e4ef] bg-white/70"
        />
      ))}
    </div>
  );
}
