/** Départ fictif depuis Ziguinchor, pour les tests de l'assistant de réservation. */
import type { PublicTripDetail } from "@/lib/domain/public-types";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

export const TRIP: PublicTripDetail = {
  id: id(1),
  bus_label: "Bus 1",
  bus_number: 1,
  origin: "Ziguinchor",
  departure_at: "2030-03-12T19:30:00Z",
  boarding_time: "17:30",
  registration_closes_at: "2030-03-12T15:30:00Z",
  capacity: 16,
  free_seats: 11,
  min_fare: 8000,
  is_open: true,
  stops: [
    { id: id(11), position: 1, name: "Kaolack", fare: 8000 },
    { id: id(12), position: 2, name: "Mbour", fare: 8500 },
    { id: id(13), position: 3, name: "Dakar", fare: 8500 },
  ],
  boarding_points: [{ id: id(21), stop_id: null, name: "ENTRE-PAVILLON ABC", position: 1 }],
};
