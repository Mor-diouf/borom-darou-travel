"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { fail, fromDbError, ok, type ActionResult } from "@/lib/domain/action-result";
import { looksLikeCode, normalizeCode } from "@/lib/domain/codes";
import { normalizePhone } from "@/lib/domain/identity";
import { PAYMENT_METHODS } from "@/lib/domain/types";
import {
  addSessionBookings,
  clearSession,
  sessionHasBooking,
} from "@/lib/server/passenger-session";
import { clientIp, LIMITS, TOO_MANY, withinLimits } from "@/lib/server/rate-limit";
import { adminClient } from "@/lib/server/supabase/admin";

/**
 * Actions de « Mes billets ». Chaque action vérifie elle-même que la
 * réservation appartient à la session signée du navigateur : un identifiant
 * deviné ou recopié ne suffit pas.
 */

const uuid = z.string().regex(/^[0-9a-f-]{36}$/i);

export type LoginState = { message: string; phone: string } | null;

/** Connexion téléphone + code (formulaire, useActionState). */
export async function loginAction(_prev: LoginState, form: FormData): Promise<LoginState> {
  const phone = normalizePhone(String(form.get("phone") ?? ""));
  const code = String(form.get("code") ?? "").slice(0, 80);
  if (!/^\d{9}$/.test(phone)) return { message: "Saisissez un numéro à 9 chiffres.", phone };
  if (!looksLikeCode(code)) {
    return { message: "Le code ressemble à XXXX-XXXX (8 caractères).", phone };
  }

  const ip = await clientIp();
  if (!(await withinLimits([LIMITS.loginIp(ip), LIMITS.loginPhone(phone)]))) {
    return { message: TOO_MANY, phone };
  }

  const { data, error } = await adminClient().rpc("passenger_login", {
    p_phone: phone,
    p_code: normalizeCode(code),
  });
  if (error) return { message: "Service momentanément indisponible. Réessayez.", phone };
  const ids = (data ?? []) as string[];
  if (ids.length === 0) {
    return {
      message:
        "Téléphone ou code incorrect. Utilisez le numéro du réservataire (premier passager).",
      phone,
    };
  }
  await addSessionBookings(ids);
  redirect("/mes-billets");
}

export async function logoutAction(): Promise<void> {
  await clearSession();
  redirect("/mes-billets");
}

async function guard(bookingId: string): Promise<ActionResult | null> {
  if (!uuid.safeParse(bookingId).success || !(await sessionHasBooking(bookingId))) {
    return fail("SESSION", "Session expirée. Saisissez à nouveau votre téléphone et votre code.");
  }
  if (!(await withinLimits([LIMITS.booking(bookingId)]))) return fail("RATE_LIMITED", TOO_MANY);
  return null;
}

/** Choix ou changement de siège d'un passager de la réservation. */
export async function chooseSeatAction(
  bookingId: string,
  passengerId: string,
  seatNo: number,
): Promise<ActionResult<{ seatNo: number; seated: boolean }>> {
  const refus = await guard(bookingId);
  if (refus) return refus as ActionResult<never>;
  if (!uuid.safeParse(passengerId).success || !Number.isInteger(seatNo) || seatNo < 1) {
    return fail("BDT_INVALID_INPUT", "Choisissez un siège sur le plan.");
  }
  const { data, error } = await adminClient().rpc("passenger_choose_seat", {
    p_booking_id: bookingId,
    p_passenger_id: passengerId,
    p_seat_no: seatNo,
  });
  if (error) return fromDbError(error);
  refresh();
  const r = data as { seat_no: number; seated: boolean };
  return ok({ seatNo: r.seat_no, seated: r.seated });
}

const declarationSchema = z.object({
  bookingId: uuid,
  passengerIds: z.array(uuid).min(1, { error: "Cochez au moins un passager." }).max(5),
  method: z.enum(PAYMENT_METHODS),
  reference: z
    .string()
    .trim()
    .min(3, { error: "Saisissez la référence de la transaction." })
    .max(90, { error: "Référence trop longue." }),
});

/** « J'ai déjà payé » : signaler la référence d'un versement. */
export async function declarePaymentAction(
  input: z.input<typeof declarationSchema>,
): Promise<ActionResult<{ late: boolean }>> {
  const parsed = declarationSchema.safeParse(input);
  if (!parsed.success) {
    return fail("BDT_INVALID_INPUT", parsed.error.issues[0]?.message ?? "Vérifiez la saisie.");
  }
  const v = parsed.data;
  const refus = await guard(v.bookingId);
  if (refus) return refus as ActionResult<never>;
  const { data, error } = await adminClient().rpc("passenger_declare_payment", {
    p_booking_id: v.bookingId,
    p_passenger_ids: v.passengerIds,
    p_method: v.method,
    p_reference: v.reference,
  });
  if (error) return fromDbError(error);
  refresh();
  return ok({ late: Boolean((data as { is_late?: boolean }).is_late) });
}

export type ForgotState = { message: string } | null;

/**
 * « Code oublié » : en Phase 6, un nouveau code sera envoyé par WhatsApp au
 * numéro du réservataire uniquement (passenger_rotate_codes + file d'envoi),
 * avec une réponse toujours neutre. D'ici là, aucun code n'est régénéré
 * (l'ancien reste valable) et le passager appelle le responsable, qui peut
 * générer un nouveau code depuis l'administration après vérification.
 */
export async function forgotCodeAction(_prev: ForgotState, form: FormData): Promise<ForgotState> {
  const phone = normalizePhone(String(form.get("phone") ?? ""));
  if (!/^\d{9}$/.test(phone)) return { message: "Saisissez les 9 chiffres du réservataire." };
  return {
    message:
      "Le renvoi automatique du code par WhatsApp n'est pas encore disponible. Appelez le responsable : il vérifiera votre identité et vous donnera un nouveau code.",
  };
}
