/** Mesure des débordements, commune aux pages de l'étudiant et de l'administration. */
import type { Page } from "@playwright/test";

export const LARGEURS = { mobile: [320, 360, 390, 430], bureau: [768, 1024, 1440] };

/**
 * Ce qui dépasse : la page plus large que l'écran, un élément qui en sort, ou un
 * texte plus large que sa boîte. Le bus de l'accueil et les onglets qui défilent
 * dépassent exprès.
 */
export function debordements(page: Page) {
  return page.evaluate(() => {
    const ecran = document.documentElement.clientWidth;
    const trouves: string[] = [];
    if (document.documentElement.scrollWidth > ecran) trouves.push("la page entière");
    for (const el of document.querySelectorAll<HTMLElement>("body *")) {
      if (el.closest("svg, option, .sr-only, .overflow-x-auto, .plein img")) continue;
      const r = el.getBoundingClientRect();
      if (r.width <= 1 || r.height <= 1) continue; // masqué, ou réservé aux lecteurs d'écran
      const nom = `${el.tagName} « ${el.textContent.trim().slice(0, 40)} »`;
      if (el.tagName !== "IMG" && !el.classList.contains("absolute")) {
        if (r.right > ecran + 1 || r.left < -1) trouves.push(`${nom} sort de l'écran`);
      }
      const texteDirect = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim());
      if (texteDirect && el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1) {
        if (getComputedStyle(el).textOverflow !== "ellipsis") trouves.push(`${nom} trop large`);
      }
    }
    return trouves;
  });
}
