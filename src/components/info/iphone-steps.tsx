import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * Sur iPhone, seul un site ajouté à l'écran d'accueil peut envoyer des notifications.
 * `children` : ce qu'il faut faire ensuite.
 */
export function IphoneSteps({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <ol className={cn("list-decimal space-y-1.5 pl-5 leading-snug", className)}>
      <li>
        Dans Safari, appuyez sur <strong>Partager</strong>.
      </li>
      <li>
        Choisissez <strong>Sur l&apos;écran d&apos;accueil</strong>, puis <strong>Ajouter</strong>.
      </li>
      <li>{children}</li>
    </ol>
  );
}
