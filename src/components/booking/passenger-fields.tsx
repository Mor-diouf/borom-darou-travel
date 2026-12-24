import { MapPin, X } from "lucide-react";

import { Card } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/field";
import { formatMoneyShort } from "@/lib/domain/money";
import type { PublicTripDetail } from "@/lib/domain/public-types";
import { pointsForStop, withStop, type RowErrors, type WizardRow } from "@/lib/domain/wizard";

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
  const points = pointsForStop(trip, row.stopId);
  const depuisDakar = trip.origin === "Dakar";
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

      <Field label={depuisDakar ? "Lieu de montée" : "Arrêt de descente"} error={errors.stopId}>
        <Select
          value={row.stopId}
          onChange={(e) => onChange(withStop(trip, row, e.target.value))}
          aria-invalid={Boolean(errors.stopId)}
        >
          <option value="" disabled>
            Choisir
          </option>
          {trip.stops.map((s) => (
            <option key={s.id} value={s.id} disabled={s.fare <= 0}>
              {s.name} · {s.fare > 0 ? formatMoneyShort(s.fare) : "non desservi"}
            </option>
          ))}
        </Select>
      </Field>
      {points.length === 1 ? (
        // Un seul point possible : rien à choisir, on l'indique simplement.
        <p className="flex items-start gap-2 self-end rounded-xl bg-sky-50 px-3.5 py-3 text-[15px] leading-snug">
          <MapPin aria-hidden className="mt-px size-5 shrink-0 text-orange-700" />
          <span>
            Embarquement : <strong className="font-semibold">{points[0]!.name}</strong>
          </span>
        </p>
      ) : (
        points.length > 1 && (
          <Field label="Point d'embarquement" error={errors.boardingPointId}>
            <Select
              value={row.boardingPointId}
              onChange={(e) => onChange({ ...row, boardingPointId: e.target.value })}
              aria-invalid={Boolean(errors.boardingPointId)}
            >
              <option value="" disabled>
                Choisir
              </option>
              {points.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
        )
      )}
    </Card>
  );
}
