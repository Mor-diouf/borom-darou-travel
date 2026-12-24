import { ArrowRight, MessageCircle } from "lucide-react";

import {
  PaymentInstructions,
  type PaymentChannels,
} from "@/components/booking/payment-instructions";
import { StatusPill } from "@/components/ui/status-pill";
import { ButtonLink } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import {
  bookingDue,
  groupRequestedSeats,
  nearestPayUntil,
  passengerView,
} from "@/lib/domain/booking-view";
import { whatsappUrl } from "@/lib/domain/identity";
import { formatMoney } from "@/lib/domain/money";
import {
  METHOD_LABELS,
  terminusOf,
  type Booking,
  type BookingPassenger,
} from "@/lib/domain/public-types";
import { formatClock, formatLongDateTime } from "@/lib/domain/time";

import { BalanceCountdown, PayCountdown } from "./clock";
import { DeclareForm } from "./declare-form";
import { SeatChooser } from "./seat-chooser";

/** Une réservation dans « Mes billets » : paiement à faire, puis chaque passager. */
export function BookingCard({
  booking,
  now,
  channels,
}: {
  booking: Booking;
  now: number;
  channels: PaymentChannels;
}) {
  const date = new Date(now);
  const du = bookingDue(booking, date);
  const echeance = nearestPayUntil(booking);
  const aDeclarer = booking.passengers.filter(
    (p) => passengerView(p, booking.payment_plan, date).canDeclare,
  );
  const premier = booking.passengers[0];

  return (
    <article className="animate-rise space-y-4 rounded-[18px] border border-[#d6e4ef] bg-white p-5 shadow-sm md:p-6">
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="text-xl font-bold">
            {premier
              ? `${premier.trip.bus_label} · ${premier.trip.origin} → ${terminusOf(premier.trip.origin)}`
              : "Réservation"}
          </h2>
          <p className="text-sm text-muted-foreground">
            Réservée le {formatLongDateTime(booking.created_at)} par {booking.booker_name} ·{" "}
            {METHOD_LABELS[booking.payment_method]}
            {booking.payment_plan === "deposit" && " · acompte"}
          </p>
        </div>
      </header>

      {du && (
        <section className="space-y-3 rounded-xl bg-orange-100 p-4">
          <p className="font-bold">Régler ma réservation</p>
          {echeance && (
            <PayCountdown
              until={echeance.toISOString()}
              serverNow={now}
              windowMinutes={premier?.trip.payment_window_minutes ?? 5}
            />
          )}
          <PaymentInstructions method={du.method} amount={du.total} channels={channels} />
        </section>
      )}

      {aDeclarer.length > 0 && (
        <DeclareForm
          bookingId={booking.booking_id}
          defaultMethod={booking.payment_method}
          passengers={aDeclarer.map((p) => ({ id: p.id, name: p.full_name }))}
        />
      )}

      <ul className="space-y-3">
        {booking.passengers.map((p) => (
          <li key={p.id}>
            <PassengerTicket
              booking={booking}
              p={p}
              now={now}
              contactPhone={channels.contactPhone}
            />
          </li>
        ))}
      </ul>
    </article>
  );
}

