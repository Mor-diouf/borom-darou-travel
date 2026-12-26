/** Contenu d'un billet, le même à l'écran et sur l'image à enregistrer. */
import type { MyPassenger } from "./booking-types";
import { formatPhone } from "./identity";
import { formatMoneyShort } from "./money";
import type { PublicTrip } from "./public-types";
import { formatClock, formatTime } from "./time";

export type TicketData = Pick<
  MyPassenger,
  | "id"
  | "full_name"
  | "phone"
  | "paid_amount"
  | "remaining"
  | "stop"
  | "boarding_point"
  | "dropoff_point"
> & {
  trip: Pick<PublicTrip, "direction" | "cities" | "departure_at" | "boarding_time" | "bus_label">;
};

/** Le trajet de ce passager : il monte ou descend à son arrêt, pas forcément au bout. */
export function ticketRoute(t: TicketData): { from: string; to: string } {
  const { cities, direction } = t.trip;
  return direction === "to_campus"
    ? { from: t.stop, to: cities.at(-1)! }
    : { from: cities[0]!, to: t.stop };
}

/** `wide` : sur toute la largeur. */
export function ticketFacts(t: TicketData): { label: string; value: string; wide?: boolean }[] {
  return [
    { label: "Embarquement", value: formatClock(t.trip.boarding_time) },
    { label: "Départ", value: formatTime(t.trip.departure_at) },
    { label: "Point d'embarquement", value: t.boarding_point, wide: true },
    ...(t.dropoff_point
      ? [{ label: "Point de descente", value: t.dropoff_point, wide: true }]
      : []),
    { label: "Téléphone", value: formatPhone(t.phone) },
  ];
}

/** Il reste à payer si le tarif a changé depuis (autre arrêt, autre bus), ou pour un ancien acompte. */
export function ticketBalance(t: TicketData): string {
  return t.remaining > 0
    ? `Reste à payer à l'organisateur le jour du départ : ${formatMoneyShort(t.remaining)}`
    : "Rien d'autre à payer le jour du départ.";
}

/** « billet-awa-diop-2027-01-10.png » */
export function ticketFileName(t: TicketData): string {
  const nom = t.full_name
    .normalize("NFD")
    .toLowerCase()
    .replace(/[^a-z\s-]/g, "") // accents compris
    .trim()
    .replace(/[\s-]+/g, "-");
  return `billet-${nom || "passager"}-${t.trip.departure_at.slice(0, 10)}.png`;
}
