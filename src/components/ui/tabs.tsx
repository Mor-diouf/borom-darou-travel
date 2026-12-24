import { cn } from "@/lib/utils";

/** Choix entre quelques vues : un seul bouton actif, en marine. */
export function Tabs<T extends string | null>({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: string }[];
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex max-w-full gap-1 overflow-x-auto rounded-2xl bg-white p-1 shadow-card md:w-fit"
    >
      {options.map((o) => (
        <button
          key={o.label}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "min-h-11 grow rounded-xl px-2.5 text-sm font-bold whitespace-nowrap transition-colors md:px-5",
            value === o.value ? "bg-navy-900 text-white" : "text-navy-900 hover:bg-sky-50",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