function PassengerTicket({
  booking,
  p,
  now,
  contactPhone,
}: {
  booking: Booking;
  p: BookingPassenger;
  now: number;
  contactPhone: string | null;
}) {
  const v = passengerView(p, booking.payment_plan, new Date(now));
  const plan = booking.seat_maps[p.trip.id] ?? [];
  const retour = p.trip.origin === "Dakar";
  const demandePerdue =
    p.status === "awaiting_payment" &&
    p.requested_seat !== null &&
    !plan.some(
      (s) => s.seat_no === p.requested_seat && (s.state === "free" || s.state === "requested"),
    );

  const messageWhatsApp = `Bonjour, je souhaite demander la réouverture du paiement de mon solde. ${p.full_name} · ${p.trip.bus_label} · ${p.stop.name} · ${formatLongDateTime(p.trip.departure_at)} · ${formatMoney(v.balance)}`;

  return (
    <section className="space-y-3 overflow-hidden rounded-xl border border-[#d6e4ef] bg-white">
      {v.ticketReady && <div aria-hidden className="h-1.5 bg-orange-500" />}
      <div className="space-y-3 px-4 pt-3 pb-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-lg font-bold">{p.full_name}</h3>
          <StatusPill status={p.status} />
        </div>
        <p className="flex flex-wrap items-center gap-x-1.5 text-[15px]">
          {retour ? (
            <>
              Montée à {p.stop.name} ({p.boarding_point.name})
              <ArrowRight aria-label="vers" className="size-4" /> Ziguinchor
            </>
          ) : (
            <>
              Ziguinchor ({p.boarding_point.name}){" "}
              <ArrowRight aria-label="vers" className="size-4" /> {p.stop.name}
            </>
          )}
        </p>
        <p className="text-[15px] text-muted-foreground">
          Départ le {formatLongDateTime(p.trip.departure_at)} ·{" "}
          {retour ? "premier embarquement" : "embarquement"} à {formatClock(p.trip.boarding_time)}
        </p>
        <p className="font-semibold">
          {p.seat_no
            ? `Place attribuée · ${p.seat_no}`
            : p.requested_seat && p.status === "awaiting_payment"
              ? `Siège demandé · ${p.requested_seat} (non garanti)`
              : p.status === "awaiting_payment" || p.status === "payment_to_verify"
                ? "Placement automatique après vérification du paiement"
                : ""}
        </p>
        <dl className="grid grid-cols-3 gap-2 rounded-lg bg-sky-50 p-2 text-center text-sm">
          <div>
            <dt className="text-muted-foreground">Tarif</dt>
            <dd className="font-bold tabular-nums">{formatMoney(p.price)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Versé</dt>
            <dd className="font-bold tabular-nums">{formatMoney(p.paid_amount)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Solde</dt>
            <dd className="font-bold tabular-nums">{formatMoney(v.balance)}</dd>
          </div>
        </dl>

        {v.notice && (
          <Notice tone={v.notice.tone === "warning" ? "warning" : v.notice.tone}>
            {v.notice.text}
          </Notice>
        )}

        {demandePerdue && (
          <Notice tone="warning" role="alert">
            Le siège {p.requested_seat} a été attribué à un autre passager. Choisissez un autre
            siège ci-dessous ; sans choix, une place libre vous sera attribuée au paiement.
          </Notice>
        )}

        {v.showBalanceDeadline && (
          <p className="text-[15px]">
            Solde de {formatMoney(v.balance)} à régler avant le{" "}
            {formatLongDateTime(p.balance_deadline)} (heure de Dakar) · reste{" "}
            <BalanceCountdown until={p.balance_deadline} serverNow={now} />
          </p>
        )}

        {p.status === "balance_suspended" && contactPhone && (
          <a
            href={whatsappUrl(contactPhone, messageWhatsApp)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[#1f8f4e] px-5 font-bold text-white"
          >
            <MessageCircle aria-hidden className="size-5" /> Demander la réouverture sur WhatsApp
          </a>
        )}

        {p.status === "expired" && !p.trip.deleted && (
          <ButtonLink href={`/reserver/${p.trip.id}`} variant="outline" size="sm">
            Faire une nouvelle demande
          </ButtonLink>
        )}

        {v.canChooseSeat && plan.length > 0 && (
          <SeatChooser
            bookingId={booking.booking_id}
            passengerId={p.id}
            name={p.full_name}
            seats={plan}
            groupSeats={groupRequestedSeats(booking, p.id)}
            seated={p.state === "seated"}
            current={p.seat_no ?? p.requested_seat}
            openByDefault={demandePerdue}
          />
        )}

        {v.ticketReady && (
          <p className="rounded-lg bg-success-soft p-3 text-[15px] text-success">
            Billet confirmé · place {p.seat_no}. Le billet imprimable avec code QR sera disponible
            ici prochainement ; d&apos;ici là, votre nom et ce statut suffisent à
            l&apos;embarquement.
          </p>
        )}
      </div>
    </section>
  );
}
