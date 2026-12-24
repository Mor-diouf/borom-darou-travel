import { X } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";

/**
 * Fenêtre par-dessus la page : elle monte du bas sur un téléphone, elle est
 * centrée sur un ordinateur. <dialog> est fourni par le navigateur : il gère
 * lui-même la touche Échap et le retour du focus.
 */
export function Sheet({
  open,
  onClose,
  title,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (open && !d?.open) d?.showModal();
    if (!open && d?.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-label={title}
      onClose={onClose}
      // Appui à côté de la fenêtre
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="mt-auto max-h-[92dvh] w-full max-w-none flex-col overflow-hidden rounded-t-3xl bg-white text-navy-900 backdrop:bg-navy-950/60 open:flex open:animate-rise md:m-auto md:max-w-2xl md:rounded-3xl"
    >
      <div className="flex items-center justify-between gap-3 border-b py-2 pr-2 pl-5">
        <h2 className="text-lg font-bold tracking-tight">{title}</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fermer"
          className="flex size-11 shrink-0 items-center justify-center rounded-xl hover:bg-sky-50"
        >
          <X aria-hidden className="size-6" />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-5">{children}</div>
      {footer && (
        <div className="flex flex-col gap-2 border-t p-4 pb-[calc(1rem+var(--safe-bottom))] sm:flex-row-reverse">
          {footer}
        </div>
      )}
    </dialog>
  );
}
