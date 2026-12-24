import { Check, Copy } from "lucide-react";
import { useState, type ComponentProps } from "react";

import { copyText } from "@/lib/browser";

import { Button } from "./button";

/** Bouton « Copier » qui confirme sur place. */
export function CopyButton({
  text,
  label,
  ...props
}: { text: string; label: string } & Omit<ComponentProps<typeof Button>, "children" | "onClick">) {
  const [etat, setEtat] = useState<"pret" | "copie" | "echec">("pret");

  async function copier() {
    setEtat((await copyText(text)) ? "copie" : "echec");
    setTimeout(() => setEtat("pret"), 2500);
  }

  return (
    <Button variant="outline" onClick={() => void copier()} {...props}>
      {etat === "copie" ? <Check aria-hidden /> : <Copy aria-hidden />}
      <span role="status">
        {etat === "copie" ? "Copié" : etat === "echec" ? "Copie impossible" : label}
      </span>
    </Button>
  );
}
