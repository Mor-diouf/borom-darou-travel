/**
 * Validation d'une réservation envoyée par l'assistant (Server Action
 * reserveAction). Les mêmes contrôles sont refaits en SQL par
 * passenger_reserve() : ce schéma sert à renvoyer vite un message clair et à
 * ne jamais transmettre de données mal formées à la base.
 */
import { z } from "zod";

import { normalizeName, normalizePhone } from "../identity";
import { PAYMENT_METHODS } from "../types";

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
  fare: z.number().int().positive(),
  requestedSeat: z.number().int().min(1).max(200).nullable(),
});

export const reservationInputSchema = z
  .object({
    tripId: uuid,
    bookerName: nom(100),
    bookerPhone: telephone,
    method: z.enum(PAYMENT_METHODS, { error: "Choisissez un moyen de paiement." }),
    plan: z.enum(["full", "deposit"]),
    accept: z.literal(true, { error: "Veuillez lire et accepter les conditions de voyage." }),
    /** Case « J'ai compris » de la règle des 5 minutes. */
    understood: z.literal(true, {
      error: "Cochez « J'ai compris » sous la règle des 5 minutes.",
    }),
    collectiveConsent: z.boolean(),
    wantsCodeByWhatsapp: z.boolean(),
    expectWaitlist: z.boolean(),
    passengers: z
      .array(passengerInputSchema)
      .min(1, { error: "Ajoutez au moins un passager." })
      .max(5, { error: "Une réservation compte au plus cinq passagers." }),
    /** Champ piège invisible : rempli seulement par un robot. */
    website: z.string().max(200).optional().default(""),
    /** Ouverture du formulaire (ms) : un envoi en moins de 3 s vient d'un robot. */
    startedAt: z.number().int().nonnegative(),
  })
  .superRefine((v, ctx) => {
    const first = v.passengers[0];
    if (
      first &&
      (first.phone !== v.bookerPhone ||
        normalizeName(first.fullName) !== normalizeName(v.bookerName))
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
      const cle = `${p.phone}|${normalizeName(p.fullName)}`;
      if (vus.has(cle)) {
        ctx.addIssue({
          code: "custom",
          path: ["passengers", i],
          message: "Ce passager figure deux fois dans le groupe.",
        });
      }
      vus.add(cle);
    });
    const sieges = v.passengers.map((p) => p.requestedSeat).filter((s) => s !== null);
    if (new Set(sieges).size !== sieges.length) {
      ctx.addIssue({
        code: "custom",
        path: ["passengers"],
        message: "Ce siège est déjà choisi dans votre groupe.",
      });
    }
  });

export type ReservationInput = z.input<typeof reservationInputSchema>;
export type ReservationData = z.output<typeof reservationInputSchema>;

/** Délai minimal de remplissage (anti-robot). */
export const MIN_FILL_MS = 3000;

/** Indices d'un robot : champ piège rempli ou formulaire envoyé trop vite. */
export function looksLikeBot(v: Pick<ReservationData, "website" | "startedAt">, nowMs: number) {
  return v.website.trim() !== "" || nowMs - v.startedAt < MIN_FILL_MS;
}

/** Charge utile attendue par passenger_reserve(p_payload). */
export function toReservePayload(
  v: ReservationData,
  consent: { policyVersion: string; termsText: string },
) {
  return {
    trip_id: v.tripId,
    booker_name: v.bookerName,
    booker_phone: v.bookerPhone,
    method: v.method,
    plan: v.expectWaitlist ? "full" : v.plan,
    policy_version: consent.policyVersion,
    terms_text: consent.termsText,
    accept: true,
    collective_consent: v.passengers.length > 1 && v.collectiveConsent,
    wants_code_by_whatsapp: v.wantsCodeByWhatsapp,
    expect_waitlist: v.expectWaitlist,
    passengers: v.passengers.map((p) => ({
      full_name: p.fullName,
      phone: p.phone,
      stop_id: p.stopId,
      boarding_point_id: p.boardingPointId,
      fare: p.fare,
      requested_seat: v.expectWaitlist ? null : p.requestedSeat,
    })),
  };
}

/** Premier message d'erreur lisible d'une validation Zod. */
export function firstIssue(e: z.ZodError): string {
  return e.issues[0]?.message ?? "Vérifiez les informations saisies.";
}
