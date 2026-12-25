import { useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  BusFront,
  CircleCheckBig,
  ExternalLink,
  LogOut,
  ScanQrCode,
  Settings,
  Users,
} from "lucide-react";
import { useCallback, useState } from "react";
import { Link, Outlet, ScrollRestoration, useLocation, useMatches } from "react-router";

import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { Sheet } from "@/components/ui/sheet";
import { Toaster } from "@/components/ui/toast";
import {
  AdminContext,
  noterActivite,
  signOut,
  useAdminProfile,
  useInactivite,
  useSessionUser,
  useToValidate,
  useWaveAlerts,
} from "@/hooks/useAdmin";
import { useOnline } from "@/hooks/useOnline";
import { usePageTitle } from "@/hooks/usePageTitle";
import { stopAdminPush, useRenewPush } from "@/hooks/usePush";
import { useSettings } from "@/hooks/useSettings";
import type { AdminProfile } from "@/lib/domain/admin-types";
import { initials } from "@/lib/domain/admin-view";
import { ADMIN_PUSH } from "@/lib/storage";
import { cn } from "@/lib/utils";

import { Connexion } from "./Connexion";

/** Titre et page précédente, donnés par chaque route (App.tsx). */
export interface AdminHandle {
  title: string;
  back?: string;
}

const MENU = [
  { to: "/admin", label: "À valider", icon: CircleCheckBig },
  { to: "/admin/voyages", label: "Voyages", icon: BusFront },
  { to: "/admin/scanner", label: "Scanner", icon: ScanQrCode },
  { to: "/admin/passagers", label: "Passagers", icon: Users },
  { to: "/admin/reglages", label: "Réglages", icon: Settings },
];

/** Porte d'entrée : la page demandée ne s'affiche qu'à un membre de l'équipe. */
export function AdminLayout() {
  const queryClient = useQueryClient();
  const user = useSessionUser();
  const { data: profil, error, refetch } = useAdminProfile(user);
  const [message, setMessage] = useState<string | null>(null);

  const quitter = useCallback(
    (raison: string | null) => {
      setMessage(raison);
      signOut();
      // Plus aucun nom ni numéro de passager en mémoire
      queryClient.removeQueries({ queryKey: ["admin"] });
    },
    [queryClient],
  );
  /** Bouton « Se déconnecter » : cet appareil ne doit plus être prévenu non plus. */
  const seDeconnecter = async () => {
    // Trois secondes au plus : sans réseau, on sort quand même.
    await Promise.race([stopAdminPush(), new Promise((ok) => setTimeout(ok, 3000))]);
    quitter(null);
  };
  // Après une longue inactivité, en revanche, les notifications continuent.
  const expirer = useCallback(
    () => quitter("Vous avez été déconnecté après une longue inactivité."),
    [quitter],
  );
  const bientot = useInactivite(Boolean(user), expirer);

  if (user === null) return <Connexion message={message} />;
  if (profil) {
    return (
      <AdminContext value={profil}>
        <Cadre profil={profil} onQuit={() => void seDeconnecter()} />
        <Toaster />
        <Sheet
          open={bientot}
          onClose={noterActivite}
          title="Êtes-vous toujours là ?"
          footer={
            <Button block onClick={noterActivite}>
              Rester connecté
            </Button>
          }
        >
          Sans geste de votre part, vous serez déconnecté dans moins de 2 minutes.
        </Sheet>
      </AdminContext>
    );
  }
  if (profil === null || error) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 p-4">
        <h1 className="text-2xl font-extrabold">Espace organisateur</h1>
        <Notice tone="warning" role="alert">
          {error?.message ?? "Ce compte ne fait pas partie de l'équipe."}
        </Notice>
        {error && <Button onClick={() => void refetch()}>Réessayer</Button>}
        <Button variant="outline" onClick={() => void seDeconnecter()}>
          Se déconnecter
        </Button>
      </main>
    );
  }
  return (
    <div role="status" aria-label="Chargement" className="min-h-dvh">
      <div className="h-14 bg-navy-900" />
    </div>
  );
}

