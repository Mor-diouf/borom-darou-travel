import { Fragment } from "react";

/** Espaces insécables avant « ? ! : » et dans les guillemets : aucun signe seul en bout de ligne. */
const typo = (s: string) => s.replace(/« /g, "«\u00a0").replace(/ ([»?!:;])/g, "\u00a0$1");

/** Affiche un texte où **ceci** est en gras (textes de src/content). */
export function RichText({ text }: { text: string }) {
  return typo(text)
    .split("**")
    .map((part, i) =>
      i % 2 === 1 ? (
        <strong key={i} className="font-bold">
          {part}
        </strong>
      ) : (
        <Fragment key={i}>{part}</Fragment>
      ),
    );
}
