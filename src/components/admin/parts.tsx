/** Petits éléments communs aux pages de l'administration. */
import type { UseQueryResult } from "@tanstack/react-query";
import { MessageCircle, Phone } from "lucide-react";
import type { ReactNode } from "react";

import { Button, ButtonAnchor } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";
import type { AdminTrip } from "@/lib/domain/admin-types";
import { TRIP_STATE, tripState } from "@/lib/domain/admin-view";
import { telUrl, whatsappUrl } from "@/lib/domain/identity";
import { cn } from "@/lib/utils";

/** Titre de la page (déjà dans l'en-tête sur un téléphone) et action principale. */
export function PageHead({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div
      className={cn(
        "flex flex-col gap-3 md:flex-row md:items-center md:justify-between",
        !children && "max-md:mb-0", // rien de visible sur un téléphone : pas d'espace vide
      )}
    >
      <h1 className="text-3xl font-extrabold tracking-tight max-md:sr-only">{title}</h1>
      {children}
    </div>
  );
}

/** Attente, panne, puis contenu. Une relecture ratée garde ce qui est déjà affiché. */
export function Loaded<T>({
  query,
  children,
}: {
  query: Pick<UseQueryResult<T>, "data" | "error" | "refetch">;
  children: (data: T) => ReactNode;
}) {
  if (query.data !== undefined) return children(query.data);
  if (query.error) {
    return (
      <Notice tone="warning" title="Chargement impossible" role="alert">
        <p>{query.error.message}</p>
        <Button variant="outline" size="sm" className="mt-2" onClick={() => void query.refetch()}>
          Réessayer
        </Button>
      </Notice>
    );
  }
  return (
    <div
      role="status"
      aria-label="Chargement"
      className="h-56 animate-pulse rounded-[20px] bg-white shadow-card"
    />
  );
}

export function Empty({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <Card className="flex flex-col items-center gap-3 py-10 text-center text-balance [&>svg]:size-10 [&>svg]:text-sky-700">
      {icon}
      {children}
    </Card>
  );
}

export function TripStatePill({ trip, now }: { trip: AdminTrip; now: Date }) {
  const { label, className } = TRIP_STATE[tripState(trip, now)];
  return (
    <span className={cn("rounded-full px-3 py-1 text-sm font-bold whitespace-nowrap", className)}>
      {label}
    </span>
  );
}

/** Occupation d'un bus : validés en marine, en attente en orange, chiffres en clair. */
export function SeatsMeter({ trip }: { trip: AdminTrip }) {
  const part = (n: number) => ({ width: `${Math.min(100, (n / trip.capacity) * 100)}%` });
  const legende = [
    { n: trip.confirmed, label: trip.confirmed > 1 ? "validés" : "validé", ton: "bg-navy-900" },
    { n: trip.pending, label: "en attente", ton: "bg-orange-450" },
    { n: trip.free_seats, label: trip.free_seats > 1 ? "libres" : "libre", ton: "bg-[#b9d9f2]" },
  ];
  return (
    <div className="space-y-2">
      <div
        aria-hidden
        className="flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-[#b9d9f2] *:h-full *:shrink-0"
      >
        {trip.confirmed > 0 && <span className="bg-navy-900" style={part(trip.confirmed)} />}
        {trip.pending > 0 && <span className="bg-orange-450" style={part(trip.pending)} />}
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {legende.map(({ n, label, ton }) => (
          <li key={ton} className="flex items-center gap-1.5 whitespace-nowrap">
            <span aria-hidden className={cn("size-2.5 rounded-full", ton)} />
            <strong className="tabular-nums">{n}</strong> {label}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Appeler un passager ou lui écrire. */
export function CallButtons({ phone, message }: { phone: string; message: string }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      <ButtonAnchor variant="navy" href={telUrl(phone)} className="px-3">
        <Phone aria-hidden /> Appeler
      </ButtonAnchor>
      <ButtonAnchor variant="whatsapp" href={whatsappUrl(phone, message)} className="px-3">
        <MessageCircle aria-hidden /> WhatsApp
      </ButtonAnchor>
    </div>
  );
}

/** Erreur d'une action, près de son bouton. */
export function ActionError({ error }: { error: Error | null }) {
  return error ? (
    <Notice tone="error" role="alert">
      {error.message}
    </Notice>
  ) : null;
}