function Cadre({ profil, onQuit }: { profil: AdminProfile; onQuit: () => void }) {
  const { pathname } = useLocation();
  const enLigne = useOnline();
  const { title, back } = (useMatches().at(-1)?.handle ?? { title: "" }) as AdminHandle;
  usePageTitle(title);
  useRenewPush(ADMIN_PUSH, profil.user_id);
  // Paiement automatique : seuls les cas particuliers demandent un geste.
  const auto = useSettings().wave_auto;
  const attente = useToValidate("pending").data?.length ?? 0;
  const aValider = (useWaveAlerts().data?.length ?? 0) + (auto ? 0 : attente);
  const actif = (to: string) => (to === "/admin" ? pathname === to : pathname.startsWith(to));
  const compteur = (to: string) =>
    to === "/admin" && aValider > 0 ? (
      <span className="min-w-5 rounded-full bg-orange-450 px-1.5 text-center text-xs leading-5 font-extrabold text-navy-900">
        {aValider}
      </span>
    ) : null;

  return (
    <div className="flex min-h-dvh flex-col md:flex-row">
      {/* Ordinateur : barre latérale */}
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col overflow-y-auto bg-navy-900 p-4 text-white md:flex print:hidden">
        <Link to="/admin" className="flex items-center gap-3 pb-6">
          <span className="rounded-[10px] bg-white p-1">
            <img src="/brand/logo.webp" alt="" width={72} height={46} className="h-9 w-auto" />
          </span>
          <span className="leading-tight font-extrabold">Espace organisateur</span>
        </Link>
        <nav aria-label="Administration" className="space-y-1">
          {MENU.map(({ to, label, icon: Icon }) => (
            <Link
              key={to}
              to={to}
              aria-current={actif(to) ? "page" : undefined}
              className={cn(
                "flex min-h-12 items-center gap-3 rounded-xl border-l-4 px-3 font-semibold transition-colors",
                actif(to)
                  ? "border-orange-450 bg-white/12 text-white"
                  : "border-transparent text-white/80 hover:bg-white/8 hover:text-white",
              )}
            >
              <Icon aria-hidden className="size-5 shrink-0" />
              <span className="flex-1">{label}</span>
              {compteur(to)}
            </Link>
          ))}
        </nav>
        <div className="mt-auto space-y-1 pt-6">
          <div className="flex items-center gap-3 px-1 pb-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-orange-450 font-extrabold text-navy-900">
              {initials(profil.display_name)}
            </span>
            <span className="min-w-0 leading-tight">
              <strong className="block truncate">{profil.display_name}</strong>
              <span className="text-sm text-white/75">
                {profil.role === "owner" ? "Responsable" : "Agent"}
              </span>
            </span>
          </div>
          <Link to="/" className="flex min-h-11 items-center gap-3 px-3 text-white/80">
            <ExternalLink aria-hidden className="size-5" /> Voir le site
          </Link>
          <button
            type="button"
            onClick={onQuit}
            className="flex min-h-11 w-full items-center gap-3 px-3 text-white/80"
          >
            <LogOut aria-hidden className="size-5" /> Se déconnecter
          </button>
        </div>
      </aside>

      {/* Téléphone : en-tête, puis menu en bas */}
      <header className="sticky top-0 z-30 flex border-b-[3px] border-orange-450 bg-navy-900 pt-(--safe-top) text-white md:hidden print:hidden">
        <div className="flex h-14 min-w-0 flex-1 items-center gap-2 px-2">
          {back ? (
            <Link
              // « .. » : la page au-dessus dans l'adresse (…/voyages/12/liste → …/voyages/12)
              to={back === ".." ? pathname.slice(0, pathname.lastIndexOf("/")) : back}
              aria-label="Retour"
              className="flex size-11 shrink-0 items-center justify-center rounded-xl active:bg-white/10"
            >
              <ArrowLeft aria-hidden className="size-6" />
            </Link>
          ) : (
            <span className="mx-1.5 shrink-0 rounded-lg bg-white p-1">
              <img src="/brand/logo.webp" alt="" width={72} height={46} className="h-7 w-auto" />
            </span>
          )}
          <p className="min-w-0 flex-1 truncate text-lg font-bold">{title}</p>
          <button
            type="button"
            onClick={onQuit}
            aria-label="Se déconnecter"
            className="flex size-11 shrink-0 items-center justify-center rounded-xl active:bg-white/10"
          >
            <LogOut aria-hidden className="size-5" />
          </button>
        </div>
      </header>

      <main className="min-w-0 flex-1 px-4 pt-5 pb-[calc(6rem+var(--safe-bottom))] md:px-8 md:py-8 print:p-0">
        <div className="mx-auto max-w-5xl space-y-5">
          {!enLigne && (
            <Notice tone="warning" role="status">
              Vous êtes hors connexion : les chiffres affichés ont pu changer.
            </Notice>
          )}
          <Outlet />
        </div>
      </main>

      <nav
        aria-label="Administration (mobile)"
        className="fixed inset-x-0 bottom-0 z-40 border-t-[3px] border-orange-450 bg-navy-900 pb-(--safe-bottom) md:hidden print:hidden"
      >
        <ul className="grid grid-cols-5">
          {MENU.map(({ to, label, icon: Icon }) => (
            <li key={to}>
              <Link
                to={to}
                aria-current={actif(to) ? "page" : undefined}
                className={cn(
                  "flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold min-[360px]:text-xs",
                  actif(to) ? "text-orange-400" : "text-white/80",
                )}
              >
                <span className="relative">
                  <Icon aria-hidden className="size-5" />
                  <span className="absolute -top-2 left-3">{compteur(to)}</span>
                </span>
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <ScrollRestoration />
    </div>
  );
}
