"use client";

import { Copy, Share2 } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";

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
    <div className="space-y-2">
      <p className="rounded-lg bg-sky-50 px-3 py-2 text-sm break-all select-all">{url}</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={copier}>
          <Copy aria-hidden /> Copier le lien
        </Button>
        <a
          className="inline-flex min-h-10 items-center gap-2 rounded-full border-2 border-navy-900/15 bg-white px-4 text-sm font-bold hover:border-orange-450"
          href={`https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          <Share2 aria-hidden className="size-5" /> Partager sur WhatsApp
        </a>
      </div>
      <p role="status" className="text-sm text-success">
        {message}
      </p>
    </div>
  );
}
