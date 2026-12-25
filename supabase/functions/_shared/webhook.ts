/**
 * Appelée par Wave à chaque paiement. Wave attend une réponse 2xx en moins de
 * 5 secondes ; sinon il renvoie le même message plus tard, pendant 3 jours. Le
 * recevoir deux fois ne pose pas de problème : system_wave_paid ne compte que la
 * première.
 */
import { json, rpc, UUID, type Env } from "./supabase.ts";
import { paidAmount, verifySignature, type Fetch, type WaveSession } from "./wave.ts";

export async function handleWebhook(
  req: Request,
  env: Env,
  fetch: Fetch,
  maintenant = new Date(),
): Promise<Response> {
  if (req.method !== "POST") return json({ error: "POST attendu" }, 405);
  if (!env.WAVE_WEBHOOK_SECRET) {
    console.error("WAVE_WEBHOOK_SECRET absent.");
    return json({ error: "non configuré" }, 500);
  }
  // La signature porte sur le texte exact du message : on le lit avant de l'analyser.
  const corps = await req.text();
  const signature = req.headers.get("wave-signature");
  if (!(await verifySignature(env.WAVE_WEBHOOK_SECRET, signature, corps, maintenant))) {
    return json({ error: "signature refusée" }, 401);
  }

  const message = JSON.parse(corps) as { type?: string; data?: WaveSession };
  const s = message.data;
  const montant = message.type === "checkout.session.completed" && s ? paidAmount(s) : null;
  // Message d'essai, paiement échoué, ou paiement étranger au site : rien à faire.
  if (!s || montant === null || !UUID.test(s.client_reference ?? "")) return json({ ok: true });

  try {
    const r = await rpc<{ known: boolean; problem?: string | null }>(
      env,
      fetch,
      "system_wave_paid",
      {
        p_payment_id: s.client_reference,
        p_session_id: s.id,
        p_amount: montant,
        p_transaction_id: s.transaction_id,
        p_paid_at: s.when_completed ?? maintenant.toISOString(),
      },
    );
    if (r.problem) console.warn(`Paiement ${s.id} à traiter à la main : ${r.problem}`);
    return json({ ok: true });
  } catch (e) {
    console.error((e as Error).message);
    return json({ error: "réessayer" }, 500); // Wave renverra le message
  }
}
