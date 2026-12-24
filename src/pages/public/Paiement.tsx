import { ExternalLink, Phone } from "lucide-react";
import { useParams } from "react-router";

import { CodeCard } from "@/components/booking/code-card";
import { Deadline } from "@/components/booking/deadline";
import { PaymentInfoForm } from "@/components/booking/payment-info-form";
import { Stepper } from "@/components/booking/stepper";
import { BookingCard } from "@/components/tickets/booking-card";
import { ButtonAnchor, ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { CopyButton } from "@/components/ui/copy-button";
import { Notice } from "@/components/ui/notice";
import { useBookings, useNewBookings } from "@/hooks/useBookings";
import { useNow } from "@/hooks/useNow";
import { usePageTitle } from "@/hooks/usePageTitle";
import { useSettings } from "@/hooks/useSettings";
import { bookingStatus, pendingPayment } from "@/lib/domain/booking-view";
import { formatPhone, normalizePhone } from "@/lib/domain/identity";
import { formatMoneyShort } from "@/lib/domain/money";
import type { PublicSettings } from "@/lib/domain/public-types";

import { NotFound } from "../NotFound";

/**
 * Paiement de l'acompte. La réservation est déjà « en attente » : l'étudiant paie
 * dans Wave, revient ici, et l'organisateur valide après avoir vérifié son compte.
 */
export function Paiement() {
  usePageTitle("Paiement");
  const { id = "" } = useParams();
  const settings = useSettings();
  const now = useNow();
  const { bookings, session, error } = useBookings();
  const nouvelle = useNewBookings()[id];

  const booking = bookings?.find((b) => b.id === id);
  // Juste après la réservation, les fiches ne sont pas encore lues : la réponse
  // de passenger_reserve() contient déjà tout ce qu'il faut pour payer.
  const paiement = booking
    ? pendingPayment(booking, now)
    : nouvelle && new Date(nouvelle.expires_at) > now
      ? {
          amount: nouvelle.deposit_total,
          count: Math.round(nouvelle.deposit_total / settings.deposit_amount) || 1,
          until: new Date(nouvelle.expires_at),
          url: nouvelle.payment_url,
        }
      : null;

  if (!booking && !nouvelle) {
    if (session && !bookings && !error) {
      return (
        <div
          role="status"
          aria-label="Chargement de la réservation"
          className="h-96 animate-pulse rounded-[20px] bg-white shadow-card"
        />
      );
    }
    return (
      <NotFound
        title="Réservation introuvable"
        text="Ouvrez « Mes billets » avec votre numéro et votre code pour la retrouver."
      />
    );
  }

  const valide = booking && ["confirmed", "boarded"].includes(bookingStatus(booking, now));
  return (
    <div className="mx-auto w-full max-w-3xl space-y-4 md:space-y-5">
      {paiement && <Stepper actuelle={4} />}

      {paiement ? (
        <Card className="space-y-5">
          <div className="text-center">
            <h1 className="text-lg leading-snug font-bold">
              Payez votre acompte pour confirmer {paiement.count > 1 ? "vos places" : "votre place"}
            </h1>
            <p className="mt-2 text-5xl leading-none font-extrabold tracking-tight whitespace-nowrap">
              {formatMoneyShort(paiement.amount)}
            </p>
            {paiement.count > 1 && (
              <p className="mt-1.5 text-[15px] text-muted-foreground">
                {paiement.count} passagers × {formatMoneyShort(paiement.amount / paiement.count)}
              </p>
            )}
          </div>
          {paiement.url && (
            <div className="space-y-2">
              <ButtonAnchor href={paiement.url} variant="wave" size="lg" block>
                Payer avec Wave <ExternalLink aria-hidden />
              </ButtonAnchor>
              <CopyButton text={String(paiement.amount)} label="Copier le montant" block />
              <p className="text-center text-sm leading-snug text-muted-foreground">
                Saisissez exactement ce montant dans Wave, puis revenez ici.
              </p>
            </div>
          )}
          <Deadline
            until={paiement.until}
            now={now}
            hours={settings.booking_expiry_hours}
            count={paiement.count}
          />
        </Card>
      ) : (
        <>
          <h1 className="text-2xl font-extrabold tracking-tight">
            {valide ? "Votre réservation est validée" : "Votre réservation"}
          </h1>
          {booking ? (
            <BookingCard booking={booking} now={now} />
          ) : (
            <Notice tone="warning" title="Le délai de validation est passé">
              Si vous avez payé, contactez l&apos;organisateur.
            </Notice>
          )}
        </>
      )}

      {nouvelle && <CodeCard bookingId={id} code={nouvelle.code} />}
      {paiement && <AutresMoyens settings={settings} />}
      {paiement && booking && <PaymentInfoForm booking={booking} />}

      {paiement && (
        <Card>
          <h2 className="font-bold">Et ensuite ?</h2>
          <p className="mt-1 leading-snug text-muted-foreground">
            L&apos;organisateur vérifie votre paiement et valide votre réservation. Votre billet
            apparaît alors dans « Mes billets ». Sans validation dans le délai,{" "}
            {paiement.count > 1 ? "les places sont libérées" : "la place est libérée"}.
          </p>
          <ButtonLink to="/mes-billets" variant="outline" block className="mt-4">
            Voir mes billets
          </ButtonLink>
        </Card>
      )}
    </div>
  );
}

/** Orange Money et Mixx : les numéros viennent des réglages, masqués s'ils sont vides. */
function AutresMoyens({ settings }: { settings: PublicSettings }) {
  const numeros = [
    { nom: "Orange Money", numero: settings.orange_money_number },
    { nom: "Mixx by Yas", numero: settings.mixx_number },
  ].filter((n) => n.numero !== null);
  if (numeros.length === 0) return null;
  return (
    <Card className="space-y-3">
      <h2 className="font-bold">Vous n&apos;avez pas Wave ?</h2>
      <ul className="space-y-2">
        {numeros.map(({ nom, numero }) => (
          <li
            key={nom}
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-sky-50 p-3"
          >
            <span className="flex items-center gap-2.5 leading-tight">
              <Phone aria-hidden className="size-5 shrink-0 text-orange-700" />
              <span>
                <span className="block text-sm text-muted-foreground">{nom}</span>
                <strong className="whitespace-nowrap tabular-nums">{formatPhone(numero!)}</strong>
              </span>
            </span>
            <CopyButton text={normalizePhone(numero!)} label="Copier" size="sm" />
          </li>
        ))}
      </ul>
    </Card>
  );
}
