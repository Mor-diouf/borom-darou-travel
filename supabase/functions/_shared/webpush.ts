/**
 * Notifications du navigateur (norme « Web Push »), sans compte ni service payant.
 * Le téléphone donne une adresse et deux clés ; on y envoie un message chiffré que
 * lui seul peut lire. RFC 8291 (chiffrement) et RFC 8292 (signature « VAPID »).
 */
import type { Fetch } from "./wave.ts";

/** Un navigateur inscrit : ce que PushManager.subscribe() renvoie, sans détour. */
export interface Appareil {
  endpoint: string;
  p256dh: string;
  auth: string;
}

/** Clés du site, créées une seule fois et gardées dans le Vault de Supabase. */
export interface ClesPush {
  /** Donnée aux navigateurs, qui n'acceptent ensuite que nos messages. */
  publique: string;
  privee: JsonWebKey;
}

/**
 * Seuls services acceptés. L'adresse vient du téléphone : sans cette liste, on
 * pourrait nous faire appeler n'importe quel serveur.
 */
const SERVICES =
  /^(fcm\.googleapis\.com|jmt17\.google\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*notify\.windows\.com|([a-z0-9-]+\.)*push\.apple\.com)$/;

export function lireAppareil(jeton: string): Appareil | null {
  try {
    const { endpoint, p256dh, auth } = JSON.parse(jeton) as Partial<Appareil>;
    const url = new URL(endpoint!);
    if (url.protocol !== "https:" || url.port !== "" || !SERVICES.test(url.hostname)) return null;
    if (deBase64(p256dh!).length !== 65 || deBase64(auth!).length !== 16) return null;
    return { endpoint: url.href, p256dh: p256dh!, auth: auth! };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Octets
// ---------------------------------------------------------------------------
type Octets = Uint8Array<ArrayBuffer>;
const texte = (s: string): Octets => new TextEncoder().encode(s) as Octets;

export function enBase64(o: Uint8Array): string {
  return btoa(String.fromCharCode(...o))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

export function deBase64(s: string): Octets {
  const brut = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(brut, (c) => c.charCodeAt(0));
}

function coller(...morceaux: Uint8Array[]): Octets {
  const tout = new Uint8Array(morceaux.reduce((n, m) => n + m.length, 0));
  let i = 0;
  for (const m of morceaux) {
    tout.set(m, i);
    i += m.length;
  }
  return tout;
}

// ---------------------------------------------------------------------------
// Clés
// ---------------------------------------------------------------------------
const ECDSA = { name: "ECDSA", namedCurve: "P-256" };
const ECDH = { name: "ECDH", namedCurve: "P-256" };

export async function creerCles(): Promise<ClesPush> {
  const paire = (await crypto.subtle.generateKey(ECDSA, true, ["sign", "verify"])) as CryptoKeyPair;
  return {
    publique: enBase64(new Uint8Array(await crypto.subtle.exportKey("raw", paire.publicKey))),
    privee: await crypto.subtle.exportKey("jwk", paire.privateKey),
  };
}

/** Prouve au service de notification que le message vient bien de notre site. */
async function signature(cles: ClesPush, endpoint: string, contact: string): Promise<string> {
  const cle = await crypto.subtle.importKey("jwk", cles.privee, ECDSA, false, ["sign"]);
  const partie = (o: object) => enBase64(texte(JSON.stringify(o)));
  const contenu = `${partie({ typ: "JWT", alg: "ES256" })}.${partie({
    aud: new URL(endpoint).origin,
    exp: Math.floor(Date.now() / 1000) + 12 * 3600,
    sub: contact,
  })}`;
  const sceau = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, cle, texte(contenu));
  return `vapid t=${contenu}.${enBase64(new Uint8Array(sceau))}, k=${cles.publique}`;
}

// ---------------------------------------------------------------------------
// Chiffrement (RFC 8291, « aes128gcm »)
// ---------------------------------------------------------------------------
async function deriver(sel: Octets, secret: Octets, info: Octets, octets: number) {
  const cle = await crypto.subtle.importKey("raw", secret, "HKDF", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "HKDF", hash: "SHA-256", salt: sel, info },
    cle,
    octets * 8,
  );
  return new Uint8Array(bits);
}

/** `fixe` : clés et sel imposés, seulement pour vérifier l'exemple de la norme. */
export async function chiffrer(
  message: string,
  appareil: Appareil,
  fixe?: { paire: CryptoKeyPair; sel: Octets },
): Promise<Octets> {
  const paire =
    fixe?.paire ?? ((await crypto.subtle.generateKey(ECDH, true, ["deriveBits"])) as CryptoKeyPair);
  const sel = fixe?.sel ?? crypto.getRandomValues(new Uint8Array(16));
  const sienne = deBase64(appareil.p256dh);
  const notre = new Uint8Array(await crypto.subtle.exportKey("raw", paire.publicKey));

  const partage = await crypto.subtle.deriveBits(
    { name: "ECDH", public: await crypto.subtle.importKey("raw", sienne, ECDH, false, []) },
    paire.privateKey,
    256,
  );
  const secret = await deriver(
    deBase64(appareil.auth),
    new Uint8Array(partage),
    coller(texte("WebPush: info\0"), sienne, notre),
    32,
  );
  const cle = await deriver(sel, secret, texte("Content-Encoding: aes128gcm\0"), 16);
  const iv = await deriver(sel, secret, texte("Content-Encoding: nonce\0"), 12);

  const chiffre = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    await crypto.subtle.importKey("raw", cle, "AES-GCM", false, ["encrypt"]),
    coller(texte(message), new Uint8Array([2])), // 2 : dernier morceau
  );
  // En-tête : sel, taille d'un morceau (4096), longueur puis valeur de notre clé
  return coller(sel, new Uint8Array([0, 0, 16, 0, notre.length]), notre, new Uint8Array(chiffre));
}

// ---------------------------------------------------------------------------
// Envoi
// ---------------------------------------------------------------------------
/** Ce que le navigateur affiche (public/sw.js). */
export interface Notification {
  titre: string;
  texte: string;
  /** Page ouverte au toucher. */
  page: string;
  /** Deux notifications du même nom se remplacent. */
  nom: string;
}

/** « perdu » : l'appareil n'existe plus (site désinstallé, autorisation retirée). */
export async function envoyerPush(
  cles: ClesPush,
  contact: string,
  fetch: Fetch,
  appareil: Appareil,
  n: Notification,
): Promise<"envoye" | "perdu"> {
  const r = await fetch(appareil.endpoint, {
    method: "POST",
    headers: {
      Authorization: await signature(cles, appareil.endpoint, contact),
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      TTL: "86400", // téléphone éteint : gardé un jour
      Urgency: "high",
    },
    body: await chiffrer(JSON.stringify(n), appareil),
    redirect: "manual",
  });
  if (r.ok) return "envoye";
  if (r.status === 404 || r.status === 410) return "perdu";
  const service = new URL(appareil.endpoint).hostname;
  throw new Error(`${service} : ${r.status} ${(await r.text()).slice(0, 200)}`);
}
