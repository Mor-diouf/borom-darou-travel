/**
 * WhatsApp automatique (facultatif), par l'API de Meta. Meta n'accepte que des
 * messages écrits d'avance et approuvés (« modèles ») : docs/NOTIFICATIONS.md.
 */
import type { Env } from "./supabase.ts";
import type { Fetch } from "./wave.ts";

const adresse = (env: Env, suite = "") =>
  `https://graph.facebook.com/${env.WA_VERSION || "v27.0"}/${env.WA_PHONE_ID}${suite}`;

export function whatsappPret(env: Env): boolean {
  return Boolean(
    env.WA_TOKEN && env.WA_PHONE_ID && env.WA_CODE_TEMPLATE && env.WA_VALIDATION_TEMPLATE,
  );
}

/** Envoie un modèle à un numéro sénégalais (9 chiffres). Renvoie l'identifiant du message. */
async function envoyerModele(
  env: Env,
  fetch: Fetch,
  telephone: string,
  modele: string,
  composants: object[],
): Promise<string> {
  if (!whatsappPret(env)) throw new Error("WhatsApp : secrets WA_… absents.");
  const r = await fetch(adresse(env, "/messages"), {
    method: "POST",
    headers: { Authorization: `Bearer ${env.WA_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: `221${telephone}`,
      type: "template",
      template: {
        name: modele,
        language: { code: env.WA_LANGUAGE || "fr" },
        ...(composants.length > 0 && { components: composants }),
      },
    }),
  });
  const reponse = await r.text();
  if (!r.ok) throw new Error(`WhatsApp : ${r.status} ${reponse.slice(0, 300)}`);
  const { messages } = JSON.parse(reponse) as { messages?: { id: string }[] };
  return messages?.[0]?.id ?? "";
}

/** « Votre réservation est validée » : un modèle sans variable. */
export const envoyerValidation = (env: Env, fetch: Fetch, telephone: string) =>
  envoyerModele(env, fetch, telephone, env.WA_VALIDATION_TEMPLATE!, []);

/** Modèle d'authentification : le code va dans le texte ET dans le bouton « Copier ». */
export const envoyerCode = (env: Env, fetch: Fetch, telephone: string, code: string) => {
  const parameters = [{ type: "text", text: code }];
  return envoyerModele(env, fetch, telephone, env.WA_CODE_TEMPLATE!, [
    { type: "body", parameters },
    { type: "button", sub_type: "url", index: "0", parameters },
  ]);
};

/** Le jeton et le numéro sont-ils acceptés par Meta ? N'envoie rien. */
export async function verifierWhatsapp(env: Env, fetch: Fetch): Promise<boolean> {
  const r = await fetch(adresse(env, "?fields=id"), {
    headers: { Authorization: `Bearer ${env.WA_TOKEN}` },
  });
  if (!r.ok) console.error(`WhatsApp : ${r.status} ${(await r.text()).slice(0, 300)}`);
  return r.ok;
}
