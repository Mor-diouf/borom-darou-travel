import { cva, type VariantProps } from "class-variance-authority";
import Link from "next/link";
import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

/**
 * Boutons (DESIGN §1.6) : l'orange porte l'action, toujours avec un texte
 * MARINE (jamais blanc sur orange). Hauteur ≥ 44 px pour le doigt.
 */
export const buttonVariants = cva(
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-5 text-center font-bold transition-colors disabled:pointer-events-none disabled:opacity-55 [&_svg]:size-5 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "bg-orange-450 text-navy-900 shadow-sm hover:bg-orange-400",
        navy: "bg-navy-900 text-white hover:bg-navy-600",
        outline: "border-2 border-navy-900/15 bg-white text-navy-900 hover:border-orange-450",
        ghost: "text-navy-900 hover:bg-sky-50",
        wave: "bg-wave text-wave-foreground shadow-sm hover:brightness-95",
        danger: "bg-[#b22632] text-white hover:bg-[#821824]",
      },
      size: {
        md: "text-base",
        sm: "min-h-10 px-4 text-sm",
        lg: "min-h-13 px-7 text-lg",
      },
      block: { true: "w-full", false: "" },
    },
    defaultVariants: { variant: "primary", size: "md", block: false },
  },
);

type Variants = VariantProps<typeof buttonVariants>;

export function Button({
  className,
  variant,
  size,
  block,
  ...props
}: ComponentProps<"button"> & Variants) {
  return (
    <button
      type="button"
      className={cn(buttonVariants({ variant, size, block }), className)}
      {...props}
    />
  );
}

export function ButtonLink({
  className,
  variant,
  size,
  block,
  ...props
}: ComponentProps<typeof Link> & Variants) {
  return <Link className={cn(buttonVariants({ variant, size, block }), className)} {...props} />;
}
