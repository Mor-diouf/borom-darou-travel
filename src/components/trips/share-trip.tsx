import { Share2 } from "lucide-react";

import { ButtonAnchor } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";

/** Partager le lien d'un départ (jamais de code confidentiel). */
export function ShareTrip({ url, text }: { url: string; text: string }) {
  return (
    <div className="grid gap-2 min-[400px]:grid-cols-2">
      <ButtonAnchor
        variant="whatsapp"
        href={`https://wa.me/?text=${encodeURIComponent(`${text}\n${url}`)}`}
      >
        <Share2 aria-hidden /> WhatsApp
      </ButtonAnchor>
      <CopyButton text={url} label="Copier le lien" className="px-3" />
    </div>
  );
}
