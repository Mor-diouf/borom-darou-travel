import { Bus, BusFront, CalendarClock, CalendarDays, Clock } from "lucide-react";
import type { ReactNode } from "react";

import { gatheringAt } from "@/lib/domain/deadlines";
import { formatMoneyShort } from "@/lib/domain/money";
import { terminusOf, type PublicTrip, type PublicTripDetail } from "@/lib/domain/public-types";
import { formatClock, formatDay, formatLongDateTime, formatTime } from "@/lib/domain/time";
import { cn } from "@/lib/utils";

/** À partir de ce nombre de places, le nombre passe en orange : « Il en reste 3 ». */
const DERNIERES_PLACES = 5;

/** Bandeau marine en haut d'un billet : la date à gauche, le bus à droite. */
export function TripBand({
  trip,
  children,
}: {
  trip: Pick<PublicTrip, "departure_at" | "bus_label">;
  children?: ReactNode;
}) {
  return (
    <div className="flex min-h-12 items-center justify-between gap-3 bg-navy-900 px-5 py-2.5 text-white">
      <p className="flex items-center gap-2 leading-tight font-bold min-[360px]:shrink-0">
        <CalendarDays aria-hidden className="size-5 shrink-0 text-orange-400" />
        <time dateTime={trip.departure_at} className="min-[360px]:whitespace-nowrap">
          {formatDay(trip.departure_at)}
        </time>
      </p>
      {children ?? (
        <span className="min-w-0 rounded-lg bg-white/15 px-2.5 py-1 text-right text-sm leading-tight font-bold">
          {trip.bus_label}
        </span>
      )}
    </div>
  );
}

/** Trajet : départ, ligne pointillée avec le bus, arrivée. */
export function RouteLine({
  from,
  to,
  className,
}: {
  from: string;
  to: string;
  className?: string;
}) {
  const trait = <span className="flex-1 border-t-2 border-dotted border-orange-450" />;
  return (
    <span className={cn("flex items-center gap-2.5 leading-tight font-extrabold", className)}>
      <span className="min-w-0">{from}</span>
      <span className="sr-only"> vers </span>
      <span aria-hidden className="flex min-w-5 flex-1 items-center gap-1">
        <span className="size-2.5 shrink-0 rounded-full border-2 border-orange-450 max-[359px]:hidden" />
        {trait}
        <BusFront className="size-5 shrink-0 text-orange-700" />
        {trait}
        <span className="size-2.5 shrink-0 rounded-full bg-orange-450 max-[359px]:hidden" />
      </span>
      <span className="min-w-0 text-right">{to}</span>
    </span>
  );
}

/** Trajet complet d'un bus. */
export function TripRoute({
  trip,
  className,
}: {
  trip: Pick<PublicTrip, "origin">;
  className?: string;
}) {
  return <RouteLine from={trip.origin} to={terminusOf(trip.origin)} className={className} />;
}

/** Embarquement, départ et places : les trois chiffres qui font choisir un bus. */
export function TripFacts({ trip, className }: { trip: PublicTrip; className?: string }) {
  const n = trip.free_seats;
  const peu = n > 0 && n <= DERNIERES_PLACES;
  const cases = [
    { label: "Embarquement", value: formatClock(trip.boarding_time) },
    { label: "Départ", value: formatTime(trip.departure_at) },
    {
      label: n === 0 ? "Places" : peu ? "Il en reste" : n > 1 ? "Places libres" : "Place libre",
      value: n === 0 ? "Complet" : n,
      ton: n === 0 ? "text-destructive" : peu ? "text-orange-700" : undefined,
    },
  ];
  return (
    <dl className={cn("flex justify-between gap-2", className)}>
      {cases.map(({ label, value, ton }) => (
        <div key={label} className="last:text-right">
          <dt className={cn("text-xs font-medium text-muted-foreground", ton)}>{label}</dt>
          <dd className={cn("text-base font-extrabold tabular-nums min-[360px]:text-lg", ton)}>
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Rassemblement, départ et fin des inscriptions. */
export function Schedule({ trip, gatheringHours }: { trip: PublicTrip; gatheringHours: number }) {
  const depart = new Date(trip.departure_at);
  const lignes = [
    {
      icon: Clock,
      label: "Rassemblement",
      value: formatLongDateTime(gatheringAt(depart, gatheringHours)),
    },
    { icon: Bus, label: "Départ", value: formatLongDateTime(depart) },
    {
      icon: CalendarClock,
      label: "Fin des inscriptions",
      value: formatLongDateTime(trip.registration_closes_at),
    },
  ];
  return (
    <dl className="grid gap-3.5">
      {lignes.map(({ icon: Icon, label, value }) => (
        <div key={label} className="flex gap-3">
          <Icon aria-hidden className="mt-0.5 size-5 shrink-0 text-orange-700" />
          <div className="leading-snug">
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className="font-semibold">{value}</dd>
          </div>
        </div>
      ))}
    </dl>
  );
}

/**
 * Ligne du bus, arrêt par arrêt, avec les tarifs. Depuis Ziguinchor, chaque
 * arrêt est une destination ; depuis Dakar, c'est un lieu de montée.
 */
export function StopsLine({ trip }: { trip: Pick<PublicTripDetail, "origin" | "stops"> }) {
  const versDakar = trip.origin === "Ziguinchor";
  const bout = (nom: string, detail: string) => ({ id: nom, nom, detail, fare: null, bout: true });
  const arrets = trip.stops.map((s, i) => ({
    id: s.id,
    nom: s.name,
    detail: null,
    fare: s.fare,
    // Premier lieu de montée depuis Dakar, dernier arrêt depuis Ziguinchor
    bout: i === (versDakar ? trip.stops.length - 1 : 0),
  }));
  const lignes = versDakar
    ? [bout("Ziguinchor", "Départ"), ...arrets]
    : [...arrets, bout("Ziguinchor", "Arrivée")];
  return (
    <ol>
      {lignes.map((l, i) => (
        <li key={l.id} className="flex items-stretch gap-3">
          {/* Le trait de la ligne et son point */}
          <span aria-hidden className="relative flex w-4 shrink-0 items-center justify-center">
            <span
              className={cn(
                "absolute left-1/2 w-0.5 -translate-x-1/2 bg-sky-500/40",
                i === 0 ? "top-1/2" : "top-0",
                i === lignes.length - 1 ? "bottom-1/2" : "bottom-0",
              )}
            />
            <span
              className={cn(
                "relative rounded-full",
                l.bout ? "size-4 border-4 border-orange-450 bg-white" : "size-2.5 bg-sky-500",
              )}
            />
          </span>
          <span
            className={cn(
              "flex min-h-11 flex-1 items-center justify-between gap-3 py-1.5",
              i < lignes.length - 1 && "border-b border-[#e6eef6]",
            )}
          >
            <span className={l.bout ? "font-bold" : "font-medium"}>{l.nom}</span>
            {l.fare === null ? (
              <span className="text-sm text-muted-foreground">{l.detail}</span>
            ) : l.fare > 0 ? (
              <span className="font-bold whitespace-nowrap tabular-nums">
                {formatMoneyShort(l.fare)}
              </span>
            ) : (
              <span className="text-sm text-muted-foreground">Non desservi</span>
            )}
          </span>
        </li>
      ))}
    </ol>
  );
}
