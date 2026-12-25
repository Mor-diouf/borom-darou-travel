import { Hourglass } from "lucide-react";

import { ButtonLink } from "@/components/ui/button";
import { useBookings } from "@/hooks/useBookings";
import { useNow } from "@/hooks/useNow";
import { pendingPayment } from "@/lib/domain/booking-view";
import { timeLeft } from "@/lib/domain/deadlines";
import { formatMoneyShort } from "@/lib/domain/money";

/** Sur l'accueil : rappelle une réservation de ce téléphone qui attend son paiement. */
export function PendingReminder() {
  const now = useNow();
  const { bookings } = useBookings();
  const attente = bookings
    ?.map((b) => ({ id: b.id, paiement: b.payment_in_review ? null : pendingPayment(b, now) }))
    .find((b) => b.paiement !== null);
  if (!attente?.paiement) return null;
  return (
    <aside className="flex items-center gap-3 rounded-[20px] border-l-[6px] border-orange-450 bg-white p-4 shadow-card">
      <Hourglass aria-hidden className="size-6 shrink-0 text-orange-700" />
      <p className="min-w-0 flex-1 leading-snug">
        <strong className="block">Réservation en attente</strong>
        <span className="text-[15px] text-muted-foreground">
          {formatMoneyShort(attente.paiement.amount)} · encore{" "}
          <span className="whitespace-nowrap">{timeLeft(attente.paiement.until, now)}</span>
        </span>
      </p>
      <ButtonLink to={`/paiement/${attente.id}`} size="sm">
        Ouvrir
      </ButtonLink>
    </aside>
  );
}
