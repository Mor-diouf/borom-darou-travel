import type { ReactNode } from "react";
import { useParams } from "react-router";

import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { useTrip } from "@/hooks/useTrips";
import type { PublicTripDetail } from "@/lib/domain/public-types";
import { NotFound } from "@/pages/NotFound";

/**
 * Lit le départ indiqué dans l'adresse (« :ref »), puis affiche la page.
 * S'occupe de l'attente, de la panne de réseau et du voyage introuvable.
 */
export function TripGate({ children }: { children: (trip: PublicTripDetail) => ReactNode }) {
  const { ref = "" } = useParams();
  const { data: trip, error, isPaused, refetch } = useTrip(ref);

  if (trip) return children(trip);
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
      className="h-96 animate-pulse rounded-[20px] bg-white shadow-card"
    />
  );
}
