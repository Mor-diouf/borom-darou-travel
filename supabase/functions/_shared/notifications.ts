/**
 * Fonction « notifications ». Corps : { action, … }
 *   envoyer   appelée par la base : envoie les messages en file. Ouverte à tous,
 *             sans risque : elle ne reçoit rien, et un message ne part qu'une fois.
 *   cle       le site demande la clé publique avant d'inscrire un appareil
 *   essai     un membre de l'équipe reçoit une notification d'essai
 *   code      après une réservation : le code part aussi par WhatsApp
 *   oublie    code oublié : un nouveau code part par WhatsApp
 *   whatsapp  réglages : WhatsApp est-il prêt ?
 */
import { CORS, json, roleEquipe, rpc, UUID, type Env } from "./supabase.ts";
import type { Fetch } from "./wave.ts";
import { creerCles, envoyerPush, lireAppareil, type ClesPush } from "./webpush.ts";
import { envoyerCode, envoyerValidation, verifierWhatsapp, whatsappPret } from "./whatsapp.ts";

/** Un message pris dans la file (system_claim_messages). */
interface Message {
  id: number;
  kind: "new_booking" | "booking_validated" | "booking_refused" | "booking_expired";
  booking_id: string;
  body: string;
  tokens: string[] | null;
  phone: string | null;
}

const TITRES: Record<Message["kind"], string> = {
  new_booking: "Nouvelle réservation",
  booking_validated: "Billet prêt",
  booking_refused: "Réservation refusée",
  booking_expired: "Réservation expirée",
};

const refus = (code: string): Response => json({ ok: false, code });

/** Donne notre adresse à la base et lit les clés, créées au tout premier appel. */
async function preparer(env: Env, fetch: Fetch): Promise<ClesPush> {
  const p_url = `${env.SUPABASE_URL}/functions/v1/notifications`;
  const cles = await rpc<ClesPush | null>(env, fetch, "system_setup_push", { p_url });
  return (
    cles ?? rpc<ClesPush>(env, fetch, "system_setup_push", { p_url, p_keys: await creerCles() })
  );
}

/** Adresse à qui les services de notification peuvent écrire en cas de problème. */
const contact = (env: Env) => env.SITE_URL || env.SUPABASE_URL!;

async function envoyerMessage(env: Env, fetch: Fetch, cles: ClesPush, m: Message) {
  if (m.phone) {
    return { p_provider_id: await envoyerValidation(env, fetch, m.phone) };
  }
  const jetons = m.tokens ?? [];
  const resultats = await Promise.allSettled(
    jetons.map((jeton) => {
      const appareil = lireAppareil(jeton);
      if (!appareil) return "perdu" as const;
      return envoyerPush(cles, contact(env), fetch, appareil, {
        titre: TITRES[m.kind],
        // « Nouvelle réservation · 2 passagers… » : le début est déjà dans le titre.
        texte: m.body.replace(/^Nouvelle réservation · /, ""),
        page: m.kind === "new_booking" ? "/admin" : "/mes-billets",
        nom: `${m.kind}:${m.booking_id}`,
      });
    }),
  );
  const erreur = resultats.find((r) => r.status === "rejected");
  const recus = resultats.filter((r) => r.status === "fulfilled" && r.value === "envoye").length;
  // Un appareil prévenu suffit : recommencer dérangerait deux fois les autres.
  if (erreur && recus === 0) throw erreur.reason;
  if (erreur) console.warn((erreur.reason as Error).message);
  return {
    p_invalid_tokens: jetons.filter((_, i) => {
      const r = resultats[i]!;
      return r.status === "fulfilled" && r.value === "perdu";
    }),
  };
}

/** Vide la file, par lots de 20. Un échec est noté : la base réessaie 3 fois au plus. */
async function envoyer(env: Env, fetch: Fetch): Promise<Response> {
  const cles = await preparer(env, fetch);
  for (const p_channel of ["push", "whatsapp"]) {
    let lot: Message[];
    do {
      lot = await rpc<Message[]>(env, fetch, "system_claim_messages", { p_channel });
      await Promise.all(
        lot.map(async (m) => {
          const fin = await envoyerMessage(env, fetch, cles, m).then(
            (r) => ({ p_ok: true, ...r }),
            (e: Error) => (console.error(e.message), { p_ok: false, p_error: e.message }),
          );
          await rpc(env, fetch, "system_finish_message", { p_id: m.id, ...fin });
        }),
      );
    } while (lot.length === 20);
  }
  return json({ ok: true });
}

