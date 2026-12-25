import type { ReactNode } from "react";
import { useParams } from "react-router";

import { Loaded } from "@/components/ui/loaded";
import { useTrip } from "@/hooks/useTrips";
import type { PublicTripDetail } from "@/lib/domain/public-types";
import { NotFound } from "@/pages/NotFound";

/** Lit le départ indiqué dans l'adresse (« :ref »), puis affiche la page. */
export function TripGate({ children }: { children: (trip: PublicTripDetail) => ReactNode }) {
  const { ref = "" } = useParams();
  return (
    <Loaded query={useTrip(ref)}>
      {(trip) =>
        trip ? (
          children(trip)
        ) : (
          <NotFound title="Voyage introuvable" text="Ce départ a été retiré ou n'existe pas." />
        )
      }
    </Loaded>
  );
}
