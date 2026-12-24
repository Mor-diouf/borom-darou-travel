import { ArrowRight, MapPin } from "lucide-react";

import { ButtonLink } from "@/components/ui/button";
import { formatMoneyShort } from "@/lib/domain/money";
import { terminusOf, type PublicTrip } from "@/lib/domain/public-types";
import { formatClock } from "@/lib/domain/time";

import { DateBlock, Deadlines, SeatsGauge } from "./trip-parts";

/**
 * Carte d'un départ (DESIGN §3.3), par ordre de lecture : trajet, date,
 * places, embarquement, tarif, échéances repliées, un bouton principal.
 */
export function TripCard({ trip, gatheringHours }: { trip: PublicTrip; gatheringHours: number }) {
  const complet = trip.free_seats === 0;
  return (
    <article className="animate-rise space-y-4 rounded-[18px] border border-[#d6e4ef] bg-white p-5 shadow-sm">
      <div className="flex gap-4">
        <DateBlock iso={trip.departure_at} />
        <div className="min-w-0 flex-1 space-y-1">
          <span className="inline-block rounded-full bg-navy-900 px-2.5 py-0.5 text-xs font-bold text-white">
            {trip.bus_label}
          </span>
          <h3 className="flex flex-wrap items-center gap-x-2 text-xl font-extrabold tracking-tight">
            {trip.origin}
            <ArrowRight aria-label="vers" className="size-5 text-orange-700" />
            {terminusOf(trip.origin)}
          </h3>
          <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <MapPin aria-hidden className="size-4 text-orange-700" />
            {trip.origin === "Dakar" ? "Premier embarquement" : "Embarquement"} à{" "}
            {formatClock(trip.boarding_time)}
          </p>
          {trip.min_fare !== null && (
            <p className="text-sm">
              Tarifs dès{" "}
              <span className="rounded-full bg-[#ffe8cc] px-2 py-0.5 font-bold text-[#8a3700]">
                {formatMoneyShort(trip.min_fare)}
              </span>
            </p>
          )}
        </div>
      </div>

      <SeatsGauge free={trip.free_seats} capacity={trip.capacity} />

      <details className="group rounded-xl bg-sky-50 px-3 py-2">
        <summary className="min-h-9 cursor-pointer py-1 font-semibold text-sky-700">
          Échéances
        </summary>
        <div className="pt-2 pb-1">
          <Deadlines trip={trip} gatheringHours={gatheringHours} />
        </div>
      </details>

      <div className="grid gap-2 sm:grid-cols-2">
        <ButtonLink href={`/reserver/${trip.id}`} block prefetch={false}>
          {complet ? "Rejoindre la liste d'attente" : "Choisir ce bus"}
        </ButtonLink>
        <ButtonLink href={`/voyages/${trip.id}`} variant="outline" block prefetch={false}>
          Tarifs et plan du bus
        </ButtonLink>
      </div>
    </article>
  );
}
