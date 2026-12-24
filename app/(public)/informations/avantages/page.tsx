import { Sparkles } from "lucide-react";
import type { Metadata } from "next";

import { PerkGrid, ReserveBanner } from "@/components/info/perks";
import { Card } from "@/components/ui/card";
import { RichText } from "@/components/ui/rich-text";
import { ADVANTAGES, SLOGAN } from "@/lib/content/guide";
import { fullBrand } from "@/lib/domain/public-types";
import { getPublicSettings } from "@/lib/server/data/public";

export const metadata: Metadata = { title: "Avantages" };

export default async function AvantagesPage() {
  const s = await getPublicSettings();
  return (
    <div className="space-y-5">
      <h1 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight">
        <Sparkles aria-hidden className="size-7 text-orange-700" /> Les avantages de {fullBrand(s)}
      </h1>
      <PerkGrid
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
            // Image externe choisie par le responsable (adresse https://…).
            // eslint-disable-next-line @next/next/no-img-element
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
