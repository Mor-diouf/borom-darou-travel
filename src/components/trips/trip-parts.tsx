import { Bus, BusFront, CalendarClock, CalendarDays, Clock, MapPin } from "lucide-react";
import type { ReactNode } from "react";

import { gatheringAt } from "@/lib/domain/deadlines";
import { formatMoneyShort } from "@/lib/domain/money";
import type { PublicBoardingPoint, PublicTrip, PublicTripDetail } from "@/lib/domain/public-types";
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

/** Trajet complet d'un bus ; les villes du milieu sont écrites dessous. */
export function TripRoute({
  trip,
  via = true,
  className,
}: {
  trip: Pick<PublicTrip, "cities">;
  via?: boolean;
  className?: string;
}) {
  const milieu = trip.cities.slice(1, -1);
  return (
    <span className="block">
      <RouteLine from={trip.cities[0]!} to={trip.cities.at(-1)!} className={className} />
      {via && milieu.length > 0 && (
        <span className="mt-1 block text-center text-[15px] font-medium tracking-normal text-muted-foreground">
          par {milieu.join(" et ")}
        </span>
      )}
    </span>
  );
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

/** Rassemblement, embarquement, départ et fin des inscriptions. */
export function Schedule({
  trip,
  gatheringHours,
}: {
  trip: PublicTripDetail;
  gatheringHours: number;
}) {
  const depart = new Date(trip.departure_at);
  // Au retour, tout le monde monte au même endroit : le rendez-vous de l'université.
  const rendezVous = trip.boarding_points.filter((b) => b.stop_id === null).map((b) => b.name);
  const lignes = [
    {
      icon: Clock,
      label: "Rassemblement",
      value: formatLongDateTime(gatheringAt(depart, gatheringHours)),
    },
    {
      icon: MapPin,
      label: rendezVous.length > 0 ? "Embarquement" : "Premier embarquement",
      value: [formatClock(trip.boarding_time), ...rendezVous].join(" · "),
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
 * Ligne du bus, arrêt par arrêt, avec les points et les tarifs. À l'aller, chaque
 * arrêt est un lieu de montée ; au retour, c'est une destination.
 */
export function StopsLine({ trip }: { trip: PublicTripDetail }) {
  const aller = trip.direction === "to_campus";
  const campus = {
    id: "campus",
    nom: trip.university.name,
    points: [] as PublicBoardingPoint[],
    fare: null,
  };
  const arrets = trip.stops.map((s) => ({
    id: s.id,
    nom: s.name,
    // Un point unique au nom de l'arrêt n'apprend rien : on ne le répète pas.
    points: trip.boarding_points.filter((b) => b.stop_id === s.id && b.name !== s.name),
    fare: s.fare,
  }));
  const lignes = aller ? [...arrets, campus] : [campus, ...arrets];
  return (
    <ol>
      {lignes.map((l, i) => {
        const bout = i === 0 || i === lignes.length - 1;
        return (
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
                  bout ? "size-4 border-4 border-orange-450 bg-white" : "size-2.5 bg-sky-500",
                )}
              />
            </span>
            <span
              className={cn(
                "flex min-h-11 flex-1 items-center justify-between gap-3 py-1.5",
                i < lignes.length - 1 && "border-b border-[#e6eef6]",
              )}
            >
              <span className="min-w-0 leading-snug">
                <span className={bout ? "font-bold" : "font-medium"}>{l.nom}</span>
                {l.points.length > 0 && (
                  <span className="block text-sm text-muted-foreground">
                    {l.points
                      .map((p) =>
                        p.fare === null || p.fare === l.fare
                          ? p.name
                          : `${p.name} (${formatMoneyShort(p.fare)})`,
                      )
                      .join(" · ")}
                  </span>
                )}
              </span>
              {l.fare === null ? (
                <span className="text-sm text-muted-foreground">
                  {aller ? "Arrivée" : "Départ"}
                </span>
              ) : (
                <span className="font-bold whitespace-nowrap tabular-nums">
                  {formatMoneyShort(l.fare)}
                </span>
              )}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
