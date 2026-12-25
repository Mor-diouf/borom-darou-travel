import { isNative } from "./native";
import { notificationsRpc } from "./rpc";

/**
 * Notifications du navigateur (norme Web Push, sans service extérieur à configurer).
 *   ok       possible, accordée ou non
 *   iphone   il faut d'abord ajouter le site à l'écran d'accueil
 *   refusee  bloquées par la personne dans son navigateur
 *   non      navigateur trop ancien, ou application Android (phase 7)
 */
export type PushSupport = "ok" | "iphone" | "refusee" | "non";

export function pushSupport(): PushSupport {
  if (isNative) return "non";
  if (!("serviceWorker" in navigator && "PushManager" in window && "Notification" in window)) {
    // « standalone » n'existe que sur iPhone et iPad.
    return "standalone" in navigator && !navigator.standalone ? "iphone" : "non";
  }
  return Notification.permission === "denied" ? "refusee" : "ok";
}

let cle: Promise<string> | null = null;

/** Clé publique du serveur, demandée une seule fois par visite. */
export function pushKey(): Promise<string> {
  cle ??= notificationsRpc<{ cle: string }>("cle").then((r) => r.cle);
  cle.catch(() => (cle = null)); // panne : on redemandera
  return cle;
}

/** Après un appui : demande l'accord, puis inscrit l'appareil. Renvoie son jeton. */
export async function subscribePush(): Promise<string> {
  // La question d'abord : sur iPhone, elle doit suivre l'appui sans attendre le réseau.
  if ((await Notification.requestPermission()) !== "granted") {
    throw new Error("Le navigateur n'a pas l'autorisation d'envoyer des notifications.");
  }
  return inscrire();
}

/**
 * À l'ouverture du site : le jeton du moment, renouvelé si le navigateur l'a
 * perdu ou changé. null si l'accord a été retiré.
 */
export async function currentPush(): Promise<string | null> {
  return pushSupport() === "ok" && Notification.permission === "granted" ? inscrire() : null;
}

export async function unsubscribePush(): Promise<void> {
  const site = await navigator.serviceWorker?.getRegistration();
  const inscription = await site?.pushManager.getSubscription();
  await inscription?.unsubscribe();
}

async function inscrire(): Promise<string> {
  const applicationServerKey = await pushKey();
  await navigator.serviceWorker.register("/sw.js");
  const { pushManager } = await navigator.serviceWorker.ready;
  let inscription = await pushManager.getSubscription();
  if (inscription && base64url(inscription.options.applicationServerKey) !== applicationServerKey) {
    await inscription.unsubscribe(); // faite avec une ancienne clé
    inscription = null;
  }
  inscription ??= await pushManager
    .subscribe({ userVisibleOnly: true, applicationServerKey })
    .catch(() => {
      throw new Error("Ce navigateur n'a pas pu activer les notifications. Essayez avec Chrome.");
    });
  const { endpoint, keys } = inscription.toJSON();
  // Forme lue par la fonction en ligne (supabase/functions/_shared/webpush.ts)
  return JSON.stringify({ endpoint, p256dh: keys!.p256dh, auth: keys!.auth });
}

/** Même écriture que la clé du serveur : base 64 « URL », sans « = ». */
function base64url(octets: ArrayBuffer | null): string {
  return btoa(String.fromCharCode(...new Uint8Array(octets ?? [])))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}
