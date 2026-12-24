import { useQuery } from "@tanstack/react-query";

import type { PublicTrip, PublicTripDetail } from "@/lib/domain/public-types";
import { rpc } from "@/lib/rpc";

/** Les places changent vite : la liste est relue toutes les 30 secondes. */
const RELECTURE_MS = 30_000;

/** Départs ouverts à la réservation. */
export function useTrips() {
  return useQuery({
    queryKey: ["trips"],
    queryFn: () => rpc<PublicTrip[]>("get_public_trips"),
    refetchInterval: RELECTURE_MS,
  });
}

/** Un départ ; `data` vaut null s'il n'existe pas ou n'est pas publié. */
export function useTrip(ref: string) {
  return useQuery({
    queryKey: ["trip", ref],
    queryFn: () => rpc<PublicTripDetail | null>("get_public_trip", { p_trip_ref: ref }),
    refetchInterval: RELECTURE_MS,
  });
}
