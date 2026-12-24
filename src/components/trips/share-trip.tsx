import { Copy, Share2 } from "lucide-react";
import { useState } from "react";

import { Button, ButtonAnchor } from "@/components/ui/button";

/** Partager le lien d'un départ (jamais de code confidentiel). */
export function ShareTrip({ url, text }: { url: string; text: string }) {
  const [message, setMessage] = useState("");

  async function copier() {
    try {
      await navigator.clipboard.writeText(url);
      setMessage("Lien copié.");
    } catch {
      setMessage("Sélectionnez le lien ci-dessus et copiez-le.");
    }
  }

  return (
    <div className="space-y-3">
      <p className="rounded-lg bg-sky-50 px-3 py-2 text-sm break-all select-all">{url}</p>
      <div className="flex flex-wrap gap-2">
        <ButtonAnchor
          variant="whatsapp"
          href={`https://wa.me/?text=${encodeURIComponent(`${text}\n${url}`)}`}
        >
          <Share2 aria-hidden /> Partager sur WhatsApp
        </ButtonAnchor>
        <Button variant="outline" onClick={() => void copier()}>
          <Copy aria-hidden /> Copier le lien
        </Button>
      </div>
      <p role="status" className="text-sm font-semibold text-success">
        {message}
      </p>
    </div>
  );
}
