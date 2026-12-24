import { Hourglass } from "lucide-react";

import { timeLeft } from "@/lib/domain/deadlines";
import { formatDay, formatTime, HOUR_MS } from "@/lib/domain/time";
import { cn } from "@/lib/utils";

/** « Place gardée jusqu'à 22 h 15 », avec une barre qui se vide et le temps restant. */
export function Deadline({
  until,
  now,
  hours,
  count,
}: {
  until: Date;
  now: Date;
  /** Durée totale (réglages), pour la barre. */
  hours: number;
  count: number;
}) {
  const reste = timeLeft(until, now);
  if (!reste) return null;
  const pct = Math.min(100, ((until.getTime() - now.getTime()) / (hours * HOUR_MS)) * 100);
  const presse = until.getTime() - now.getTime() < HOUR_MS;
  const memeJour = formatDay(until) === formatDay(now);
  return (
    <div className="space-y-2 rounded-xl bg-orange-100 p-3.5">
      <p className="flex items-start gap-2 leading-snug">
        <Hourglass aria-hidden className="size-5 shrink-0 text-orange-700" />
        <span>
          {count > 1 ? "Places gardées" : "Place gardée"} jusqu&apos;à{" "}
          <strong className="whitespace-nowrap">{formatTime(until)}</strong>
          {!memeJour && ` (${formatDay(until).toLowerCase()})`}
        </span>
      </p>
      <div aria-hidden className="h-2 overflow-hidden rounded-full bg-white">
        <div
          className={cn("h-full rounded-full", presse ? "bg-destructive" : "bg-orange-450")}
          style={{ width: `${pct}%` }}
        />
      </div>
      <p className={cn("text-sm", presse && "font-semibold text-destructive")}>
        Temps restant : <strong className="whitespace-nowrap">{reste}</strong>
      </p>
    </div>
  );
}
