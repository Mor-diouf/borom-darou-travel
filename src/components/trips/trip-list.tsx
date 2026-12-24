import { BusFront } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";
import { useTrips } from "@/hooks/useTrips";
import type { Origin } from "@/lib/domain/types";
import { cn } from "@/lib/utils";

import { TripCard } from "./trip-card";

/** Liste des départs ouverts, relue toutes les 30 secondes. */
export function TripList() {
  const { data: trips, error, isPaused, refetch } = useTrips();
  const [sens, setSens] = useState<Origin | null>(null);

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

  // Le filtre n'apparaît que s'il y a des départs dans les deux sens.
  const filtrable = new Set(trips.map((t) => t.origin)).size > 1;
  const visibles = filtrable && sens ? trips.filter((t) => t.origin === sens) : trips;
  return (
    <div className="space-y-4">
      {filtrable && <Sens choix={sens} onChange={setSens} />}
      <div className="grid gap-4 md:grid-cols-2 md:gap-5">
        {visibles.map((t) => (
          <TripCard key={t.id} trip={t} />
        ))}
      </div>
    </div>
  );
}

/** Choix du sens : tous, depuis Ziguinchor, depuis Dakar. */
function Sens({ choix, onChange }: { choix: Origin | null; onChange: (s: Origin | null) => void }) {
  const options = [
    { sens: null, label: "Tous" },
    { sens: "Ziguinchor", label: "De Ziguinchor" },
    { sens: "Dakar", label: "De Dakar" },
  ] as const;
  return (
    <div
      role="group"
      aria-label="Sens du voyage"
      className="flex gap-1 rounded-2xl bg-white p-1 shadow-card md:w-fit"
    >
      {options.map((o) => (
        <button
          key={o.label}
          type="button"
          aria-pressed={choix === o.sens}
          onClick={() => onChange(o.sens)}
          className={cn(
            "min-h-11 grow rounded-xl px-2.5 text-sm font-bold whitespace-nowrap transition-colors md:px-5",
            choix === o.sens ? "bg-navy-900 text-white" : "text-navy-900 hover:bg-sky-50",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Billets vides pendant le premier chargement. */
function TripsSkeleton() {
  return (
    <div
      className="grid gap-4 md:grid-cols-2 md:gap-5"
      role="status"
      aria-label="Chargement des départs"
    >
      {[0, 1].map((i) => (
        <div key={i} className="h-64 overflow-hidden rounded-[20px] bg-white shadow-card">
          <div className="h-12 bg-navy-900/85" />
          <div className="animate-pulse space-y-5 p-5">
            <div className="h-6 rounded-lg bg-sky-100" />
            <div className="h-10 w-3/4 rounded-lg bg-sky-100" />
            <div className="ml-auto h-12 w-32 rounded-xl bg-orange-100" />
          </div>
        </div>
      ))}
    </div>
  );
}
