import { ShieldCheck } from "lucide-react";

import { PerkGrid, ReserveBanner } from "@/components/info/perks";
import { Card } from "@/components/ui/card";
import { defaultCommitments } from "@/content/engagements";
import { usePageTitle } from "@/hooks/usePageTitle";
import { useSettings } from "@/hooks/useSettings";
import { fullBrand } from "@/lib/domain/public-types";

/** « Nos engagements » : le texte des réglages s'il existe, sinon le texte par défaut. */
export function Engagements() {
  usePageTitle("Nos engagements");
  const s = useSettings();
  const defaut = defaultCommitments(s.brand_name);
  const personnalise = s.commitments_text?.trim();
  return (
    <div className="space-y-5">
      <h1 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight">
        <ShieldCheck aria-hidden className="size-7 text-orange-700" /> Nos engagements
      </h1>
      {personnalise ? (
        <Card>
          <p className="leading-relaxed whitespace-pre-line">{personnalise}</p>
        </Card>
      ) : (
        <PerkGrid
          className="lg:grid-cols-3"
          items={defaut.items.map((it) => ({
            icon: it.icon,
            title: it.title,
            body: (
              <>
                {it.before}
                <strong>{it.highlight}</strong>
                {it.after}
              </>
            ),
          }))}
        />
      )}
      <ReserveBanner text={personnalise ? fullBrand(s) : defaut.signature} />
    </div>
  );
}
