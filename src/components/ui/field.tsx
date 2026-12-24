import type { ComponentProps, ReactNode } from "react";

import { cn } from "@/lib/utils";

const controle =
  "block w-full min-h-12 rounded-xl border border-input bg-white px-3.5 text-base text-navy-900 shadow-xs placeholder:text-slate-400 aria-invalid:border-error";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input className={cn(controle, className)} {...props} />;
}

export function Select({ className, ...props }: ComponentProps<"select">) {
  return <select className={cn(controle, "pr-8", className)} {...props} />;
}

/** Libellé + champ + aide ou erreur, reliés pour les lecteurs d'écran. */
export function Field({
  label,
  hint,
  error,
  children,
  className,
}: {
  label: ReactNode;
  hint?: ReactNode;
  error?: string | null;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={cn("block space-y-1.5", className)}>
      <span className="block font-semibold">{label}</span>
      {children}
      {hint && !error && <span className="block text-sm text-muted-foreground">{hint}</span>}
      {error && (
        <span role="alert" className="block text-sm font-semibold text-error">
          {error}
        </span>
      )}
    </label>
  );
}

/** Case à cocher de 23 px avec son texte (DESIGN §3.4). */
export function Checkbox({
  children,
  className,
  ...props
}: ComponentProps<"input"> & { children: ReactNode }) {
  return (
    <label className={cn("flex cursor-pointer items-start gap-3 leading-snug", className)}>
      <input type="checkbox" className="mt-0.5 size-[23px] shrink-0 accent-navy-900" {...props} />
      <span>{children}</span>
    </label>
  );
}
