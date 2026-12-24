"use client";

import { CircleCheck } from "lucide-react";

import { useAutoRefresh } from "@/components/tickets/auto-refresh";
import { PayCountdown, useServerNow } from "@/components/tickets/clock";
import { CodeCard } from "@/components/tickets/code-card";
import { Button, ButtonLink } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { formatPhone } from "@/lib/domain/identity";
import { formatMoney } from "@/lib/domain/money";
import { terminusOf, type PublicTripDetail } from "@/lib/domain/public-types";
import { formatLongDateTime } from "@/lib/domain/time";
import type { PaymentMethod } from "@/lib/domain/types";
import { fareOf, type WizardRow } from "@/lib/domain/wizard";
import type { ReserveSuccess } from "@/lib/server/actions/public/reservation";

import { PaymentInstructions, type PaymentChannels } from "./payment-instructions";

/**
 * Étape 5 (ARCHITECTURE §9.1) : code confidentiel affiché une seule fois,
 * compte à rebours, places disponibles en direct, instructions de paiement.
 */
export function Confirmation({
  trip,
  rows,
  result,
  method,
  amount,
  channels,
  serverNow,
  createdAt,
  brand,
  practice,
  onRestart,
}: {
  trip: PublicTripDetail;
  rows: WizardRow[];
  result: ReserveSuccess;
  method: PaymentMethod;
  amount: number;
  channels: PaymentChannels;
  serverNow: number;
  createdAt: number;
  brand: string;
  practice: boolean;
  onRestart: () => void;
}) {
  const now = useServerNow(serverNow, 1000);
  const enCours =
    !result.waitlisted &&
    result.payUntil !== null &&
    (now === null || new Date(result.payUntil).getTime() > now.getTime());
  // Places disponibles en direct pendant le délai de paiement.
  useAutoRefresh(15_000, enCours && !practice);

  const recu = [
    practice ? `${brand} · SIMULATION, sans valeur` : brand,
    `Reçu de réservation · ${formatLongDateTime(createdAt)} (heure de Dakar)`,
    `Téléphone du réservataire : ${formatPhone(rows[0]?.phone ?? "")}`,
    `Code confidentiel : ${result.code}`,
    "Gardez ce document privé. Ce reçu ne garantit pas une place : seul un paiement vérifié la confirme.",
    "",
    `${trip.bus_label} · ${trip.origin} → ${terminusOf(trip.origin)} · départ le ${formatLongDateTime(trip.departure_at)}`,
    ...rows.map(
      (r) =>
        `- ${r.fullName} · ${trip.stops.find((s) => s.id === r.stopId)?.name ?? ""} · ${formatMoney(fareOf(trip, r.stopId))}${
          !result.waitlisted && r.requestedSeat
            ? ` · siège ${r.requestedSeat} demandé (non garanti)`
            : ""
        }`,
    ),
    result.waitlisted
      ? "Statut : liste d'attente (ne payez pas)."
      : `À payer maintenant : ${formatMoney(amount)}`,
  ];

  return (
    <section className="animate-rise space-y-5 rounded-[18px] border border-[#d6e4ef] bg-white p-5 shadow-sm md:p-6">
      <div className="flex items-start gap-3">
        <CircleCheck aria-hidden className="size-8 shrink-0 text-success" />
        <div>
          <h2 className="text-xl font-bold">
            {result.waitlisted
              ? "Inscription en liste d'attente enregistrée"
              : "Réservation enregistrée"}
          </h2>
          <p className="text-muted-foreground">
            {rows.length} passager{rows.length > 1 ? "s" : ""} · {trip.bus_label} ·{" "}
            {formatLongDateTime(trip.departure_at)}
          </p>
        </div>
      </div>

      <CodeCard
        code={result.code}
        receiptLines={recu}
        fileName={`Recu-reservation-${result.bookingId.slice(0, 8)}.txt`}
      />

      {result.waitlisted ? (
        <Notice tone="info" title="Ne payez pas maintenant">
          Vous êtes en liste d&apos;attente. Le responsable vous contactera si des places se
          libèrent. Suivez votre statut dans « Mes billets ».
        </Notice>
      ) : (
        <>
          {result.payUntil && (
            <PayCountdown
              until={result.payUntil}
              serverNow={serverNow}
              windowMinutes={trip.payment_window_minutes}
            />
          )}
          {enCours &&
            (trip.free_seats > 0 ? (
              <p className="text-center font-semibold" aria-live="polite">
                Places disponibles en ce moment :{" "}
                <span className="tabular-nums">{trip.free_seats}</span>
              </p>
            ) : (
              <Notice tone="error" role="alert" title="Le bus vient d'être complet">
                Ne payez pas maintenant ; contactez le responsable.
              </Notice>
            ))}
          {!enCours && (
            <Notice tone="error" title="Délai de paiement expiré">
              Si vous avez déjà payé, signalez la référence dans « Mes billets » sans refaire le
              transfert.
            </Notice>
          )}
          <PaymentInstructions
            method={method}
            amount={amount}
            channels={channels}
            practice={practice}
          />
          <Notice tone="orange" title="Après le paiement">
            Le responsable vérifie votre versement puis confirme votre place. Si votre statut ne
            change pas, ouvrez « Mes billets » et signalez la référence de la transaction. Ne payez
            jamais deux fois.
          </Notice>
        </>
      )}

      {practice ? (
        <div className="grid gap-2 sm:grid-cols-2">
          <Button variant="outline" size="lg" block onClick={onRestart}>
            Recommencer la simulation
          </Button>
          <ButtonLink href="/#voyages" size="lg" block>
            Réserver pour de vrai
          </ButtonLink>
        </div>
      ) : (
        <ButtonLink href="/mes-billets" variant="navy" size="lg" block>
          Voir mes billets
        </ButtonLink>
      )}
    </section>
  );
}
