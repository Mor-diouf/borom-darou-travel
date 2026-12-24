"use server";

import { POLICY_VERSION, termsText } from "@/lib/content/conditions";
import { fail, fromDbError, ok, type ActionResult } from "@/lib/domain/action-result";
import { fullBrand, type ReserveResult } from "@/lib/domain/public-types";
import {
  firstIssue,
  looksLikeBot,
  reservationInputSchema,
  toReservePayload,
} from "@/lib/domain/schemas/reservation";
import { getPublicSettings } from "@/lib/server/data/public";
import { addSessionBookings } from "@/lib/server/passenger-session";
import { clientIp, LIMITS, TOO_MANY, withinLimits } from "@/lib/server/rate-limit";
import { adminClient } from "@/lib/server/supabase/admin";

export interface ReserveSuccess {
  bookingId: string;
  /** Code confidentiel : affiché UNE seule fois, jamais stocké en clair. */
  code: string;
  waitlisted: boolean;
  payUntil: string | null;
}

/**
 * Réservation (ARCHITECTURE §9.1) : Zod → piège à robots et temps de
 * remplissage → limitation de débit → passenger_reserve → cookie « Mes billets ».
 * L'envoi du code par WhatsApp arrive en Phase 6.
 */
export async function reserveAction(input: unknown): Promise<ActionResult<ReserveSuccess>> {
  const parsed = reservationInputSchema.safeParse(input);
  if (!parsed.success) return fail("BDT_INVALID_INPUT", firstIssue(parsed.error));
  const v = parsed.data;

  // Robot : réponse neutre, rien n'est enregistré.
  if (looksLikeBot(v, Date.now())) {
    return fail("BOT", "Vérifiez les informations saisies puis réessayez dans quelques secondes.");
  }

  const ip = await clientIp();
  if (!(await withinLimits([LIMITS.reserveIp(ip), LIMITS.reservePhone(v.bookerPhone)]))) {
    return fail("RATE_LIMITED", TOO_MANY);
  }

  const settings = await getPublicSettings();
  const payload = toReservePayload(v, {
    policyVersion: POLICY_VERSION,
    termsText: termsText(settings, fullBrand(settings)),
  });

  const { data, error } = await adminClient().rpc("passenger_reserve", { p_payload: payload });
  if (error) return fromDbError(error);
  const r = data as ReserveResult;

  await addSessionBookings([r.booking_id]);
  return ok({
    bookingId: r.booking_id,
    code: r.code,
    waitlisted: r.waitlisted,
    payUntil: r.pay_until,
  });
}
