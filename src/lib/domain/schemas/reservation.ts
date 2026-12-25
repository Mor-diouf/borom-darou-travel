/**
 * Contrôle d'une réservation avant son envoi à passenger_reserve(). La base
 * refait tous ces contrôles : ce schéma sert à afficher vite un message clair.
 */
import { z } from "zod";

import { identityKey, normalizePhone } from "../identity";

const uuid = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, {
  error: "Identifiant invalide.",
});

const telephone = z
  .string({ error: "Saisissez un numéro à 9 chiffres." })
  .transform(normalizePhone)
  .refine((v) => /^\d{9}$/.test(v), { error: "Saisissez un numéro à 9 chiffres." });

const nom = (max: number) =>
  z
    .string({ error: "Saisissez le prénom et le nom." })
    .transform((v) => v.trim().replace(/\s+/g, " "))
    .refine((v) => v.length >= 2 && v.length <= max, {
      error: "Saisissez le prénom et le nom.",
    });

export const passengerInputSchema = z.object({
  fullName: nom(90),
  phone: telephone,
  stopId: uuid,
  boardingPointId: uuid,
  /** Au retour : lieu précis où l'on descend, si l'arrêt en a. */
  dropoffPointId: uuid.nullable().default(null),
  fare: z.number().int().positive(),
});

export const reservationInputSchema = z
  .object({
    tripId: uuid,
    bookerName: nom(100),
    bookerPhone: telephone,
    accept: z.literal(true, { error: "Veuillez lire et accepter les conditions de voyage." }),
    collectiveConsent: z.boolean(),
    passengers: z
      .array(passengerInputSchema)
      .min(1, { error: "Ajoutez au moins un passager." })
      .max(5, { error: "Une réservation compte au plus cinq passagers." }),
    /** Même identifiant si la demande est renvoyée : une seule réservation est créée. */
    requestId: uuid,
    /** Champ piège invisible : rempli seulement par un robot. */
    website: z.string().max(200).optional().default(""),
  })
  .superRefine((v, ctx) => {
    const first = v.passengers[0];
    if (
      first &&
      identityKey(first.phone, first.fullName) !== identityKey(v.bookerPhone, v.bookerName)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["passengers", 0],
        message: "Le premier passager doit être le réservataire (même nom et même téléphone).",
      });
    }
    if (v.passengers.length > 1 && !v.collectiveConsent) {
      ctx.addIssue({
        code: "custom",
        path: ["collectiveConsent"],
        message: "Pour un groupe, confirmez que chaque passager accepte les conditions.",
      });
    }
    const vus = new Set<string>();
    v.passengers.forEach((p, i) => {
      const cle = identityKey(p.phone, p.fullName);
      if (vus.has(cle)) {
        ctx.addIssue({
          code: "custom",
          path: ["passengers", i],
          message: "Ce passager figure deux fois dans le groupe.",
        });
      }
      vus.add(cle);
    });
  });

export type ReservationInput = z.input<typeof reservationInputSchema>;
export type ReservationData = z.output<typeof reservationInputSchema>;

/** Données attendues par passenger_reserve(p_payload). */
export function toReservePayload(
  v: ReservationData,
  consent: { policyVersion: string; termsText: string },
) {
  return {
    request_id: v.requestId,
    trip_id: v.tripId,
    booker_name: v.bookerName,
    booker_phone: v.bookerPhone,
    policy_version: consent.policyVersion,
    terms_text: consent.termsText,
    accept: true,
    collective_consent: v.passengers.length > 1 && v.collectiveConsent,
    website: v.website,
    passengers: v.passengers.map((p) => ({
      full_name: p.fullName,
      phone: p.phone,
      stop_id: p.stopId,
      boarding_point_id: p.boardingPointId,
      dropoff_point_id: p.dropoffPointId,
      fare: p.fare,
    })),
  };
}

/** Premier message d'erreur lisible d'une validation Zod. */
export function firstIssue(e: z.ZodError): string {
  return e.issues[0]?.message ?? "Vérifiez les informations saisies.";
}
