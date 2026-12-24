import { CircleCheck } from "lucide-react";
import { useSyncExternalStore } from "react";

/** Petit message de confirmation, affiché 4 secondes en bas de l'écran. */
let message: string | null = null;
let minuterie: ReturnType<typeof setTimeout> | undefined;
const abonnes = new Set<() => void>();
const afficher = (texte: string | null) => {
  message = texte;
  abonnes.forEach((prevenir) => prevenir());
};

 
export function toast(texte: string) {
  clearTimeout(minuterie);
  afficher(texte);
  minuterie = setTimeout(() => afficher(null), 4000);
}

export function Toaster() {
  const texte = useSyncExternalStore(
    (f) => (abonnes.add(f), () => abonnes.delete(f)),
    () => message,
  );
  return (
    <div
      role="status"
      className="pointer-events-none fixed inset-x-4 bottom-[calc(5.5rem+var(--safe-bottom))] z-50 flex justify-center md:bottom-8 print:hidden"
    >
      {texte && (
        <p className="flex animate-rise items-center gap-2.5 rounded-2xl bg-navy-900 px-5 py-3.5 leading-snug font-semibold text-white shadow-lg">
          <CircleCheck aria-hidden className="size-5 shrink-0 text-orange-400" /> {texte}
        </p>
      )}
    </div>
  );
}
