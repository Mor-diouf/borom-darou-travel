import { CircleCheck, Maximize2 } from "lucide-react";
import { useState } from "react";

import { RouteLine, TripBand } from "@/components/trips/trip-parts";
import { Perforation } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";
import { Sheet } from "@/components/ui/sheet";
import type { MyPassenger } from "@/lib/domain/booking-types";
import { ticketToken } from "@/lib/domain/codes";
import { formatPhone } from "@/lib/domain/identity";
import { formatMoneyShort } from "@/lib/domain/money";
import { formatClock, formatDay, formatTime } from "@/lib/domain/time";

import { QrCode } from "./qr-code";

/** Billet électronique d'un passager validé. Le talon porte le QR et le montant payé. */
export function Ticket({ passenger: p }: { passenger: MyPassenger }) {
  const [grand, setGrand] = useState(false);
  const aller = p.trip.direction === "to_campus";
  const jeton = ticketToken(p.id);
  const infos = [
    { label: "Embarquement", value: formatClock(p.trip.boarding_time) },
    { label: "Départ", value: formatTime(p.trip.departure_at) },
    { label: "Point d'embarquement", value: p.boarding_point, large: true },
    ...(p.dropoff_point
      ? [{ label: "Point de descente", value: p.dropoff_point, large: true }]
      : []),
    { label: "Téléphone", value: formatPhone(p.phone) },
  ];
  return (
    <article
      aria-label={`Billet de ${p.full_name}`}
      className="relative overflow-hidden rounded-[20px] bg-white shadow-card"
    >
      <TripBand trip={p.trip} />
      <div className="h-1 bg-orange-450" />
      <div className="space-y-4 px-5 pt-4 pb-1 md:px-6">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-muted-foreground">Passager</p>
            <h3 className="text-xl leading-tight font-extrabold tracking-tight wrap-anywhere">
              {p.full_name}
            </h3>
          </div>
          <span className="flex shrink-0 items-center gap-1 rounded-lg bg-success-soft px-2.5 py-1 text-sm font-bold text-success">
            <CircleCheck aria-hidden className="size-4" />
            {p.status === "boarded" ? "Embarqué" : p.remaining > 0 ? "Validé" : "Payé"}
          </span>
        </div>
        <p>
          <RouteLine
            from={aller ? p.stop : p.trip.cities[0]!}
            to={aller ? p.trip.cities.at(-1)! : p.stop}
            className="text-lg"
          />
        </p>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
          {infos.map(({ label, value, large }) => (
            <div key={label} className={large ? "col-span-2" : undefined}>
              <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
              <dd className="leading-tight font-bold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
        {p.trip.deleted && (
          <Notice tone="error">Ce voyage a été retiré. Contactez l&apos;organisateur.</Notice>
        )}
      </div>
      <Perforation />
      <div className="flex items-center gap-4 px-5 pb-5 md:px-6">
        <button
          type="button"
          onClick={() => setGrand(true)}
          aria-label="Agrandir le QR code"
          className="relative shrink-0 rounded-xl border border-[#d6e4ef] p-1.5"
        >
          <QrCode text={jeton} className="size-28" />
          <span className="absolute -right-2 -bottom-2 flex size-8 items-center justify-center rounded-full bg-orange-450">
            <Maximize2 aria-hidden className="size-4" />
          </span>
        </button>
        <div className="min-w-0 flex-1 leading-tight">
          <p className="text-sm text-muted-foreground">Payé</p>
          <p className="mt-1 text-2xl font-extrabold tracking-tight whitespace-nowrap">
            {formatMoneyShort(p.paid_amount)}
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            {/* Après un acompte, ou si le tarif a changé depuis (autre arrêt, autre bus) */}
            {p.remaining > 0
              ? `Reste à payer à l'organisateur le jour du départ : ${formatMoneyShort(p.remaining)}`
              : "Rien d'autre à payer le jour du départ."}
          </p>
        </div>
      </div>

      <Sheet open={grand} onClose={() => setGrand(false)} title="À présenter à l'embarquement">
        <div className="flex flex-col items-center gap-3 text-center">
          <QrCode text={jeton} className="h-auto w-full max-w-80" />
          <p className="text-xl leading-tight font-extrabold">{p.full_name}</p>
          <p className="leading-snug text-muted-foreground">
            {p.trip.bus_label} · {formatDay(p.trip.departure_at)} à{" "}
            {formatTime(p.trip.departure_at)}
          </p>
        </div>
      </Sheet>
    </article>
  );
}
