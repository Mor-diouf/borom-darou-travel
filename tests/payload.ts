/** Demande de réservation telle que l'envoie le site. Commun aux tests SQL et en ligne. */
import { randomUUID } from "node:crypto";

import type { PublicTripDetail } from "@/lib/domain/public-types";
import { reservationInputSchema, toReservePayload } from "@/lib/domain/schemas/reservation";

export interface Passager {
  nom: string;
  tel: string;
  /** Kaolack par défaut. */
  arret?: string;
  /** Le premier point qui convient par défaut. */
  point?: string;
}

export function reservePayload(fiche: PublicTripDetail, passagers: Passager[]) {
  const premier = passagers[0]!;
  // Le vrai schéma du formulaire : si le site et la base divergent, les tests le voient.
  const saisie = reservationInputSchema.parse({
    requestId: randomUUID(),
    tripId: fiche.id,
    bookerName: premier.nom,
    bookerPhone: premier.tel,
    accept: true,
    collectiveConsent: passagers.length > 1,
    passengers: passagers.map((p) => {
      const arret = fiche.stops.find((s) => s.name === (p.arret ?? "Kaolack"))!;
      const point = fiche.boarding_points.find(
        (b) =>
          b.stop_id === (fiche.origin === "Dakar" ? arret.id : null) &&
          (!p.point || b.name === p.point),
      )!;
      return {
        fullName: p.nom,
        phone: p.tel,
        stopId: arret.id,
        boardingPointId: point.id,
        fare: arret.fare,
      };
    }),
  });
  return toReservePayload(saisie, {
    policyVersion: "TEST",
    termsText: "Conditions de voyage de test",
  });
}

/** Groupe de n passagers : le premier est le réservataire. */
export function groupe(n: number, tel: string, nom = "Passager"): Passager[] {
  return Array.from({ length: n }, (_, i) => ({ nom: `${nom} ${"ABCDE"[i]!}`, tel }));
}
