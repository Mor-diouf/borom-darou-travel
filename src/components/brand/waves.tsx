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
