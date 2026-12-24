import { cn } from "@/lib/utils";

/** Vagues orange, blanc, bleu et marine (public/waves.svg), étirées en largeur. */
export function Waves({ className }: { className?: string }) {
  return (
    <div
      aria-hidden
      className={cn("bg-[url(/waves.svg)] bg-size-[100%_100%] bg-no-repeat", className)}
    />
  );
}

/** Mêmes vagues, pour le bas d'un bandeau marine : elles se fondent dans le fond de page. */
export function WaveEdge({ className }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 1200 150" preserveAspectRatio="none" className={className}>
      <path className="fill-orange-450" d="M0 105Q240 20 560 100T1200 5V151H0" />
      <path className="fill-sky-500" d="M0 114Q240 31 557 107T1200 17V151H0" />
      <path className="fill-background" d="M0 126Q245 47 540 117T1200 36V151H0" />
    </svg>
  );
}
