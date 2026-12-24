"use server";

import { updateTag } from "next/cache";
import { z } from "zod";

import { fail, ok, type ActionResult } from "@/lib/domain/action-result";
import { saltedHash } from "@/lib/security/hash";
import { RATINGS_TAG } from "@/lib/server/data/public";
import { serverEnv } from "@/lib/server/env";
import { clientIp, LIMITS, TOO_MANY, withinLimits } from "@/lib/server/rate-limit";
import { adminClient } from "@/lib/server/supabase/admin";

const schema = z.object({
  score: z.number().int().min(1).max(5),
  /** Jeton aléatoire gardé dans le navigateur : un vote par navigateur. */
  token: z.string().min(16).max(100),
});

/** Note de 1 à 5 étoiles, anonyme (empreinte salée du jeton du navigateur). */
export async function rateAction(
  input: z.input<typeof schema>,
): Promise<ActionResult<{ duplicate: boolean }>> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return fail("BDT_INVALID_INPUT", "Choisissez de 1 à 5 étoiles.");
  if (!(await withinLimits([LIMITS.ratingIp(await clientIp())]))) {
    return fail("RATE_LIMITED", TOO_MANY);
  }
  const { data, error } = await adminClient().rpc("submit_rating", {
    p_voter_hash: saltedHash(parsed.data.token, serverEnv().VOTE_SALT),
    p_score: parsed.data.score,
  });
  if (error) return fail("UNKNOWN", "Enregistrement impossible. Réessayez plus tard.");
  updateTag(RATINGS_TAG);
  return ok({ duplicate: data === "duplicate" });
}
