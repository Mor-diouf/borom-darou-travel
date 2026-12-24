import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

/** Carte blanche très arrondie, bordure bleu pâle, ombre douce (DESIGN §5). */
export function Card({ className, ...props }: ComponentProps<"section">) {
  return (
    <section
      className={cn(
        "animate-rise rounded-[18px] border border-[#d6e4ef] bg-white p-5 shadow-sm md:p-6",
        className,
      )}
      {...props}
    />
  );
}

/** Sur-titre espacé en majuscules (« GUIDE DE RÉSERVATION »). */
export function Eyebrow({ className, ...props }: ComponentProps<"p">) {
  return (
    <p
      className={cn("text-xs font-semibold tracking-[.15em] text-sky-700 uppercase", className)}
      {...props}
    />
  );
}

export function SectionTitle({ className, ...props }: ComponentProps<"h2">) {
  return <h2 className={cn("text-xl font-bold tracking-tight", className)} {...props} />;
}
