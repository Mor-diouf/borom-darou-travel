import { MapPinned } from "lucide-react";

import { ShareTrip } from "@/components/trips/share-trip";
import { TripGate } from "@/components/trips/trip-gate";
import { Schedule, StopsLine, TripBand, TripFacts, TripRoute } from "@/components/trips/trip-parts";
import { Button, ButtonAnchor, ButtonLink } from "@/components/ui/button";
import { Card, SectionTitle } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";
import { StickyBar } from "@/components/ui/sticky-bar";
import { usePageTitle } from "@/hooks/usePageTitle";
import { useSettings } from "@/hooks/useSettings";
import { formatMoneyShort } from "@/lib/domain/money";
import { fullBrand, routeLabel, type PublicTripDetail } from "@/lib/domain/public-types";
import { formatLongDateTime } from "@/lib/domain/time";
import { env } from "@/lib/env";

/** Fiche d'un départ : arrêts, points, tarifs, horaires, partage. */
export function Voyage() {
  return <TripGate>{(trip) => <Fiche trip={trip} />}</TripGate>;
}

function Fiche({ trip }: { trip: PublicTripDetail }) {
  const settings = useSettings();
  const trajet = routeLabel(trip.cities);
  const aller = trip.direction === "to_campus";
  usePageTitle(trajet);

  const reserver = !trip.is_open ? null : trip.free_seats === 0 ? (
    <Button size="lg" disabled>
      Complet
    </Button>
  ) : (
    <ButtonLink size="lg" to={`/reserver/${trip.id}`}>
      Réserver
    </ButtonLink>
  );

  return (
    <div className="space-y-4 md:space-y-5">
      <article className="overflow-hidden rounded-[20px] bg-white shadow-card">
        <TripBand trip={trip} />
        <div className="space-y-5 p-5 md:p-7">
          <h1>
            <TripRoute
              trip={trip}
              className="text-[clamp(1.1rem,5.6vw,1.5rem)] tracking-tight md:text-4xl"
            />
          </h1>
          <div className="flex items-center gap-10 border-t border-[#e6eef6] pt-4 md:pt-6">
            <TripFacts trip={trip} className="flex-1" />
            <div className="hidden md:block">{reserver}</div>
          </div>
          {!trip.is_open && (
            <Notice tone="warning" title="Inscriptions fermées">
              Ce départ n&apos;accepte plus de réservation. Consultez les autres caravanes sur
              l&apos;accueil.
            </Notice>
          )}
        </div>
      </article>

      <div className="grid items-start gap-4 md:grid-cols-2 md:gap-5">
        <Card className="space-y-3">
          <SectionTitle>{aller ? "Lieux d'embarquement" : "Destinations"} et tarifs</SectionTitle>
          <StopsLine trip={trip} />
          <p className="rounded-xl bg-sky-50 p-3.5 text-[15px] leading-snug">
            Vous payez le tarif complet par <strong>Wave</strong> en réservant. Rien d&apos;autre à
            payer le jour du départ.
          </p>
        </Card>
        <div className="space-y-4 md:space-y-5">
          <Card className="space-y-4">
            <SectionTitle>Horaires</SectionTitle>
            <Schedule trip={trip} gatheringHours={settings.gathering_hours} />
            {/* La carte des réglages est celle du rendez-vous de l'UASZ. */}
            {!aller && trip.university.id === "ziguinchor" && settings.meeting_point_maps_url && (
              <ButtonAnchor variant="outline" href={settings.meeting_point_maps_url} block>
                <MapPinned aria-hidden /> Voir sur la carte
              </ButtonAnchor>
            )}
          </Card>
          <Card className="space-y-4">
            <SectionTitle>Partager ce départ</SectionTitle>
            {/* Le trajet et la date sont dans le texte : l'aperçu WhatsApp est le même pour tous. */}
            <ShareTrip
              url={`${env.siteUrl}/voyages/${trip.id}`}
              text={`${fullBrand(settings)} · ${trajet} · ${formatLongDateTime(trip.departure_at)} · ${trip.bus_label}`}
            />
          </Card>
        </div>
      </div>

      {reserver && (
        <StickyBar
          info={
            trip.min_fare !== null && (
              <>
                <span className="block text-sm text-muted-foreground">à partir de</span>
                <span className="text-xl font-extrabold tracking-tight whitespace-nowrap">
                  {formatMoneyShort(trip.min_fare)}
                </span>
              </>
            )
          }
        >
          {reserver}
        </StickyBar>
      )}
    </div>
  );
}
