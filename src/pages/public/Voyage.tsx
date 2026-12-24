import { MapPin, MapPinned } from "lucide-react";

import { ShareTrip } from "@/components/trips/share-trip";
import { TripGate } from "@/components/trips/trip-gate";
import { Schedule, StopsLine, TripBand, TripFacts, TripRoute } from "@/components/trips/trip-parts";
import { Button, ButtonAnchor, ButtonLink } from "@/components/ui/button";
import { Card, SectionTitle } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";
import { StickyBar } from "@/components/ui/sticky-bar";
import { usePageTitle } from "@/hooks/usePageTitle";
import { useSettings } from "@/hooks/useSettings";
import { formatMoney, formatMoneyShort } from "@/lib/domain/money";
import { fullBrand, terminusOf, type PublicTripDetail } from "@/lib/domain/public-types";
import { formatClock, formatLongDateTime } from "@/lib/domain/time";
import { env } from "@/lib/env";

/** Fiche d'un départ : horaires, arrêts, tarifs, points d'embarquement, partage. */
export function Voyage() {
  return <TripGate>{(trip) => <Fiche trip={trip} />}</TripGate>;
}

function Fiche({ trip }: { trip: PublicTripDetail }) {
  const settings = useSettings();
  const trajet = `${trip.origin} → ${terminusOf(trip.origin)}`;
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
              className="text-[clamp(1.25rem,6vw,1.5rem)] tracking-tight md:text-4xl"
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
          <SectionTitle>
            {trip.origin === "Dakar" ? "Lieux de montée et tarifs" : "Arrêts et tarifs"}
          </SectionTitle>
          <StopsLine trip={trip} />
          <p className="rounded-xl bg-sky-50 p-3.5 text-[15px] leading-snug">
            Vous payez <strong>{formatMoney(settings.deposit_amount)}</strong> par passager pour
            réserver. Le reste se paie le jour du départ auprès de l&apos;organisateur.
          </p>
        </Card>
        <div className="space-y-4 md:space-y-5">
          <Card className="space-y-4">
            <SectionTitle>Horaires</SectionTitle>
            <Schedule trip={trip} gatheringHours={settings.gathering_hours} />
          </Card>
          <Card className="space-y-4">
            <SectionTitle>Embarquement</SectionTitle>
            <BoardingPoints trip={trip} />
            {trip.origin === "Ziguinchor" && settings.meeting_point_maps_url && (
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

/** Depuis Ziguinchor : un lieu de départ. Depuis Dakar : un ou plusieurs points par arrêt. */
function BoardingPoints({ trip }: { trip: PublicTripDetail }) {
  const lieux: { nom: string; points?: string[] }[] =
    trip.origin === "Ziguinchor"
      ? trip.boarding_points.filter((b) => b.stop_id === null).map((b) => ({ nom: b.name }))
      : trip.stops
          .map((s) => ({
            nom: s.name,
            points: trip.boarding_points.filter((b) => b.stop_id === s.id).map((b) => b.name),
          }))
          .filter((l) => l.points.length > 0);
  return (
    <div className="space-y-3">
      <p>
        {trip.origin === "Dakar" ? "Premier embarquement" : "Embarquement"} à{" "}
        <strong>{formatClock(trip.boarding_time)}</strong>
      </p>
      <ul className="space-y-2.5">
        {(lieux.length > 0 ? lieux : [{ nom: "Lieu à préciser" }]).map((lieu) => (
          <li key={lieu.nom} className="flex items-start gap-2.5 leading-snug">
            <MapPin aria-hidden className="mt-0.5 size-5 shrink-0 text-orange-700" />
            <span>
              <strong className="font-semibold">{lieu.nom}</strong>
              {lieu.points && (
                <span className="block text-[15px] text-muted-foreground">
                  {lieu.points.join(" · ")}
                </span>
              )}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
