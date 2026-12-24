import { BusFront } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";
import { useTrips } from "@/hooks/useTrips";

import { TripCard } from "./trip-card";

/** Liste des départs ouverts, relue toutes les 30 secondes. */
export function TripList() {
  const { data: trips, error, isPaused, refetch } = useTrips();

  // Une relecture qui échoue ne fait pas disparaître la liste déjà affichée.
  if (!trips) {
    if (error || isPaused) {
      return (
        <Notice tone="warning" title="Les départs ne se chargent pas" role="alert">
          <p>{error?.message ?? "Vous êtes hors connexion."}</p>
          <Button variant="outline" size="sm" className="mt-2" onClick={() => void refetch()}>
            Réessayer
          </Button>
        </Notice>
      );
    }
    return <TripsSkeleton />;
  }

  if (trips.length === 0) {
    return (
      <Card className="flex flex-col items-center gap-2 py-10 text-center">
        <BusFront aria-hidden className="size-10 text-sky-700" />
        <p className="font-semibold">Aucun départ ouvert pour le moment.</p>
        <p className="text-muted-foreground">Les prochaines caravanes seront annoncées ici.</p>
      </Card>
    );
  }

  return (
    <div className="grid gap-4 md:grid-cols-2">
      {trips.map((t) => (
        <TripCard key={t.id} trip={t} />
      ))}
    </div>
  );
}

/** Cartes grises pendant le premier chargement. */
function TripsSkeleton() {
  return (
    <div className="grid gap-4 md:grid-cols-2" role="status" aria-label="Chargement des départs">
      {[0, 1].map((i) => (
        <div
          key={i}
          className="h-72 animate-pulse rounded-[18px] border border-[#d6e4ef] bg-white/70"
        />
      ))}
    </div>
  );
}
