/**
 * « Mes billets » : ce qu'une fiche passager affiche et permet, selon son
 * statut (calculé en SQL par private.status_of) et l'heure actuelle.
 * Module pur, testé dans tests/unit/booking-view.test.ts.
 */
import { amountDue, amountToPayNow } from "./payments";
import type { Booking, BookingPassenger } from "./public-types";
import type { PaymentMethod } from "./types";

export interface PassengerView {
  /** Montant à verser maintenant (0 si rien n'est attendu). */
  dueNow: number;
  /** Reste dû au total (tarif − versé). */
  balance: number;
  /** Compte à rebours de 5 minutes (premier paiement). */
  showPayCountdown: boolean;
  /** Compte à rebours de l'échéance du solde. */
  showBalanceDeadline: boolean;
  /** « J'ai déjà payé » : signaler une référence. */
  canDeclare: boolean;
  /** Changer de siège (demande ou déplacement immédiat). */
  canChooseSeat: boolean;
  /** Billet individuel disponible (payé en totalité, place attribuée). */
  ticketReady: boolean;
  /** Message principal sous le statut. */
  notice: { tone: "info" | "warning" | "error" | "success"; text: string } | null;
}

function departed(p: BookingPassenger, now: Date) {
  return new Date(p.trip.departure_at).getTime() <= now.getTime();
}

export function passengerView(
  p: BookingPassenger,
  plan: Booking["payment_plan"],
  now: Date,
): PassengerView {
  const balance = amountDue({ price: p.price, paid: p.paid_amount });
  const gone = departed(p, now) || p.boarded_at !== null;
  const base: PassengerView = {
    dueNow: 0,
    balance,
    showPayCountdown: false,
    showBalanceDeadline: false,
    canDeclare: false,
    canChooseSeat: false,
    ticketReady: false,
    notice: null,
  };

  if (p.trip.deleted) {
    return {
      ...base,
      notice: {
        tone: "error",
        text: "Ce voyage a été retiré. Ne payez pas. Le responsable va vous contacter.",
      },
    };
  }

  switch (p.status) {
    case "awaiting_payment":
      return {
        ...base,
        dueNow: amountToPayNow(
          { price: p.price, paid: p.paid_amount },
          plan,
          p.trip.deposit_amount,
        ),
        showPayCountdown: true,
        canDeclare: true,
        canChooseSeat: !gone,
        notice: {
          tone: "warning",
          text: "Aucune place n'est bloquée tant que votre paiement n'est pas vérifié. Premier paiement vérifié, premier servi.",
        },
      };
    case "unpaid":
      return {
        ...base,
        dueNow: amountToPayNow(
          { price: p.price, paid: p.paid_amount },
          plan,
          p.trip.deposit_amount,
        ),
        canDeclare: true,
        notice: { tone: "error", text: "Aucun paiement validé pour cette fiche." },
      };
    case "expired":
      return {
        ...base,
        canDeclare: !gone,
        notice: {
          tone: "error",
          text: "Les minutes accordées pour payer sont écoulées. Si vous avez déjà payé, signalez la référence ci-dessous sans refaire le transfert. Sinon, faites une nouvelle demande dans la limite des places disponibles.",
        },
      };
    case "payment_to_verify":
      return {
        ...base,
        canChooseSeat: !gone,
        showBalanceDeadline: p.state === "seated" && balance > 0,
        notice: {
          tone: "warning",
          text:
            p.state === "seated"
              ? "Versement en cours de vérification. Ne payez pas une deuxième fois."
              : "Paiement à vérifier : votre place n'est pas encore garantie. Ne payez pas une deuxième fois.",
        },
      };
    case "deposit_confirmed":
      return {
        ...base,
        dueNow: balance,
        showBalanceDeadline: true,
        canDeclare: !gone,
        canChooseSeat: !gone,
        notice: {
          tone: "info",
          text: "Acompte confirmé : votre place est réservée. Le solde reste à régler avant l'échéance.",
        },
      };
    case "balance_suspended":
      return {
        ...base,
        notice: {
          tone: "error",
          text: "Paiement du solde suspendu. Votre place et votre acompte sont conservés. Ne faites aucun nouveau versement sans l'accord du responsable : demandez-lui la réouverture du paiement.",
        },
      };
    case "paid_confirmed":
      return {
        ...base,
        canChooseSeat: !gone,
        ticketReady: p.seat_no !== null,
        notice: { tone: "success", text: "Payé · Confirmé. Bon voyage !" },
      };
    case "waitlisted":
      return {
        ...base,
        notice: {
          tone: "info",
          text: "Liste d'attente : ne payez pas maintenant. Le responsable vous contactera si une place se libère.",
        },
      };
    case "paid_no_seat":
      return {
        ...base,
        notice: {
          tone: "warning",
          text: "Paiement reçu sans place disponible. Ne payez pas à nouveau : le responsable vous proposera un autre bus ou un remboursement.",
        },
      };
    case "refunded":
      return { ...base, notice: { tone: "info", text: "Réservation annulée et remboursée." } };
    case "cancelled":
      return { ...base, notice: { tone: "info", text: "Réservation annulée." } };
  }
}

/** Montants à verser maintenant, regroupés par moyen de paiement de la réservation. */
export function bookingDue(b: Booking, now: Date): { method: PaymentMethod; total: number } | null {
  const total = b.passengers.reduce((n, p) => n + passengerView(p, b.payment_plan, now).dueNow, 0);
  return total > 0 ? { method: b.payment_method, total } : null;
}

/** Fin du délai de paiement la plus proche parmi les fiches en attente. */
export function nearestPayUntil(b: Booking): Date | null {
  const dates = b.passengers
    .filter((p) => p.status === "awaiting_payment" && p.pay_until)
    .map((p) => new Date(p.pay_until as string).getTime());
  return dates.length ? new Date(Math.min(...dates)) : null;
}

/** Sièges déjà demandés par les AUTRES fiches du groupe (même voyage). */
export function groupRequestedSeats(b: Booking, passengerId: string): number[] {
  const me = b.passengers.find((p) => p.id === passengerId);
  if (!me) return [];
  return b.passengers
    .filter(
      (q) =>
        q.id !== passengerId &&
        q.trip.id === me.trip.id &&
        q.status === "awaiting_payment" &&
        q.requested_seat !== null,
    )
    .map((q) => q.requested_seat as number);
}
