import { CircleAlert, CircleCheck, Info, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export type NoticeTone = "info" | "success" | "warning" | "error" | "orange";

const styles: Record<NoticeTone, string> = {
  info: "border-[#345db0]/30 bg-info-soft text-[#1f3f80]",
  success: "border-success/30 bg-success-soft text-success",
  warning: "border-[#bf4f08] bg-[#fff5df] text-[#6e3a00]",
  error: "border-error/40 bg-error-soft text-[#8f2b2b]",
  orange: "border-l-[5px] border-[#ed7900] bg-[#fff4df] text-navy-900",
};

const icons: Record<NoticeTone, ReactNode> = {
  info: <Info aria-hidden />,
  success: <CircleCheck aria-hidden />,
  warning: <TriangleAlert aria-hidden />,
  error: <CircleAlert aria-hidden />,
  orange: <TriangleAlert aria-hidden className="text-orange-700" />,
};

/** Encadré d'information, d'alerte ou de succès (icône + texte, jamais la couleur seule). */
export function Notice({
  tone = "info",
  title,
  children,
  className,
  role,
}: {
  tone?: NoticeTone;
  title?: ReactNode;
  children?: ReactNode;
  className?: string;
  role?: "alert" | "status";
}) {
  return (
    <div
      role={role}
      className={cn(
        "flex gap-3 rounded-xl border p-4 text-[15px] leading-relaxed [&>svg]:mt-0.5 [&>svg]:size-5 [&>svg]:shrink-0",
        styles[tone],
        className,
      )}
    >
      {icons[tone]}
      <div className="min-w-0 space-y-1">
        {title && <p className="font-bold">{title}</p>}
        {children}
      </div>
    </div>
  );
}
