/** Chiffrement des notifications : l'exemple de la norme, au bit près. */
import { describe, expect, it } from "vitest";

import {
  chiffrer,
  creerCles,
  deBase64,
  enBase64,
  envoyerPush,
  lireAppareil,
} from "../../supabase/functions/_shared/webpush.ts";

/** RFC 8291, section 5. */
const NORME = {
  texte: "When I grow up, I want to be a watermelon",
  p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
  auth: "BTBZMqHH6r4Tts7J_aSIgg",
  publique:
    "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8",
  privee: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw",
  sel: "DGv6ra1nlYgDCS1FRnbzlw",
  message:
    "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
};
const ENDPOINT = "https://fcm.googleapis.com/fcm/send/abc";
const appareil = { endpoint: ENDPOINT, p256dh: NORME.p256dh, auth: NORME.auth };

it("chiffre comme l'exemple de la norme", async () => {
  const p = deBase64(NORME.publique);
  const ecdh = { name: "ECDH", namedCurve: "P-256" };
  const jwk = { kty: "EC", crv: "P-256", x: enBase64(p.slice(1, 33)), y: enBase64(p.slice(33)) };
  const paire = {
    publicKey: await crypto.subtle.importKey("raw", p, ecdh, true, []),
    privateKey: await crypto.subtle.importKey("jwk", { ...jwk, d: NORME.privee }, ecdh, false, [
      "deriveBits",
    ]),
  };
  const chiffre = await chiffrer(NORME.texte, appareil, { paire, sel: deBase64(NORME.sel) });
  expect(enBase64(chiffre)).toBe(NORME.message);
});

it("signe chaque envoi, et la signature se vérifie avec la clé publique", async () => {
  const cles = await creerCles();
  let entetes: Record<string, string> = {};
  const n = { titre: "t", texte: "x", page: "/", nom: "n" };
  const envoyer = (status: number) =>
    envoyerPush(
      cles,
      "https://site.test",
      async (_, init) => {
        entetes = init!.headers as Record<string, string>;
        return new Response(null, { status });
      },
      appareil,
      n,
    );

  expect(await envoyer(201)).toBe("envoye");
  const [, jeton, k] = /^vapid t=(.+), k=(.+)$/.exec(entetes.Authorization!)!;
  expect(k).toBe(cles.publique);
  const [entete, contenu, sceau] = jeton!.split(".") as [string, string, string];
  const lu = JSON.parse(atob(contenu)) as { aud: string; exp: number; sub: string };
  expect(lu).toMatchObject({ aud: "https://fcm.googleapis.com", sub: "https://site.test" });
  // La norme refuse une signature valable plus de 24 heures.
  expect(lu.exp - Date.now() / 1000).toBeLessThan(24 * 3600);
  const cle = await crypto.subtle.importKey(
    "raw",
    deBase64(k!),
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["verify"],
  );
  expect(
    await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      cle,
      deBase64(sceau),
      new TextEncoder().encode(`${entete}.${contenu}`),
    ),
  ).toBe(true);

  expect(await envoyer(410)).toBe("perdu");
  await expect(envoyer(500)).rejects.toThrow("fcm.googleapis.com : 500");
});

describe("adresse d'un appareil", () => {
  const lire = (endpoint: string, o = {}) =>
    lireAppareil(JSON.stringify({ ...appareil, endpoint, ...o }));

  it.each([
    ENDPOINT,
    "https://updates.push.services.mozilla.com/wpush/v2/abc",
    "https://wns2-par02p.notify.windows.com/w/?token=abc",
    "https://web.push.apple.com/abc",
  ])("accepte %s", (url) => expect(lire(url)).toMatchObject({ endpoint: url }));

  it.each([
    "http://fcm.googleapis.com/abc",
    "https://fcm.googleapis.com:8443/abc",
    "https://fcm.googleapis.com.pirate.test/abc",
    "https://pirate.test/fcm.googleapis.com",
    "https://fcm.googleapis.com@pirate.test/abc",
    "https://pirate-push.apple.com.test/",
    "https://169.254.169.254/latest",
    "pas une adresse",
  ])("refuse %s", (url) => expect(lire(url)).toBeNull());

  it("refuse des clés de mauvaise taille, ou un jeton qui n'est pas le bon", () => {
    expect(lire(ENDPOINT, { auth: "AAAA" })).toBeNull();
    expect(lire(ENDPOINT, { p256dh: undefined })).toBeNull();
    expect(lireAppareil("jeton-firebase")).toBeNull();
  });
});
