/**
 * Voyage FICTIF de la page « Apprendre à réserver » (/entrainement).
 * Rien n'est lu ni écrit en base ; les identifiants sont factices.
 */
import type { PublicTripDetail } from "@/lib/domain/public-types";
import type { SeatState } from "@/lib/domain/types";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const ETATS: Partial<Record<number, SeatState>> = {
  1: "paid",
  2: "paid",
  5: "deposit",
  6: "requested",
  9: "blocked",
  11: "paid",
};

export const DEMO_TRIP: PublicTripDetail = {
  id: id(1),
  legacy_id: null,
  bus_label: "Bus d'entraînement",
  bus_number: 1,
  origin: "Ziguinchor",
  departure_at: "2030-03-12T19:30:00Z",
  boarding_time: "17:30",
  registration_closes_at: "2030-03-12T15:30:00Z",
  deposit_deadline: "2030-03-12T18:30:00Z",
  balance_deadline: "2030-03-12T18:30:00Z",
  capacity: 16,
  deposit_amount: 1500,
  payment_window_minutes: 5,
  free_seats: 11,
  min_fare: 8000,
  is_open: true,
  stops: [
    { id: id(11), position: 1, name: "Kaolack", fare: 8000 },
    { id: id(12), position: 2, name: "Mbour", fare: 8500 },
    { id: id(13), position: 3, name: "Dakar", fare: 8500 },
  ],
  boarding_points: [{ id: id(21), stop_id: null, name: "ENTRE-PAVILLON ABC", position: 1 }],
  seats: Array.from({ length: 16 }, (_, i) => ({
    seat_no: i + 1,
    state: ETATS[i + 1] ?? "free",
  })),
};
