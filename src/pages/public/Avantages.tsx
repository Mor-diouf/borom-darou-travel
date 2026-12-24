import { Sparkles } from "lucide-react";

import { PerkGrid, ReserveBanner } from "@/components/info/perks";
import { Card } from "@/components/ui/card";
import { RichText } from "@/components/ui/rich-text";
import { ADVANTAGES, SLOGAN } from "@/content/avantages";
import { usePageTitle } from "@/hooks/usePageTitle";
import { useSettings } from "@/hooks/useSettings";
import { fullBrand } from "@/lib/domain/public-types";

/** « Avantages » : 4 cartes fixes, puis le texte, l'image et la vidéo des réglages. */
export function Avantages() {
  usePageTitle("Avantages");
  const s = useSettings();
  return (
    <div className="space-y-5">
      <h1 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight">
        <Sparkles aria-hidden className="size-7 shrink-0 text-orange-700" /> Les avantages de{" "}
        {fullBrand(s)}
      </h1>
      <PerkGrid
        className="lg:grid-cols-4"
        items={ADVANTAGES.map((a) => ({
          icon: a.icon,
          title: a.title,
          body: <RichText text={a.body} />,
        }))}
      />
      {(s.advantages_text || s.advantages_image_url || s.advantages_video_url) && (
        <Card className="space-y-4">
          {s.advantages_text && (
            <p className="leading-relaxed whitespace-pre-line">{s.advantages_text}</p>
          )}
          {s.advantages_image_url && (
            <img src={s.advantages_image_url} alt="" className="w-full rounded-xl" loading="lazy" />
          )}
          {s.advantages_video_url && (
            <video
              controls
              preload="none"
              src={s.advantages_video_url}
              className="w-full rounded-xl"
            />
          )}
        </Card>
      )}
      <ReserveBanner text={SLOGAN} />
    </div>
  );
}
