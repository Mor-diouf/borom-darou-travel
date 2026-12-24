import { Star } from "lucide-react";
import type { Metadata } from "next";

import { Stars } from "@/components/info/stars";
import { getPublicSettings, getRatingStats } from "@/lib/server/data/public";

export const metadata: Metadata = { title: "Notes" };

export default async function NotesPage() {
  const [s, stats] = await Promise.all([getPublicSettings(), getRatingStats()]);
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-extrabold tracking-tight">Notes des voyageurs</h1>
      <p className="flex items-center gap-2 text-lg">
        <Star aria-hidden className="size-6" fill="#cd7600" stroke="#cd7600" />
        {stats.count > 0 ? (
          <span>
            <strong>{stats.average.toLocaleString("fr-FR")} / 5</strong> · {stats.count} note
            {stats.count > 1 ? "s" : ""}
          </span>
        ) : (
          <span>Aucune note pour le moment.</span>
        )}
      </p>
      <Stars question={`Qu'avez-vous pensé de la qualité de votre voyage avec ${s.brand_name} ?`} />
    </div>
  );
}
