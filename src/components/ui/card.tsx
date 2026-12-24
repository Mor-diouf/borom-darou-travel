import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

/** Carte blanche très arrondie, ombre douce (DESIGN §5). */
export function Card({ className, ...props }: ComponentProps<"section">) {
  return (
    <section
      className={cn("rounded-[20px] bg-white p-5 shadow-card md:p-6", className)}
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

/**
 * Pointillé et encoches d'un billet à talon détachable : la signature des cartes
 * de départ et des billets. À placer dans une carte « relative overflow-hidden ».
 */
export function Perforation() {
  return (
    <div aria-hidden className="relative h-6">
      <span className="absolute top-0 -left-3 size-6 rounded-full bg-background" />
      <span className="absolute inset-x-5 top-1/2 border-t-2 border-dashed border-[#c9d9e8]" />
      <span className="absolute top-0 -right-3 size-6 rounded-full bg-background" />
    </div>
  );
}
