import { ArrowRight, MapPin } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { SeatPolicy } from "@/components/booking/seat-policy";
import { SeatMap } from "@/components/seats/seat-map";
import { ShareTrip } from "@/components/trips/share-trip";
import { DateBlock, Deadlines, FareTable, SeatsGauge } from "@/components/trips/trip-parts";
import { ButtonLink } from "@/components/ui/button";
import { Card, SectionTitle } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";
import { publicEnv } from "@/lib/env/public";
import { fullBrand, terminusOf, type PublicTripDetail } from "@/lib/domain/public-types";
import { formatClock, formatLongDateTime } from "@/lib/domain/time";
import { getPublicSettings, getTrip } from "@/lib/server/data/public";

export const metadata: Metadata = { title: "Détail du voyage" };

export default function VoyagePage({ params }: PageProps<"/voyages/[tripId]">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-[18px] bg-white/70" />}>
      {params.then(({ tripId }) => (
        <Voyage tripId={tripId} />
      ))}
    </Suspense>
  );
}

async function Voyage({ tripId }: { tripId: string }) {
  const [trip, settings] = await Promise.all([getTrip(tripId), getPublicSettings()]);
  if (!trip) notFound();
  const url = `${publicEnv().NEXT_PUBLIC_SITE_URL}/voyages/${trip.id}`;

  return (
    <div className="space-y-5">
      <Card className="space-y-4">
        <div className="flex gap-4">
          <DateBlock iso={trip.departure_at} />
          <div className="space-y-1">
            <span className="inline-block rounded-full bg-navy-900 px-2.5 py-0.5 text-xs font-bold text-white">
              {trip.bus_label}
            </span>
            <h1 className="flex flex-wrap items-center gap-x-2 text-2xl font-extrabold tracking-tight md:text-3xl">
              {trip.origin} <ArrowRight aria-label="vers" className="size-6 text-orange-700" />{" "}
              {terminusOf(trip.origin)}
            </h1>
            <p className="text-muted-foreground">
              Départ le {formatLongDateTime(trip.departure_at)}
            </p>
          </div>
        </div>
        <SeatsGauge free={trip.free_seats} capacity={trip.capacity} />
        {trip.is_open ? (
          <ButtonLink href={`/reserver/${trip.id}`} size="lg" block className="sm:w-auto">
            {trip.free_seats === 0 ? "Rejoindre la liste d'attente" : "Choisir ce bus"}
          </ButtonLink>
        ) : (
          <Notice tone="warning" title="Inscriptions fermées">
            Ce départ n&apos;accepte plus de réservation. Consultez les autres caravanes sur
            l&apos;accueil.
          </Notice>
        )}
      </Card>

      <div className="grid gap-5 md:grid-cols-2">
        <Card className="space-y-4">
          <SectionTitle>
            {trip.origin === "Dakar" ? "Lieux de montée" : "Destinations"} et tarifs
          </SectionTitle>
          <FareTable stops={trip.stops} />
          <BoardingPoints trip={trip} />
        </Card>
        <Card className="space-y-4">
          <SectionTitle>Échéances</SectionTitle>
          <Deadlines trip={trip} gatheringHours={settings.gathering_hours} />
          <SeatPolicy minutes={trip.payment_window_minutes} />
        </Card>
      </div>

      <Card className="space-y-4">
        <SectionTitle>Plan du bus</SectionTitle>
        <p className="text-sm text-muted-foreground">
          Aucun nom n&apos;est affiché. Une place « demandée » reste libre tant que le paiement
          n&apos;est pas vérifié.
        </p>
        <SeatMap seats={trip.seats} label={`Plan des sièges du ${trip.bus_label}`} />
      </Card>

      <Card className="space-y-3">
        <SectionTitle>Partager ce départ</SectionTitle>
        <ShareTrip
          url={url}
          text={`${fullBrand(settings)} · ${trip.origin} → ${terminusOf(trip.origin)} · ${trip.bus_label}`}
        />
      </Card>
    </div>
  );
}

function BoardingPoints({ trip }: { trip: PublicTripDetail }) {
  const depart = trip.boarding_points.filter((b) => b.stop_id === null);
  if (trip.origin === "Ziguinchor") {
    return (
      <p className="flex items-start gap-2 text-sm">
        <MapPin aria-hidden className="mt-0.5 size-4 shrink-0 text-orange-700" />
        <span>
          Embarquement à {formatClock(trip.boarding_time)} ·{" "}
          {depart.map((b) => b.name).join(" · ") || "lieu à préciser"}
        </span>
      </p>
    );
  }
  return (
    <div className="space-y-1 text-sm">
      <p className="font-semibold">
        Points de montée (premier embarquement à {formatClock(trip.boarding_time)})
      </p>
      <ul className="space-y-1">
        {trip.stops
          .filter((s) => s.fare > 0)
          .map((s) => {
            const points = trip.boarding_points.filter((b) => b.stop_id === s.id);
            return (
              <li key={s.id} className="flex items-start gap-2">
                <MapPin aria-hidden className="mt-0.5 size-4 shrink-0 text-orange-700" />
                <span>
                  {s.name}
                  {points.length > 0 && ` : ${points.map((b) => b.name).join(" · ")}`}
                </span>
              </li>
            );
          })}
      </ul>
    </div>
  );
}
