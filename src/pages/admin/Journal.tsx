import { useInfiniteQuery } from "@tanstack/react-query";
import { useState } from "react";

import { PageHead } from "@/components/admin/parts";
import { Button } from "@/components/ui/button";
import { Loaded } from "@/components/ui/loaded";
import { Notice } from "@/components/ui/notice";
import { Tabs } from "@/components/ui/tabs";
import { useAdmin } from "@/hooks/useAdmin";
import type { JournalEntry } from "@/lib/domain/admin-types";
import { ACTORS, journalDetails, journalSubject } from "@/lib/domain/journal";
import { formatShortDateTime } from "@/lib/domain/time";
import { lire } from "@/lib/rpc";
import { supabase } from "@/lib/supabase";

const PAR_PAGE = 50;
type Auteur = JournalEntry["actor_kind"] | null;

/** Qui a fait quoi, et quand (responsable seulement). */
export function Journal() {
  const { isOwner } = useAdmin();
  const [auteur, setAuteur] = useState<Auteur>(null);
  const query = useInfiniteQuery({
    queryKey: ["admin", "journal", auteur],
    enabled: isOwner,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => {
      let q = supabase.from("admin_journal").select();
      if (auteur) q = q.eq("actor_kind", auteur);
      if (pageParam) q = q.lt("at", pageParam);
      return lire<JournalEntry[]>(q.order("at", { ascending: false }).limit(PAR_PAGE));
    },
    getNextPageParam: (page) => (page.length < PAR_PAGE ? null : page.at(-1)!.at),
  });
  if (!isOwner) return <Notice tone="info">Le journal est réservé au responsable.</Notice>;
  return (
    <>
      <PageHead title="Journal" />
      <Tabs<Auteur>
        label="Auteur"
        value={auteur}
        onChange={setAuteur}
        options={[
          { value: null, label: "Tout" },
          { value: "admin", label: "Équipe" },
          { value: "passenger", label: "Étudiants" },
          { value: "system", label: "Automatique" },
        ]}
      />
      <Loaded query={query}>
        {({ pages }) => (
          <ol className="divide-y divide-[#e6eef6] rounded-[20px] bg-white px-5 shadow-card">
            {pages.flat().map((e) => (
              <li key={`${e.txid}-${e.at}-${e.action}`} className="space-y-0.5 py-3.5 leading-snug">
                <p className="font-bold wrap-anywhere">{e.action}</p>
                <p className="wrap-anywhere">{journalSubject(e)}</p>
                {journalDetails(e).map((d) => (
                  <p key={d} className="text-sm wrap-anywhere text-muted-foreground">
                    {d}
                  </p>
                ))}
                <p className="text-sm text-muted-foreground">
                  {formatShortDateTime(e.at)} · {e.actor ?? ACTORS[e.actor_kind]}
                </p>
              </li>
            ))}
          </ol>
        )}
      </Loaded>
      {query.hasNextPage && (
        <Button
          variant="outline"
          block
          disabled={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          Voir plus
        </Button>
      )}
    </>
  );
}
