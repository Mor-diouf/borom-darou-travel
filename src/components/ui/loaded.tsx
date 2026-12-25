import type { UseQueryResult } from "@tanstack/react-query";
import type { ReactNode } from "react";

import { Button } from "./button";
import { Notice } from "./notice";

/** Attente, panne, puis contenu. Une relecture ratée garde ce qui est déjà affiché. */
export function Loaded<T>({
  query,
  children,
}: {
  query: Pick<UseQueryResult<T>, "data" | "error" | "isPaused" | "refetch">;
  children: (data: T) => ReactNode;
}) {
  if (query.data !== undefined) return children(query.data);
  // « isPaused » : la lecture attend le retour du réseau.
  if (query.error || query.isPaused) {
    return (
      <Notice tone="warning" title="Chargement impossible" role="alert">
        <p>{query.error?.message ?? "Vous êtes hors connexion."}</p>
        <Button variant="outline" size="sm" className="mt-2" onClick={() => void query.refetch()}>
          Réessayer
        </Button>
      </Notice>
    );
  }
  return (
    <div
      role="status"
      aria-label="Chargement"
      className="h-56 animate-pulse rounded-[20px] bg-white shadow-card"
    />
  );
}
