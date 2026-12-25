import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

import type { MyBooking, ReserveResult } from "@/lib/domain/booking-types";
import { unsubscribePush } from "@/lib/push";
import { passengerRpc, RpcError } from "@/lib/rpc";
import { ADMIN_PUSH, KEYS, read, useStored, write } from "@/lib/storage";
import { supabase } from "@/lib/supabase";

interface Cache {
  /** Heure de la dernière lecture réussie. */
  at: number;
  bookings: MyBooking[];
}

/** Garde le jeton reçu en réservant ou en se connectant. */
export function openSession(token: string): void {
  // Une autre personne se connecte sur ce téléphone : on oublie les fiches précédentes.
  if (token !== read<string>(KEYS.session)) write(KEYS.bookings, null);
  write(KEYS.session, token);
}

/**
 * Réservation toute fraîche : son code (renvoyé une seule fois par la base) et de
 * quoi payer. Gardée sur l'appareil jusqu'à « J'ai noté mon code ».
 */
export type NewBooking = Pick<
  ReserveResult,
  "code" | "expires_at" | "total" | "deposit_total" | "payment_url"
>;
type NewBookings = Record<string, NewBooking>;

export function keepNewBooking(r: ReserveResult): void {
  const { code, expires_at, total, deposit_total, payment_url } = r;
  write(KEYS.codes, {
    ...read<NewBookings>(KEYS.codes),
    [r.booking_id]: { code, expires_at, total, deposit_total, payment_url },
  } satisfies NewBookings);
}

/** « J'ai noté mon code ». */
export function forgetCode(bookingId: string): void {
  const restantes = Object.entries(read<NewBookings>(KEYS.codes) ?? {}).filter(
    ([id]) => id !== bookingId,
  );
  write(KEYS.codes, restantes.length > 0 ? Object.fromEntries(restantes) : null);
}

export function useNewBookings(): NewBookings {
  return useStored<NewBookings>(KEYS.codes) ?? {};
}

/** « Se déconnecter » : plus rien ne reste sur l'appareil. */
export function closeSession(): void {
  const p_session = read<string>(KEYS.session);
  const p_device_token = read<string>(KEYS.push);
  // Sans attendre la réponse : hors connexion, l'appareil est quand même vidé.
  if (p_session) {
    // L'appareil n'est envoyé que s'il était prévenu : sinon, il n'y a rien à couper.
    const params = p_device_token ? { p_session, p_device_token } : { p_session };
    void passengerRpc("passenger_logout", params).catch(() => undefined);
  }
  Object.values(KEYS).forEach((key) => write(key, null));
  if (p_device_token && !read(ADMIN_PUSH)) void unsubscribePush().catch(() => undefined);
}

/** Le jeton n'est plus valable : il faut saisir à nouveau le numéro et le code. */
export function isSessionOver(error: unknown): boolean {
  return error instanceof RpcError && error.code === "BDT_SESSION_EXPIRED";
}

/**
 * Les réservations de « Mes billets », relues toutes les 30 secondes : la
 * validation de l'organisateur apparaît toute seule. Les dernières fiches lues
 * restent affichées sans réseau, ou si la session est terminée.
 */
export function useBookings() {
  const session = useStored<string>(KEYS.session);
  const cache = useStored<Cache>(KEYS.bookings);
  const query = useQuery({
    queryKey: ["bookings", session],
    enabled: session !== null,
    queryFn: async () => {
      const { bookings } = await passengerRpc<{ bookings: MyBooking[] }>("passenger_get_bookings", {
        p_session: session,
      });
      // Déconnexion pendant la lecture : ne rien réécrire sur l'appareil.
      if (read<string>(KEYS.session) === session) {
        write(KEYS.bookings, { at: Date.now(), bookings } satisfies Cache);
      }
      return bookings;
    },
    refetchInterval: (q) => (isSessionOver(q.state.error) ? false : 30_000),
  });
  return {
    session,
    bookings: query.data ?? cache?.bookings ?? null,
    updatedAt: cache?.at ?? null,
    error: query.error,
    refetch: query.refetch,
  };
}

/**
 * En direct : dès qu'une de ces réservations change, la base envoie un signal vide
 * (aucun nom, aucun montant) et les fiches sont relues. Si le signal se perd, la
 * lecture toutes les 30 secondes suffit.
 */
export function useLiveBookings(ids: string[]): void {
  const queryClient = useQueryClient();
  const liste = ids.join();
  useEffect(() => {
    if (!liste) return;
    const relire = () => void queryClient.invalidateQueries({ queryKey: ["bookings"] });
    const canaux = liste
      .split(",")
      .map((id) =>
        supabase.channel(`booking:${id}`).on("broadcast", { event: "change" }, relire).subscribe(),
      );
    return () => canaux.forEach((canal) => void supabase.removeChannel(canal));
  }, [liste, queryClient]);
}
