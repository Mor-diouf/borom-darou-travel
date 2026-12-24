import { CalendarClock, Clock, Hourglass, Users } from "lucide-react";

import { gatheringAt } from "@/lib/domain/deadlines";
import { formatMoney } from "@/lib/domain/money";
import type { PublicStop, PublicTrip } from "@/lib/domain/public-types";
import { formatLongDateTime, TIME_ZONE } from "@/lib/domain/time";
import { cn } from "@/lib/utils";

const jour = new Intl.DateTimeFormat("fr-FR", { timeZone: TIME_ZONE, day: "numeric" });
const mois = new Intl.DateTimeFormat("fr-FR", { timeZone: TIME_ZONE, month: "short" });
const semaine = new Intl.DateTimeFormat("fr-FR", { timeZone: TIME_ZONE, weekday: "short" });
const heure = new Intl.DateTimeFormat("fr-FR", {
  timeZone: TIME_ZONE,
  hour: "2-digit",
  minute: "2-digit",
});

/** Bloc calendrier : jour en gros, mois abrégé, heure. */
export function DateBlock({ iso }: { iso: string }) {
  const d = new Date(iso);
  return (
    <div className="flex w-16 shrink-0 flex-col items-center rounded-xl border border-[#d6e4ef] bg-sky-50 py-1.5 text-center leading-tight">
      <span className="text-xs font-semibold text-sky-700 uppercase">{semaine.format(d)}</span>
      <span className="text-2xl font-extrabold tabular-nums">{jour.format(d)}</span>
      <span className="text-xs font-semibold uppercase">{mois.format(d)}</span>
      <span className="mt-0.5 text-xs font-bold text-orange-700 tabular-nums">
        {heure.format(d).replace(":", " h ")}
      </span>
    </div>
  );
}

/** Jauge des places encore disponibles au paiement (ARCHITECTURE §9.1). */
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
              {free > 1 ? "places encore disponibles" : "place encore disponible"} au paiement sur{" "}
              {capacity}
            </span>
          ) : (
            <span>Aucune place disponible sur {capacity}</span>
          )}
        </p>
        {free === 0 ? (
          <span className="rounded-full bg-error-soft px-2.5 py-0.5 text-xs font-bold text-error">
            Complet · liste d&apos;attente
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
          className={cn("h-full rounded-full", free === 0 ? "bg-seat-paid" : "bg-orange-450")}
          style={{ width: `${pct}%` }}
        />
      </div>
      <p className="text-xs text-muted-foreground">
        Une place n&apos;est réservée qu&apos;après vérification de votre paiement.
      </p>
    </div>
  );
}

/** Échéances d'un voyage. */
export function Deadlines({ trip, gatheringHours }: { trip: PublicTrip; gatheringHours: number }) {
  const lignes = [
    {
      icon: Clock,
      label: "Rassemblement",
      value: formatLongDateTime(gatheringAt(new Date(trip.departure_at), gatheringHours)),
    },
    {
      icon: Hourglass,
      label: "Solde à régler avant",
      value: formatLongDateTime(trip.balance_deadline),
    },
    {
      icon: CalendarClock,
      label: "Fin des inscriptions",
      value: formatLongDateTime(trip.registration_closes_at),
    },
  ];
  return (
    <dl className="grid gap-2 text-sm">
      {lignes.map(({ icon: Icon, label, value }) => (
        <div key={label} className="flex gap-2">
          <Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-orange-700" />
          <div>
            <dt className="inline font-semibold">{label} · </dt>
            <dd className="inline">{value}</dd>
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
        <li key={s.id} className="flex items-center justify-between gap-3 px-3 py-2">
          <span>{s.name}</span>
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
