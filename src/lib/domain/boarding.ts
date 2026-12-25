/** Contrôle des billets à la montée : choisir le bus, puis comprendre la réponse. */
import type { AdminTrip } from "./admin-types";
import { isUpcoming } from "./admin-view";
import { routeLabel } from "./public-types";
import { formatShortDateTime, formatTime } from "./time";

/** Réponse de admin_check_ticket(). « unknown » arrive seul, sans les autres champs. */
export type TicketCheck =
  | { result: "unknown" }
  | {
      result: "valid" | "already_boarded" | "other_bus" | "not_confirmed" | "cancelled";
      passenger_id: string;
      full_name: string;
      phone: string;
      boarded_at: string | null;
      /** Ce que le passager doit encore payer, après un acompte. */
      remaining: number;
      stop: string;
      boarding_point: string;
      trip_id: string;
      bus_label: string;
      cities: string[];
      departure_at: string;
    };

/** Bus à contrôler : publiés, jusqu'au lendemain du départ. */
export function boardingTrips(trips: AdminTrip[], now: Date): AdminTrip[] {
  return trips.filter((t) => t.is_published && isUpcoming(t, now));
}

/** Le bus dont le départ est le plus proche de maintenant, avant ou après. */
export function nearestTrip(trips: AdminTrip[], now: Date): AdminTrip | undefined {
  const ecart = (t: AdminTrip) => Math.abs(new Date(t.departure_at).getTime() - now.getTime());
  return trips.toSorted((a, b) => ecart(a) - ecart(b))[0];
}

/** Un QR code de billet commence par « BDT: ». Inutile d'interroger la base pour les autres. */
export function isTicketCode(texte: string): boolean {
  return /^\s*BDT:/i.test(texte);
}

export interface Verdict {
  tone: "ok" | "attention" | "refus";
  title: string;
  text: string | null;
}

/** Ce que l'agent doit comprendre d'un coup d'œil. */
export function ticketVerdict(c: TicketCheck): Verdict {
  switch (c.result) {
    case "valid":
      return { tone: "ok", title: "Billet valide", text: null };
    case "already_boarded":
      return {
        tone: "attention",
        title: "Déjà à bord",
        text: `Montée notée à ${formatTime(c.boarded_at!)}. Un billet ne sert qu'une fois.`,
      };
    case "other_bus":
      return {
        tone: "attention",
        title: "Autre bus",
        text: `Ce billet est pour ${c.bus_label}, ${routeLabel(c.cities)}, ${formatShortDateTime(c.departure_at)}.`,
      };
    case "not_confirmed":
      return {
        tone: "refus",
        title: "Billet non validé",
        text: "Le paiement de cette réservation n'est pas encore validé.",
      };
    case "cancelled":
      return {
        tone: "refus",
        title: "Billet annulé",
        text: "Cette réservation a été annulée ou refusée.",
      };
    case "unknown":
      return {
        tone: "refus",
        title: "Billet inconnu",
        text: "Ce QR code n'est pas un billet de vos caravanes.",
      };
  }
}
