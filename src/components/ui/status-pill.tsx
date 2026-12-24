import {
  STATUS_LABELS,
  STATUS_SHORT,
  STATUS_TONES,
  type StatusCode,
  type StatusTone,
} from "@/lib/domain/status";
import { cn } from "@/lib/utils";

const tones: Record<StatusTone, string> = {
  success: "bg-success-soft text-success",
  info: "bg-info-soft text-info",
  warning: "bg-warning-soft text-warning",
  error: "bg-error-soft text-error",
  neutral: "bg-slate-100 text-slate-700",
};

/** Pastille de statut d'un passager (DESIGN §1.3). */
export function StatusPill({
  status,
  short,
  className,
}: {
  status: StatusCode;
  /** Libellé court (administration). */
  short?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-3 py-1 text-sm font-bold whitespace-nowrap",
        tones[STATUS_TONES[status]],
        className,
      )}
    >
      {(short ? STATUS_SHORT : STATUS_LABELS)[status]}
    </span>
  );
}
