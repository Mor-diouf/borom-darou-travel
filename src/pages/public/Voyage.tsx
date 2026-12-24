import { ArrowRight, MapPin } from "lucide-react";
import { useParams } from "react-router";

import { ShareTrip } from "@/components/trips/share-trip";
import { DateBlock, FareTable, Schedule, SeatsGauge } from "@/components/trips/trip-parts";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card, SectionTitle } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";
import { usePageTitle } from "@/hooks/usePageTitle";
import { useSettings } from "@/hooks/useSettings";
import { useTrip } from "@/hooks/useTrips";
import { formatMoney } from "@/lib/domain/money";
import { fullBrand, terminusOf, type PublicTripDetail } from "@/lib/domain/public-types";
import { formatClock, formatLongDateTime } from "@/lib/domain/time";
import { env } from "@/lib/env";

import { NotFound } from "../NotFound";

/** Fiche d'un départ : arrêts, tarifs, points d'embarquement, partage. */
export function Voyage() {
  const { ref = "" } = useParams();
  const { data: trip, error, isPaused, refetch } = useTrip(ref);
  usePageTitle(trip ? `${trip.origin} → ${terminusOf(trip.origin)}` : "Détail du voyage");

  if (trip) return <Fiche trip={trip} />;
  if (trip === null) {
    return <NotFound title="Voyage introuvable" text="Ce départ a été retiré ou n'existe pas." />;
  }
  if (error || isPaused) {
    return (
      <Notice tone="warning" title="Ce voyage ne se charge pas" role="alert">
        <p>{error?.message ?? "Vous êtes hors connexion."}</p>
        <Button variant="outline" size="sm" className="mt-2" onClick={() => void refetch()}>
          Réessayer
        </Button>
      </Notice>
    );
  }
  return (
    <div
      role="status"
      aria-label="Chargement du voyage"
      className="h-96 animate-pulse rounded-[18px] border border-[#d6e4ef] bg-white/70"
    />
  );
}

function Fiche({ trip }: { trip: PublicTripDetail }) {
  const settings = useSettings();
  const trajet = `${trip.origin} → ${terminusOf(trip.origin)}`;
  const date = formatLongDateTime(trip.departure_at);
  return (
    <div className="space-y-5">
      <Card className="space-y-5">
        <div className="flex gap-4">
          <DateBlock iso={trip.departure_at} />
          <div className="min-w-0 space-y-1.5">
            <span className="inline-block rounded-full bg-navy-900 px-2.5 py-0.5 text-xs font-bold text-white">
              {trip.bus_label}
            </span>
            <h1 className="flex flex-wrap items-center gap-x-2 text-2xl font-extrabold tracking-tight md:text-3xl">
              {trip.origin} <ArrowRight aria-label="vers" className="size-6 text-orange-700" />{" "}
              {terminusOf(trip.origin)}
            </h1>
            <p className="text-muted-foreground">{date}</p>
          </div>
        </div>
        <SeatsGauge free={trip.free_seats} capacity={trip.capacity} />
        {!trip.is_open ? (
          <Notice tone="warning" title="Inscriptions fermées">
            Ce départ n&apos;accepte plus de réservation. Consultez les autres caravanes sur
            l&apos;accueil.
          </Notice>
        ) : trip.free_seats === 0 ? (
          <Button size="lg" block disabled className="sm:w-auto">
            Complet
          </Button>
        ) : (
          <ButtonLink to={`/reserver/${trip.id}`} size="lg" block className="sm:w-auto">
            Réserver ce départ
          </ButtonLink>
        )}
      </Card>

      <div className="grid gap-5 md:grid-cols-2">
        <Card className="space-y-4">
          <SectionTitle>
            {trip.origin === "Dakar" ? "Lieux de montée" : "Destinations"} et tarifs
          </SectionTitle>
          <FareTable stops={trip.stops} />
          <p className="text-sm text-muted-foreground">
            Vous payez {formatMoney(settings.deposit_amount)} par passager pour réserver. Le reste
            est payé le jour du départ auprès de l&apos;organisateur.
          </p>
        </Card>
        <div className="space-y-5">
          <Card className="space-y-4">
            <SectionTitle>Horaires</SectionTitle>
            <Schedule trip={trip} gatheringHours={settings.gathering_hours} />
          </Card>
          <Card className="space-y-4">
            <SectionTitle>Embarquement</SectionTitle>
            <BoardingPoints trip={trip} />
          </Card>
        </div>
      </div>

      <Card className="space-y-3">
        <SectionTitle>Partager ce départ</SectionTitle>
        {/* Le trajet et la date sont dans le texte : l'aperçu WhatsApp est le même pour tous. */}
        <ShareTrip
          url={`${env.siteUrl}/voyages/${trip.id}`}
          text={`${fullBrand(settings)} · ${trajet} · ${date} · ${trip.bus_label}`}
        />
      </Card>
    </div>
  );
}

/** Depuis Ziguinchor : un lieu de départ. Depuis Dakar : un ou plusieurs points par arrêt. */
function BoardingPoints({ trip }: { trip: PublicTripDetail }) {
  const lieux =
    trip.origin === "Ziguinchor"
      ? trip.boarding_points.filter((b) => b.stop_id === null).map((b) => b.name)
      : trip.stops
          .filter((s) => s.fare > 0)
          .map((s) => {
            const points = trip.boarding_points.filter((b) => b.stop_id === s.id);
            return points.length > 0
              ? `${s.name} : ${points.map((p) => p.name).join(" · ")}`
              : s.name;
          });
  return (
    <div className="space-y-2">
      <p>
        {trip.origin === "Dakar" ? "Premier embarquement" : "Embarquement"} à{" "}
        <strong>{formatClock(trip.boarding_time)}</strong>
      </p>
      <ul className="space-y-1.5">
        {(lieux.length > 0 ? lieux : ["Lieu à préciser"]).map((lieu) => (
          <li key={lieu} className="flex items-start gap-2">
            <MapPin aria-hidden className="mt-1 size-4 shrink-0 text-orange-700" />
            <span>{lieu}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
