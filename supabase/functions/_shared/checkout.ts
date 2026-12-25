/**
 * Appelée par le site. Corps : { action, session, booking_id, app }
 *   payer     ouvre (ou retrouve) la page de paiement Wave → { ok, url }
 *   verifier  l'étudiant revient de Wave : on demande à Wave ce qu'il en est,
 *             sans attendre son message → { ok, paid }
 *   tester    réglages de l'organisateur : les clés sont-elles bonnes ?
 * En cas de refus : { ok: false, code: "BDT_…" }, comme les fonctions passenger_*.
 */
import { cleSecrete, CORS, json, requete, rpc, UUID, type Env } from "./supabase.ts";
import {
  checkKey,
  createSession,
  expireSession,
  getSession,
  paidAmount,
  type Fetch,
} from "./wave.ts";

interface Refus {
  ok: false;
  code: string;
}
type Preparation =
  | Refus
  | { ok: true; amount: number; url: string; close: string[] }
  | { ok: true; amount: number; payment_id: string; url?: undefined; close: string[] };
type Sessions =
  Refus | { ok: true; paid: boolean; sessions: { payment_id: string; session_id: string }[] };

const refus = (code: string): Response => json({ ok: false, code });

async function payer(env: Env, fetch: Fetch, session: string, booking: string, app: boolean) {
  const cle = env.WAVE_API_KEY;
  if (!cle || !env.SITE_URL) throw new Error("WAVE_API_KEY ou SITE_URL absent.");
  const p = await rpc<Preparation>(env, fetch, "system_wave_prepare", {
    p_session: session,
    p_booking_id: booking,
  });
  if (!p.ok) return json(p);
  if (p.url !== undefined) return json({ ok: true, url: p.url });

  // Anciennes pages (montant changé) : si la fermeture échoue, tant pis, un
  // paiement au mauvais montant sera signalé à l'organisateur.
  await Promise.allSettled(p.close.map((id) => expireSession(cle, fetch, id)));

  // Depuis l'application, Wave revient dans le navigateur, où l'étudiant n'est pas
  // connecté : une page simple lui dit de retourner dans l'application.
  const retour = `${env.SITE_URL}/paiement/${app ? "merci" : booking}`;
  try {
    const s = await createSession(cle, fetch, {
      amount: p.amount,
      reference: p.payment_id,
      successUrl: `${retour}?retour=ok`,
      errorUrl: `${retour}?retour=echec`,
    });
    await rpc(env, fetch, "system_wave_opened", {
      p_payment_id: p.payment_id,
      p_session_id: s.id,
      p_launch_url: s.wave_launch_url,
      p_expires_at: s.when_expires,
    });
    return json({ ok: true, url: s.wave_launch_url });
  } catch (e) {
    await rpc(env, fetch, "system_wave_closed", { p_payment_id: p.payment_id });
    throw e;
  }
}

async function verifier(env: Env, fetch: Fetch, session: string, booking: string) {
  const cle = env.WAVE_API_KEY;
  if (!cle) throw new Error("WAVE_API_KEY absent.");
  const r = await rpc<Sessions>(env, fetch, "system_wave_sessions", {
    p_session: session,
    p_booking_id: booking,
  });
  if (!r.ok) return json(r);
  let paid = r.paid;
  for (const { payment_id, session_id } of r.sessions) {
    const s = await getSession(cle, fetch, session_id);
    const montant = paidAmount(s);
    if (montant !== null) {
      await rpc(env, fetch, "system_wave_paid", {
        p_payment_id: payment_id,
        p_session_id: s.id,
        p_amount: montant,
        p_transaction_id: s.transaction_id,
        p_paid_at: s.when_completed ?? new Date().toISOString(),
      });
      paid = true;
    } else if (s.checkout_status === "expired") {
      await rpc(env, fetch, "system_wave_closed", { p_payment_id: payment_id });
    }
  }
  return json({ ok: true, paid });
}

/** Réservé au responsable (owner) : son compte est vérifié auprès de Supabase. */
async function tester(env: Env, fetch: Fetch, autorisation: string | null) {
  const compte = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: cleSecrete(env), Authorization: autorisation ?? "" },
  });
  if (!compte.ok) return refus("BDT_FORBIDDEN");
  const { id } = (await compte.json()) as { id: string };
  const roles = UUID.test(id)
    ? await requete<{ role: string }[]>(
        env,
        fetch,
        `admins?select=role&user_id=eq.${id}&is_active=is.true`,
      )
    : [];
  if (roles[0]?.role !== "owner") return refus("BDT_OWNER_ONLY");

  const cle = env.WAVE_API_KEY
    ? await checkKey(env.WAVE_API_KEY, fetch).then(
        () => "ok",
        (e: Error) => (console.error(e.message), "refusee"),
      )
    : "absente";
  return json({
    ok: true,
    cle,
    webhook: Boolean(env.WAVE_WEBHOOK_SECRET),
    site: /^https:\/\/[^/]+$/.test(env.SITE_URL ?? ""),
  });
}

export async function handleCheckout(req: Request, env: Env, fetch: Fetch): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return json({ ok: false, code: "BDT_INVALID_INPUT" }, 405);
  try {
    const c = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (c?.action === "tester") return await tester(env, fetch, req.headers.get("authorization"));
    const { session, booking_id } = c ?? {};
    if (typeof session !== "string" || typeof booking_id !== "string" || !UUID.test(booking_id)) {
      return refus("BDT_INVALID_INPUT");
    }
    if (c?.action === "payer") return await payer(env, fetch, session, booking_id, c.app === true);
    if (c?.action === "verifier") return await verifier(env, fetch, session, booking_id);
    return refus("BDT_INVALID_INPUT");
  } catch (e) {
    console.error((e as Error).message);
    return refus("BDT_WAVE_UNAVAILABLE");
  }
}
