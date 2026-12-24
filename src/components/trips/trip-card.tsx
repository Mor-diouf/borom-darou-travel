import { ArrowRight, MapPin } from "lucide-react";

import { Button, ButtonLink } from "@/components/ui/button";
import { formatMoneyShort } from "@/lib/domain/money";
import { terminusOf, type PublicTrip } from "@/lib/domain/public-types";
import { formatClock } from "@/lib/domain/time";

import { DateBlock, SeatsGauge } from "./trip-parts";

/**
 * Carte d'un départ (DESIGN §3.3), par ordre de lecture : trajet, date,
 * embarquement, tarif, places, un bouton principal.
 */
export function TripCard({ trip }: { trip: PublicTrip }) {
  const complet = trip.free_seats === 0;
  return (
    <article className="flex animate-rise flex-col gap-4 rounded-[18px] border border-[#d6e4ef] bg-white p-5 shadow-sm transition-shadow hover:shadow-md">
      <div className="flex gap-4">
        <DateBlock iso={trip.departure_at} />
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-start justify-between gap-2">
            <span className="rounded-full bg-navy-900 px-2.5 py-0.5 text-xs font-bold text-white">
              {trip.bus_label}
            </span>
            {trip.min_fare !== null && (
              <span className="rounded-full bg-[#ffe8cc] px-2.5 py-0.5 text-sm font-bold whitespace-nowrap text-[#8a3700]">
                dès {formatMoneyShort(trip.min_fare)}
              </span>
            )}
          </div>
          <h3 className="flex flex-wrap items-center gap-x-2 text-xl font-extrabold tracking-tight">
            {trip.origin}
            <ArrowRight aria-label="vers" className="size-5 text-orange-700" />
            {terminusOf(trip.origin)}
          </h3>
          <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <MapPin aria-hidden className="size-4 shrink-0 text-orange-700" />
            {trip.origin === "Dakar" ? "Premier embarquement" : "Embarquement"} à{" "}
            {formatClock(trip.boarding_time)}
          </p>
        </div>
      </div>

      <SeatsGauge free={trip.free_seats} capacity={trip.capacity} />

      <div className="mt-auto grid gap-2 sm:grid-cols-2">
        {complet ? (
          <Button block disabled>
            Complet
          </Button>
        ) : (
          <ButtonLink to={`/reserver/${trip.id}`} block>
            Réserver
          </ButtonLink>
        )}
        <ButtonLink to={`/voyages/${trip.id}`} variant="outline" block>
          Arrêts et tarifs
        </ButtonLink>
      </div>
    </article>
  );
}
