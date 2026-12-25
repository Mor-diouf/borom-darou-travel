/** Demande de réservation telle que l'envoie le site. Commun aux tests SQL et en ligne. */
import { randomUUID } from "node:crypto";

import type { PublicTripDetail } from "@/lib/domain/public-types";
import { reservationInputSchema, toReservePayload } from "@/lib/domain/schemas/reservation";
import { boardingPoints, dropoffPoints } from "@/lib/domain/wizard";

export interface Passager {
  nom: string;
  tel: string;
  /** Kaolack par défaut. */
  arret?: string;
  /** Point de l'arrêt : montée à l'aller, descente au retour. Le premier par défaut. */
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
      const montees = boardingPoints(fiche, arret.id);
      const descentes = dropoffPoints(fiche, arret.id);
      const choisi = [...montees, ...descentes].find((b) => b.name === p.point);
      const montee = montees.find((b) => b === choisi) ?? montees[0]!;
      const descente = descentes.find((b) => b === choisi) ?? descentes[0];
      return {
        fullName: p.nom,
        phone: p.tel,
        stopId: arret.id,
        boardingPointId: montee.id,
        dropoffPointId: descente?.id ?? null,
        fare: (descente ?? montee).fare ?? arret.fare,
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
