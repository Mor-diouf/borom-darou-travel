import { Bus, CalendarClock, Clock, Users } from "lucide-react";

import { gatheringAt } from "@/lib/domain/deadlines";
import { formatMoney } from "@/lib/domain/money";
import type { PublicStop, PublicTrip } from "@/lib/domain/public-types";
import { formatLongDateTime, formatTime, TIME_ZONE } from "@/lib/domain/time";
import { cn } from "@/lib/utils";

const jour = new Intl.DateTimeFormat("fr-FR", { timeZone: TIME_ZONE, day: "numeric" });
const mois = new Intl.DateTimeFormat("fr-FR", { timeZone: TIME_ZONE, month: "short" });
const semaine = new Intl.DateTimeFormat("fr-FR", { timeZone: TIME_ZONE, weekday: "short" });

/** Bloc calendrier : jour en gros, mois abrégé, heure. */
export function DateBlock({ iso }: { iso: string }) {
  const d = new Date(iso);
  return (
    <time
      dateTime={iso}
      className="flex w-18 shrink-0 flex-col items-center self-start overflow-hidden rounded-xl border border-[#d6e4ef] bg-sky-50 text-center leading-tight"
    >
      <span className="w-full bg-navy-900 py-1 text-xs font-bold text-white uppercase">
        {semaine.format(d)}
      </span>
      <span className="mt-1 text-3xl font-extrabold tabular-nums">{jour.format(d)}</span>
      <span className="text-xs font-semibold uppercase">{mois.format(d)}</span>
      <span className="mt-0.5 mb-1.5 text-xs font-bold whitespace-nowrap text-orange-700 tabular-nums">
        {formatTime(d)}
      </span>
    </time>
  );
}

/** Jauge de remplissage : places restantes en toutes lettres, jamais la couleur seule. */
export function SeatsGauge({ free, capacity }: { free: number; capacity: number }) {
  const pct = capacity > 0 ? Math.round(((capacity - free) / capacity) * 100) : 100;
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-sm font-semibold">
          <Users aria-hidden className="size-4 text-sky-700" />
          {free > 0 ? (
            <span>
              <strong className="text-base tabular-nums">{free}</strong>{" "}
              {free > 1 ? "places disponibles" : "place disponible"} sur {capacity}
            </span>
          ) : (
            <span>Aucune place disponible sur {capacity}</span>
          )}
        </p>
        {free === 0 ? (
          <span className="rounded-full bg-error-soft px-2.5 py-0.5 text-xs font-bold text-[#8f2b2b]">
            Complet
          </span>
        ) : free <= 5 ? (
          <span className="rounded-full bg-orange-100 px-2.5 py-0.5 text-xs font-bold text-orange-700">
            Dernières places
          </span>
        ) : null}
      </div>
      <div
        className="h-2.5 overflow-hidden rounded-full bg-sky-100"
        role="meter"
        aria-label="Remplissage du bus"
        aria-valuemin={0}
        aria-valuemax={capacity}
        aria-valuenow={capacity - free}
      >
        <div
          className={cn("h-full rounded-full", free === 0 ? "bg-destructive" : "bg-orange-450")}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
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
    <dl className="grid gap-3">
      {lignes.map(({ icon: Icon, label, value }) => (
        <div key={label} className="flex gap-3">
          <Icon aria-hidden className="mt-0.5 size-5 shrink-0 text-orange-700" />
          <div>
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className="font-semibold">{value}</dd>
          </div>
        </div>
      ))}
    </dl>
  );
}

/** Tarifs par arrêt, avec badge orange (DESIGN §3.4). */
export function FareTable({ stops }: { stops: PublicStop[] }) {
  return (
    <ul className="divide-y divide-[#e3ebf3] rounded-xl border border-[#d6e4ef]">
      {stops.map((s) => (
        <li key={s.id} className="flex min-h-11 items-center justify-between gap-3 px-3 py-2">
          <span className="font-medium">{s.name}</span>
          {s.fare > 0 ? (
            <span className="rounded-full bg-[#ffe8cc] px-2.5 py-0.5 text-sm font-bold whitespace-nowrap text-[#8a3700]">
              {formatMoney(s.fare)}
            </span>
          ) : (
            <span className="text-sm text-muted-foreground">Non desservi</span>
          )}
        </li>
      ))}
    </ul>
  );
}
