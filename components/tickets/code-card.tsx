"use client";

import { Copy, Download } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";

/**
 * Encadré du code confidentiel (DESIGN §3.6) : affiché une seule fois après
 * la réservation, à copier ou à télécharger avec le reçu.
 */
export function CodeCard({
  code,
  receiptLines,
  fileName,
}: {
  code: string;
  /** Lignes du reçu texte téléchargeable. */
  receiptLines: string[];
  fileName: string;
}) {
  const [message, setMessage] = useState("");

  async function copier() {
    try {
      await navigator.clipboard.writeText(code);
      setMessage("Code copié.");
    } catch {
      setMessage("Sélectionnez le code et copiez-le.");
    }
  }

  function telecharger() {
    const lignes = [
      ...receiptLines,
      "",
      `Consultez le statut à jour dans « Mes billets » : ${window.location.origin}/mes-billets`,
    ];
    const url = URL.createObjectURL(
      new Blob([`\uFEFF${lignes.join("\n")}`], { type: "text/plain;charset=utf-8" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
    setMessage("Reçu téléchargé.");
  }

  return (
    <section className="rounded-xl border-l-[5px] border-[#ed7900] bg-[#fff4df] p-4 text-navy-900">
      <p className="font-bold">Important · Conservez votre code confidentiel</p>
      <p className="mt-1 text-[15px]">
        Avec le téléphone du réservataire, ce code ouvre « Mes billets » sur n&apos;importe quel
        appareil. Il ne sera plus affiché : copiez-le ou téléchargez le reçu avant de quitter cette
        page. Ne le partagez avec personne.
      </p>
      <p className="my-3 font-mono text-3xl font-bold tracking-widest break-all select-all">
        {code}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="navy" size="sm" onClick={copier}>
          <Copy aria-hidden /> Copier mon code
        </Button>
        <Button variant="outline" size="sm" onClick={telecharger}>
          <Download aria-hidden /> Télécharger mon reçu
        </Button>
      </div>
      <p role="status" className="mt-2 text-sm font-semibold text-success">
        {message}
      </p>
    </section>
  );
}
