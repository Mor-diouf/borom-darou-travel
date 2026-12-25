import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useDeferredValue, useState } from "react";

import { PageHead } from "@/components/admin/parts";
import { PassengerList } from "@/components/admin/passenger-list";
import { Loaded } from "@/components/ui/loaded";
import type { AdminPassenger } from "@/lib/domain/admin-types";
import { sansAccents } from "@/lib/domain/admin-view";
import { lire } from "@/lib/rpc";
import { supabase } from "@/lib/supabase";

import { SearchInput } from "./Voyage";

const LIMITE = 50;

/** Retrouver un passager dans tous les voyages. */
export function Passagers() {
  const [texte, setTexte] = useState("");
  const recherche = useDeferredValue(
    // Un numéro se cherche sans espaces ; les signes spéciaux de la base sont retirés.
    (/^[\d\s+]+$/.test(texte) ? texte.replace(/\D/g, "") : sansAccents(texte)).replace(
      /[%_*\\]/g,
      "",
    ),
  );
  const query = useQuery({
    queryKey: ["admin", "recherche", recherche],
    placeholderData: keepPreviousData,
    queryFn: () => {
      let q = supabase.from("admin_passengers").select();
      for (const mot of recherche.split(/\s+/).filter(Boolean)) q = q.like("search", `%${mot}%`);
      return lire<AdminPassenger[]>(q.order("created_at", { ascending: false }).limit(LIMITE));
    },
  });
  return (
    <>
      <PageHead title="Passagers" />
      <SearchInput value={texte} onChange={setTexte} />
      <p className="text-sm text-muted-foreground">
        {recherche
          ? `Résultats, les plus récents d'abord (${LIMITE} au plus)`
          : "Dernières réservations"}
      </p>
      <Loaded query={query}>{(p) => <PassengerList passengers={p} showTrip />}</Loaded>
    </>
  );
}
