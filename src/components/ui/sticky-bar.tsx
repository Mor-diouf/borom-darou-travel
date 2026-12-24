import type { ReactNode } from "react";

/**
 * Barre collée en bas de l'écran sur un téléphone : le montant et l'action
 * principale restent toujours sous le pouce. Masquée sur un ordinateur, où
 * l'action est déjà visible dans la page. Le cadre des pages (PublicLayout)
 * laisse la place de cette barre sous le contenu.
 */
export function StickyBar({ info, children }: { info: ReactNode; children: ReactNode }) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 rounded-t-[20px] bg-white pb-(--safe-bottom) shadow-bar md:hidden print:hidden">
      <div className="flex items-center gap-3 px-4 py-3">
        <div className="min-w-0 flex-1 leading-tight">{info}</div>
        {children}
      </div>
    </div>
  );
}
