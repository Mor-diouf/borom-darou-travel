import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { Deadline } from "@/components/booking/deadline";
import { ContactButtons } from "@/components/info/contact-box";
import { TripBand, TripRoute } from "@/components/trips/trip-parts";
import { Button, ButtonLink } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { Sheet } from "@/components/ui/sheet";
import { StatusPill } from "@/components/ui/status-pill";
import { useSettings } from "@/hooks/useSettings";
import type { MyBooking, MyPassenger } from "@/lib/domain/booking-types";
import { bookingStatus, liveStatus, pendingPayment } from "@/lib/domain/booking-view";
import { formatMoneyShort } from "@/lib/domain/money";
import { terminusOf } from "@/lib/domain/public-types";
import type { StatusCode } from "@/lib/domain/status";
import { formatLongDateTime, formatTime } from "@/lib/domain/time";
import { passengerRpc } from "@/lib/rpc";
import { KEYS, read } from "@/lib/storage";

import { Ticket } from "./ticket";

/**
 * Une réservation dans « Mes billets » : un billet par passager validé, puis une
 * carte pour ceux qui attendent, ou dont la demande n'a pas abouti.
 */
export function BookingCard({ booking, now }: { booking: MyBooking; now: Date }) {
  const valides = booking.passengers.filter((p) => ["confirmed", "boarded"].includes(p.status));
  const autres = booking.passengers.filter((p) => !valides.includes(p));
  return (
    <div className="space-y-4">
      {valides.length > 0 && (
        <div className="grid gap-4 md:grid-cols-2 md:gap-5">
          {valides.map((p) => (
            <Ticket key={p.id} passenger={p} />
          ))}
        </div>
      )}
      {autres.length > 0 && <Demande booking={booking} passengers={autres} now={now} />}
    </div>
  );
}

function Demande({
  booking,
  passengers,
  now,
}: {
  booking: MyBooking;
  passengers: MyPassenger[];
  now: Date;
}) {
  const settings = useSettings();
  const statut = bookingStatus({ passengers }, now);
  const paiement = pendingPayment(booking, now);
  const trip = passengers[0]!.trip;
  const motif = passengers.find((p) => p.refuse_reason ?? p.cancel_reason);
  const message = `Bonjour, je vous écris au sujet de ma réservation du ${formatLongDateTime(trip.departure_at)}, ${trip.origin} → ${terminusOf(trip.origin)} (${trip.bus_label}), au nom de ${booking.booker_name}. `;

  return (
    <article className="overflow-hidden rounded-[20px] bg-white shadow-card">
      <TripBand trip={trip}>
        <span className="shrink-0 font-bold">{formatTime(trip.departure_at)}</span>
      </TripBand>
      <div className="space-y-4 p-5 md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <StatusPill status={statut} />
          <span className="text-sm font-semibold text-muted-foreground">{trip.bus_label}</span>
        </div>
        <h3>
          <TripRoute trip={trip} className="text-lg tracking-tight" />
        </h3>
        <ul className="divide-y divide-[#e6eef6] border-y border-[#e6eef6]">
          {passengers.map((p) => (
            <li
              key={p.id}
              className="flex items-baseline justify-between gap-3 py-2.5 leading-snug"
            >
              <span className="min-w-0">
                <strong className="font-semibold wrap-anywhere">{p.full_name}</strong>
                <span className="block text-sm text-muted-foreground">{p.stop}</span>
              </span>
              {/* Statut différent du reste du groupe : on le précise */}
              {liveStatus(p, now) === statut ? (
                <span className="font-bold whitespace-nowrap">{formatMoneyShort(p.price)}</span>
              ) : (
                <StatusPill status={liveStatus(p, now)} />
              )}
            </li>
          ))}
        </ul>

        {trip.deleted ? (
          <Notice tone="error" title="Ce voyage a été retiré">
            Ne payez pas. Contactez l&apos;organisateur.
          </Notice>
        ) : (
          paiement && (
            <>
              <Deadline
                until={paiement.until}
                now={now}
                hours={settings.booking_expiry_hours}
                count={paiement.count}
              />
              <ButtonLink to={`/paiement/${booking.id}`} size="lg" block>
                Payer {formatMoneyShort(paiement.amount)}
              </ButtonLink>
              <Annuler bookingId={booking.id} message={message} />
            </>
          )
        )}
        <Explication statut={statut} motif={motif?.refuse_reason ?? motif?.cancel_reason ?? null} />
        {(trip.deleted || statut === "expired" || statut === "refused") && (
          <ContactButtons settings={settings} message={message} />
        )}
      </div>
    </article>
  );
}

function Explication({ statut, motif }: { statut: StatusCode; motif: string | null }) {
  if (statut === "expired") {
    return (
      <Notice tone="warning">
        Votre réservation a expiré faute de validation. Si vous avez payé, contactez
        l&apos;organisateur.
      </Notice>
    );
  }
  if (statut === "refused") {
    return (
      <Notice tone="error" title="Votre réservation a été refusée">
        {motif ? `Motif : ${motif}` : "Contactez l'organisateur pour en savoir plus."}
      </Notice>
    );
  }
  if (statut === "cancelled" && motif) {
    return <p className="text-[15px] text-muted-foreground">Motif : {motif}</p>;
  }
  return null;
}

/** « Annuler ma demande », avec une confirmation. */
function Annuler({ bookingId, message }: { bookingId: string; message: string }) {
  const settings = useSettings();
  const queryClient = useQueryClient();
  const [ouvert, setOuvert] = useState(false);
  const annuler = useMutation({
    mutationFn: () =>
      passengerRpc("passenger_cancel", {
        p_session: read<string>(KEYS.session),
        p_booking_id: bookingId,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["bookings"] });
      setOuvert(false);
    },
  });
  return (
    <>
      <Button
        variant="ghost"
        block
        onClick={() => setOuvert(true)}
        className="-mb-2 text-destructive"
      >
        Annuler ma demande
      </Button>
      <Sheet
        open={ouvert}
        onClose={() => setOuvert(false)}
        title="Annuler ma demande ?"
        footer={
          <>
            <Button
              variant="danger"
              disabled={annuler.isPending}
              onClick={() => annuler.mutate()}
              className="sm:flex-1"
            >
              {annuler.isPending ? "Annulation…" : "Oui, annuler ma demande"}
            </Button>
            <Button variant="outline" onClick={() => setOuvert(false)} className="sm:flex-1">
              Garder ma réservation
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <p>Vos places seront libérées tout de suite.</p>
          <Notice tone="warning" title="Si vous avez déjà payé, n'annulez pas">
            Contactez l&apos;organisateur.
          </Notice>
          <ContactButtons settings={settings} message={message} />
          {annuler.isError && (
            <Notice tone="error" role="alert">
              {annuler.error.message}
            </Notice>
          )}
        </div>
      </Sheet>
    </>
  );
}
