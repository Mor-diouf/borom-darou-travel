import { Link } from "react-router";

import { Button, ButtonLink } from "@/components/ui/button";
import { Perforation } from "@/components/ui/card";
import { formatMoneyShort } from "@/lib/domain/money";
import type { PublicTrip } from "@/lib/domain/public-types";

import { TripBand, TripFacts, TripRoute } from "./trip-parts";

/**
 * Un départ, présenté comme un billet : la date et le trajet en haut, le tarif et
 * le bouton sur le talon.
 */
export function TripCard({ trip }: { trip: PublicTrip }) {
  return (
    <article className="relative flex flex-col overflow-hidden rounded-[20px] bg-white shadow-card">
      <TripBand trip={trip} />
      <div className="space-y-4 px-5 pt-5 pb-1">
        {/* Le trajet complet est déjà dans le titre du groupe (Universite.tsx). */}
        <h3>
          <TripRoute
            trip={trip}
            via={false}
            className="text-xl tracking-tight max-[359px]:text-lg"
          />
        </h3>
        <TripFacts trip={trip} />
      </div>
      <Perforation />
      <div className="mt-auto flex items-end justify-between gap-3 px-5 pb-5">
        <div className="min-w-0">
          {trip.min_fare !== null && (
            <p className="leading-tight">
              <span className="text-sm text-muted-foreground">dès </span>
              <span className="text-xl font-extrabold tracking-tight whitespace-nowrap">
                {formatMoneyShort(trip.min_fare)}
              </span>
            </p>
          )}
          <Link
            to={`/voyages/${trip.id}`}
            className="-mb-1 inline-flex min-h-8 items-center text-sm font-semibold text-sky-700 underline underline-offset-4 hover:text-navy-900"
          >
            Arrêts et tarifs
          </Link>
        </div>
        {trip.free_seats === 0 ? (
          <Button disabled>Complet</Button>
        ) : (
          <ButtonLink to={`/reserver/${trip.id}`} className="min-w-32">
            Réserver
          </ButtonLink>
        )}
      </div>
    </article>
  );
}
