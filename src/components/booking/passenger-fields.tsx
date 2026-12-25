import { MapPin, X } from "lucide-react";
import type { ReactNode } from "react";

import { Card } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/field";
import { formatMoneyShort } from "@/lib/domain/money";
import type { PublicBoardingPoint, PublicTripDetail } from "@/lib/domain/public-types";
import {
  boardingPoints,
  dropoffPoints,
  fareOf,
  stopFares,
  withStop,
  type RowErrors,
  type WizardRow,
} from "@/lib/domain/wizard";

/** Fiche d'un passager. Le premier est toujours la personne qui réserve. */
export function PassengerFields({
  trip,
  index,
  row,
  errors,
  onChange,
  onRemove,
}: {
  trip: PublicTripDetail;
  index: number;
  row: WizardRow;
  /** Vide tant que l'étudiant n'a pas appuyé sur « Continuer ». */
  errors: RowErrors;
  onChange: (row: WizardRow) => void;
  onRemove?: () => void;
}) {
  const moi = index === 0;
  const aller = trip.direction === "to_campus";
  const arret = trip.stops.find((s) => s.id === row.stopId);
  const tarif = fareOf(trip, row);
  return (
    <Card
      role="group"
      aria-label={`Passager ${index + 1}`}
      className="grid gap-4 md:grid-cols-2 md:gap-x-5"
    >
      <div className="flex min-h-11 items-center gap-3 md:col-span-2">
        <span
          aria-hidden
          className="flex size-9 shrink-0 items-center justify-center rounded-full bg-navy-900 font-extrabold text-white"
        >
          {index + 1}
        </span>
        <h2 className="flex-1 leading-tight font-bold">
          {moi ? "Vos informations" : `Passager ${index + 1}`}
          {moi && (
            <span className="block text-sm font-normal text-muted-foreground">
              Vous êtes le premier passager.
            </span>
          )}
        </h2>
        {onRemove && (
          <button
            type="button"
            onClick={onRemove}
            aria-label={`Retirer le passager ${index + 1}`}
            className="-mr-2 flex size-11 items-center justify-center rounded-xl text-destructive hover:bg-error-soft"
          >
            <X aria-hidden className="size-5" />
          </button>
        )}
      </div>

      <Field label="Prénom et nom" error={errors.fullName}>
        <Input
          value={row.fullName}
          onChange={(e) => onChange({ ...row, fullName: e.target.value })}
          autoComplete={moi ? "name" : "off"}
          autoCapitalize="words"
          maxLength={90}
          aria-invalid={Boolean(errors.fullName)}
        />
      </Field>
      <Field
        label="Téléphone"
        hint={
          moi ? "Il vous servira à ouvrir « Mes billets »." : "Le même numéro que vous est accepté."
        }
        error={errors.phone}
      >
        <Input
          type="tel"
          inputMode="tel"
          value={row.phone}
          onChange={(e) => onChange({ ...row, phone: e.target.value })}
          autoComplete={moi ? "tel-national" : "off"}
          placeholder="77 123 45 67"
          maxLength={20}
          aria-invalid={Boolean(errors.phone)}
        />
      </Field>

      <Field
        label={aller ? "Mon lieu d'embarquement" : "Ma destination"}
        error={errors.stopId}
        className="md:col-start-1"
      >
        <Select
          value={row.stopId}
          onChange={(e) => onChange(withStop(trip, row, e.target.value))}
          aria-invalid={Boolean(errors.stopId)}
        >
          <option value="" disabled>
            Choisir
          </option>
          {trip.stops.map((s) => {
            const { min, max } = stopFares(trip, s);
            return (
              <option key={s.id} value={s.id}>
                {s.name} · {min < max && "dès "}
                {formatMoneyShort(min)}
              </option>
            );
          })}
        </Select>
      </Field>
      {arret && (
        <>
          <PointField
            label={aller ? `Point d'embarquement à ${arret.name}` : "Point d'embarquement"}
            points={boardingPoints(trip, arret.id)}
            stopFare={aller ? arret.fare : null}
            value={row.boardingPointId}
            error={errors.boardingPointId}
            onChange={(boardingPointId) => onChange({ ...row, boardingPointId })}
          />
          <PointField
            label={`Point de descente à ${arret.name}`}
            points={dropoffPoints(trip, arret.id)}
            stopFare={arret.fare}
            value={row.dropoffPointId}
            error={errors.dropoffPointId}
            onChange={(dropoffPointId) => onChange({ ...row, dropoffPointId })}
          />
          <dl className="space-y-1.5 border-t border-[#e6eef6] pt-3.5 md:col-span-2">
            {aller && <Ligne nom="Destination">{trip.cities.at(-1)}</Ligne>}
            <Ligne nom={moi ? "Votre tarif" : `Tarif du passager ${index + 1}`}>
              <span className="text-lg font-extrabold">{formatMoneyShort(tarif)}</span>
            </Ligne>
          </dl>
        </>
      )}
    </Card>
  );
}

/** Lieu précis d'un arrêt. Un seul lieu possible : rien à choisir, on l'indique. */
function PointField({
  label,
  points,
  stopFare,
  value,
  error,
  onChange,
}: {
  label: string;
  points: PublicBoardingPoint[];
  /** Tarif de l'arrêt, pour les points qui n'ont pas le leur ; null : sans tarif. */
  stopFare: number | null;
  value: string;
  error?: string;
  onChange: (id: string) => void;
}) {
  if (points.length === 0) return null;
  if (points.length === 1) {
    return (
      <p className="flex items-start gap-2 self-end rounded-xl bg-sky-50 px-3.5 py-3 text-[15px] leading-snug">
        <MapPin aria-hidden className="mt-px size-5 shrink-0 text-orange-700" />
        <span>
          {label} : <strong className="font-semibold">{points[0]!.name}</strong>
        </span>
      </p>
    );
  }
  return (
    <Field label={label} error={error}>
      <Select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={Boolean(error)}
      >
        <option value="" disabled>
          Choisir
        </option>
        {points.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
            {stopFare !== null && ` · ${formatMoneyShort(p.fare ?? stopFare)}`}
          </option>
        ))}
      </Select>
    </Field>
  );
}

function Ligne({ nom, children }: { nom: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-muted-foreground">{nom}</dt>
      <dd className="text-right font-bold whitespace-nowrap">{children}</dd>
    </div>
  );
}