async function essai(env: Env, fetch: Fetch, autorisation: string | null, jeton: unknown) {
  if (!(await roleEquipe(env, fetch, autorisation))) return refus("BDT_FORBIDDEN");
  const appareil = typeof jeton === "string" ? lireAppareil(jeton) : null;
  if (!appareil) return refus("BDT_INVALID_INPUT");
  const r = await envoyerPush(await preparer(env, fetch), contact(env), fetch, appareil, {
    titre: "Les notifications marchent",
    texte: "Vous serez prévenu ici à chaque nouvelle réservation.",
    page: "/admin",
    nom: "essai",
  });
  return r === "envoye" ? json({ ok: true }) : refus("BDT_PUSH_UNAVAILABLE");
}

/** Le code n'est accepté que s'il est bien celui de cette réservation. */
async function code(env: Env, fetch: Fetch, c: Record<string, unknown>) {
  if (
    typeof c.session !== "string" ||
    typeof c.code !== "string" ||
    !UUID.test(`${c.booking_id}`)
  ) {
    return refus("BDT_INVALID_INPUT");
  }
  const telephone = await rpc<string | null>(env, fetch, "system_code_recipient", {
    p_session: c.session,
    p_booking_id: c.booking_id,
    p_code: c.code,
  });
  if (telephone) await envoyerCode(env, fetch, telephone, c.code);
  return json({ ok: true });
}

/**
 * La réponse part avant l'envoi, et elle est la même que le numéro existe ou non :
 * ni le texte ni la durée ne disent qui a réservé.
 */
async function oublie(env: Env, fetch: Fetch, telephone: unknown, ip: string, apres: Apres) {
  const r = await rpc<
    { ok: false; code: string } | { ok: true; code?: string; booking_ids?: string[] }
  >(env, fetch, "system_recover_code", { p_phone: `${telephone}`, p_ip: ip });
  if (!r.ok) return refus(r.code);
  const { code: nouveau, booking_ids: p_booking_ids } = r;
  if (nouveau) {
    apres(
      envoyerCode(env, fetch, `${telephone}`, nouveau)
        // L'ancien code reste valable tant que WhatsApp n'a pas accepté le message.
        .then(() => rpc(env, fetch, "system_apply_code", { p_booking_ids, p_code: nouveau }))
        .catch((e: Error) => console.error(e.message)),
    );
  }
  return json({ ok: true });
}

async function whatsapp(env: Env, fetch: Fetch, autorisation: string | null) {
  const role = await roleEquipe(env, fetch, autorisation);
  if (role !== "owner") return refus(role ? "BDT_OWNER_ONLY" : "BDT_FORBIDDEN");
  const pret = whatsappPret(env);
  return json({ ok: true, secrets: pret, accepte: pret && (await verifierWhatsapp(env, fetch)) });
}

/** Termine un travail après avoir répondu. */
export type Apres = (travail: Promise<unknown>) => void;

export async function handleNotifications(
  req: Request,
  env: Env,
  fetch: Fetch,
  apres: Apres,
): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return json({ ok: false, code: "BDT_INVALID_INPUT" }, 405);
  const c = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  const autorisation = req.headers.get("authorization");
  try {
    switch (c.action) {
      case "envoyer":
        return await envoyer(env, fetch);
      case "cle":
        return json({ ok: true, cle: (await preparer(env, fetch)).publique });
      case "essai":
        return await essai(env, fetch, autorisation, c.appareil);
      case "code":
        return await code(env, fetch, c);
      case "oublie": {
        // Même règle que private.client_ip() : la dernière adresse, posée par Supabase.
        const ip =
          req.headers.get("cf-connecting-ip") ??
          req.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() ??
          "";
        return await oublie(env, fetch, c.telephone, ip, apres);
      }
      case "whatsapp":
        return await whatsapp(env, fetch, autorisation);
      default:
        return refus("BDT_INVALID_INPUT");
    }
  } catch (e) {
    console.error((e as Error).message);
    return refus("BDT_PUSH_UNAVAILABLE");
  }
}
