import { LogOut, Ticket as TicketIcon } from "lucide-react";
import { useState } from "react";

import { CodeCard } from "@/components/booking/code-card";
import { BookingCard } from "@/components/tickets/booking-card";
import { LoginForm } from "@/components/tickets/login-form";
import { PushCard } from "@/components/tickets/push-card";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";
import { Sheet } from "@/components/ui/sheet";
import {
  closeSession,
  isSessionOver,
  useBookings,
  useLiveBookings,
  useNewBookings,
} from "@/hooks/useBookings";
import { useNow } from "@/hooks/useNow";
import { usePageTitle } from "@/hooks/usePageTitle";
import { bookingStatus, isCurrent } from "@/lib/domain/booking-view";
import { formatDay, formatTime } from "@/lib/domain/time";

/** Réservations et billets de l'étudiant, lisibles même sans réseau. */
export function MesBillets() {
  usePageTitle("Mes billets");
  const now = useNow();
  const { session, bookings, updatedAt, error, refetch } = useBookings();
  const codes = Object.entries(useNewBookings());

  const finie = isSessionOver(error);
  const connexion = !session || finie;
  const enCours = bookings?.filter((b) => isCurrent(b, now)) ?? [];
  const passees = bookings?.filter((b) => !isCurrent(b, now)) ?? [];
  const enAttente = enCours.filter((b) => bookingStatus(b, now) === "pending").map((b) => b.id);
  useLiveBookings(connexion ? [] : enCours.map((b) => b.id));

  return (
    <div className="mx-auto w-full max-w-3xl space-y-4 md:space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight md:text-3xl">Mes billets</h1>
          {updatedAt && bookings && (
            <p className="text-sm text-muted-foreground">
              Mis à jour à {formatTime(updatedAt)}
              {formatDay(updatedAt) !== formatDay(now) && `, ${formatDay(updatedAt).toLowerCase()}`}
            </p>
          )}
        </div>
        {session && <Deconnexion codesNonNotes={codes.length > 0} />}
      </div>

      {codes.map(([id, { code }]) => (
        <CodeCard key={id} bookingId={id} code={code} />
      ))}

      {connexion && <LoginForm expired={finie} />}

      {!connexion && error && (
        <Notice tone="warning" role="status" title="Mise à jour impossible">
          <p>{error.message}</p>
          <Button variant="outline" size="sm" className="mt-2" onClick={() => void refetch()}>
            Réessayer
          </Button>
        </Notice>
      )}

      {session && !bookings && !error && (
        <div
          role="status"
          aria-label="Chargement des billets"
          className="h-72 animate-pulse rounded-[20px] bg-white shadow-card"
        />
      )}

      {enCours.map((b) => (
        <BookingCard key={b.id} booking={b} now={now} />
      ))}

      {!connexion && enAttente.length > 0 && <PushCard bookingIds={enAttente} />}

      {bookings && enCours.length === 0 && !connexion && (
        <Card className="flex flex-col items-center gap-3 py-10 text-center">
          <TicketIcon aria-hidden className="size-10 text-sky-700" />
          <p className="font-semibold">Aucun voyage à venir.</p>
          <ButtonLink to="/#universites">Voir les départs</ButtonLink>
        </Card>
      )}

      {passees.length > 0 && (
        <details className="group">
          <summary className="flex min-h-12 cursor-pointer items-center font-bold">
            Réservations passées ou annulées ({passees.length})
          </summary>
          <div className="mt-2 space-y-4">
            {passees.map((b) => (
              <BookingCard key={b.id} booking={b} now={now} />
            ))}
          </div>
        </details>
      )}
    </div>
  );
}

/** Efface tout de l'appareil, après un rappel si un code n'est pas encore noté. */
function Deconnexion({ codesNonNotes }: { codesNonNotes: boolean }) {
  const [ouvert, setOuvert] = useState(false);
  return (
    <>
      <Button
        variant="outline"
        size="sm"
        onClick={() => (codesNonNotes ? setOuvert(true) : closeSession())}
      >
        <LogOut aria-hidden /> <span className="max-[359px]:sr-only">Se déconnecter</span>
      </Button>
      <Sheet
        open={ouvert}
        onClose={() => setOuvert(false)}
        title="Avez-vous noté votre code ?"
        footer={
          <>
            <Button variant="danger" onClick={closeSession} className="sm:flex-1">
              Oui, me déconnecter
            </Button>
            <Button variant="outline" onClick={() => setOuvert(false)} className="sm:flex-1">
              Revenir au code
            </Button>
          </>
        }
      >
        Il ne sera plus affiché sur ce téléphone. Sans lui, vous ne pourrez pas rouvrir vos billets.
      </Sheet>
    </>
  );
}
