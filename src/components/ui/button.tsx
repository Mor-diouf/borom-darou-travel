import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { Link } from "react-router";

import { cn } from "@/lib/utils";

/**
 * Boutons (DESIGN §1.6) : l'orange porte l'action, toujours avec un texte
 * MARINE (jamais blanc sur orange). Hauteur ≥ 44 px pour le doigt.
 */
export const buttonVariants = cva(
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-5 text-center leading-tight font-bold transition-[background-color,border-color,transform] active:scale-[.985] disabled:pointer-events-none disabled:bg-slate-200 disabled:text-slate-600 disabled:shadow-none [&_svg]:size-5 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "bg-orange-450 text-navy-900 shadow-sm hover:bg-orange-400",
        navy: "bg-navy-900 text-white hover:bg-navy-600",
        outline: "border-2 border-navy-900/15 bg-white text-navy-900 hover:border-orange-450",
        ghost: "text-navy-900 hover:bg-sky-50",
        wave: "bg-wave text-wave-foreground shadow-sm hover:brightness-95",
        whatsapp: "bg-[#187a41] text-white shadow-sm hover:bg-[#12602f]",
        danger: "bg-[#b22632] text-white hover:bg-[#821824]",
        // Sur fond marine
        light: "bg-white text-navy-900 hover:bg-sky-100",
        outlineLight: "border-2 border-white/40 text-white hover:border-white",
      },
      size: {
        md: "text-base",
        sm: "min-h-10 px-4 text-sm",
        lg: "min-h-14 px-7 text-lg",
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

/** Lien vers une page du site. */
export function ButtonLink({
  className,
  variant,
  size,
  block,
  ...props
}: ComponentProps<typeof Link> & Variants) {
  return <Link className={cn(buttonVariants({ variant, size, block }), className)} {...props} />;
}

/** Lien vers l'extérieur : téléphone, WhatsApp, Wave, carte… */
export function ButtonAnchor({
  className,
  variant,
  size,
  block,
  href,
  ...props
}: ComponentProps<"a"> & Variants) {
  // Une adresse web s'ouvre dans un nouvel onglet ; un numéro (tel:) ouvre le téléphone.
  const web = href?.startsWith("http");
  return (
    <a
      href={href}
      target={web ? "_blank" : undefined}
      rel={web ? "noopener noreferrer" : undefined}
      className={cn(buttonVariants({ variant, size, block }), className)}
      {...props}
    />
  );
}
