/** Page « Nos engagements » (textes repris de l'ancien site). */
export const SIGNATURE =
  "Votre confiance, notre responsabilité. Votre satisfaction, notre priorité.";

/** Texte par défaut des engagements (model.js « intro »), en 3 paragraphes + signature. */
export function defaultCommitments(brand: string) {
  return {
    items: [
      {
        icon: "clipboard-check" as const,
        title: "Une organisation transparente",
        before: `Chez ${brand}, nous nous engageons à faciliter les déplacements de la communauté estudiantine à travers `,
        highlight: "une organisation rigoureuse, transparente et responsable",
        after: ".",
      },
      {
        icon: "armchair" as const,
        title: "Un voyage confortable et accessible",
        before: "Notre priorité est de proposer à chaque passager ",
        highlight: "un voyage confortable, accessible",
        after: " et organisé dans les meilleures conditions possibles.",
      },
      {
        icon: "messages-square" as const,
        title: "Une information rapide",
        before:
          "Nous nous engageons également à communiquer rapidement toute modification relative aux horaires, aux itinéraires et aux conditions de voyage, tout en restant disponibles pour accompagner nos passagers ",
        highlight: "avant, pendant et après chaque caravane",
        after: ".",
      },
    ],
    signature: SIGNATURE,
  };
}
