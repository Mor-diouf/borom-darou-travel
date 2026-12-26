import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, use, useEffect, useState } from "react";

import { toast } from "@/components/ui/toast";
import type {
  AdminPassenger,
  AdminProfile,
  AdminTrip,
  University,
  WaveAlert,
} from "@/lib/domain/admin-types";
import { toValidate } from "@/lib/domain/admin-view";
import type { AdminSettings } from "@/lib/domain/settings-form";
import { isNative } from "@/lib/native";
import type { PublicBoardingPoint, PublicStop } from "@/lib/domain/public-types";
import { lire } from "@/lib/rpc";
import { supabase } from "@/lib/supabase";

/** Les places et les paiements changent vite : relus toutes les 30 secondes. */
const RELECTURE_MS = 30_000;

// ---------------------------------------------------------------------------
// Connexion
// ---------------------------------------------------------------------------

/** Le membre de l'équipe connecté, fourni par AdminLayout. */
export const AdminContext = createContext<AdminProfile | null>(null);

export function useAdmin(): AdminProfile & { isOwner: boolean } {
  const admin = use(AdminContext);
  if (!admin) throw new Error("useAdmin : page ouverte hors de AdminLayout.");
  return { ...admin, isOwner: admin.role === "owner" };
}

/** Identifiant du compte connecté ; undefined pendant la première vérification. */
export function useSessionUser(): string | null | undefined {
  const [user, setUser] = useState<string | null>();
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_, session) =>
      setUser(session?.user.id ?? null),
    );
    return () => data.subscription.unsubscribe();
  }, []);
  return user;
}

/** Nom et rôle du compte. `null` : ce compte ne fait pas (ou plus) partie de l'équipe. */
export function useAdminProfile(user: string | null | undefined) {
  return useQuery({
    queryKey: ["admin", "profil", user],
    enabled: Boolean(user),
    queryFn: () =>
      lire<AdminProfile | null>(
        supabase.from("admins").select().eq("user_id", user).eq("is_active", true).maybeSingle(),
      ),
    staleTime: 5 * 60_000,
  });
}

/** Déconnecte cet appareil seulement, sans attendre le réseau pour vider l'écran. */
export function signOut(): void {
  void supabase.auth.signOut({ scope: "local" });
}

// ---------------------------------------------------------------------------
// Déconnexion après une longue inactivité
// ---------------------------------------------------------------------------
const MINUTE = 60_000;
export const INACTIVITE_MS = isNative ? 12 * 60 * MINUTE : 15 * MINUTE;
const AVERTISSEMENT_MS = 2 * MINUTE;
const CLE = "bdt.admin.activite";

export function noterActivite(): void {
  localStorage.setItem(CLE, String(Date.now()));
}

/**
 * Déconnecte après 15 minutes sans geste (12 h dans l'application), même si la
 * page a été fermée entre-temps. Renvoie true pendant les 2 dernières minutes.
 */
export function useInactivite(actif: boolean, deconnecter: () => void): boolean {
  const [bientot, setBientot] = useState(false);
  useEffect(() => {
    if (!actif) return;
    const verifier = () => {
      const depuis = Date.now() - Number(localStorage.getItem(CLE) ?? Date.now());
      if (depuis >= INACTIVITE_MS) deconnecter();
      setBientot(depuis >= INACTIVITE_MS - AVERTISSEMENT_MS && depuis < INACTIVITE_MS);
    };
    // Retour sur la page après une longue pause : vérifié tout de suite.
    const retour = () => document.visibilityState === "visible" && verifier();
    let dernier = 0;
    const geste = () => {
      if (Date.now() - dernier < 5000) return; // inutile d'écrire à chaque mouvement
      dernier = Date.now();
      noterActivite();
      setBientot(false);
    };
    verifier();
    const id = setInterval(verifier, 10_000);
    const gestes = ["pointerdown", "keydown", "scroll"] as const;
    gestes.forEach((g) => window.addEventListener(g, geste, { passive: true }));
    document.addEventListener("visibilitychange", retour);
    return () => {
      clearInterval(id);
      gestes.forEach((g) => window.removeEventListener(g, geste));
      document.removeEventListener("visibilitychange", retour);
    };
  }, [actif, deconnecter]);
  return bientot;
}

// ---------------------------------------------------------------------------
// Lectures
// ---------------------------------------------------------------------------

/** Réservations à valider : en attente, ou expirées jusqu'au lendemain du départ. */
export function useToValidate(statut: "pending" | "expired") {
  return useQuery({
    queryKey: ["admin", "a-valider", statut],
    queryFn: async () => {
      const hier = new Date(Date.now() - 24 * 3_600_000).toISOString();
      const lignes = await lire<AdminPassenger[]>(
        supabase
          .from("admin_passengers")
          .select()
          .eq("status", statut)
          .gt("departure_at", hier)
          .order("created_at"),
      );
      return toValidate(lignes);
    },
    refetchInterval: RELECTURE_MS,
  });
}

/** Paiements reçus par Wave qui n'ont pas pu donner de billet. */
export function useWaveAlerts() {
  return useQuery({
    queryKey: ["admin", "paiements-wave"],
    queryFn: () => lire<WaveAlert[]>(supabase.from("admin_wave_alerts").select().order("paid_at")),
    refetchInterval: RELECTURE_MS,
  });
}

// Relus à chaque ouverture de page, puis seulement après un enregistrement : une
// relecture ne doit pas effacer une saisie en cours.
const FORMULAIRE = { staleTime: Infinity, gcTime: 0 };

export function useAdminUniversities() {
  return useQuery({
    queryKey: ["admin", "universites"],
    queryFn: () => lire<University[]>(supabase.from("universities").select().order("position")),
    ...FORMULAIRE,
  });
}

/** Arrêts et points d'un voyage, fermés compris. */
export function useTripStops(tripId: string) {
  return useQuery({
    queryKey: ["admin", "arrets", tripId],
    queryFn: async () => {
      const [stops, points] = await Promise.all([
        lire<PublicStop[]>(
          supabase.from("trip_stops").select().eq("trip_id", tripId).order("position"),
        ),
        lire<(PublicBoardingPoint & { is_active: boolean })[]>(
          supabase.from("boarding_points").select().eq("trip_id", tripId).order("position"),
        ),
      ]);
      return { stops, points };
    },
    ...FORMULAIRE,
  });
}

/** Réglages complets, avec le lien Wave que le site public ne montre pas. */
export function useAdminSettings() {
  return useQuery({
    queryKey: ["admin", "reglages"],
    queryFn: () => lire<AdminSettings>(supabase.from("public_settings").select().single()),
  });
}

/** Date de la dernière sauvegarde téléchargée, lue dans le journal ; null : aucune. */
export function useLastBackup() {
  const { isOwner } = useAdmin();
  return useQuery({
    queryKey: ["admin", "sauvegarde"],
    enabled: isOwner,
    queryFn: async () => {
      const lignes = await lire<{ at: string }[]>(
        supabase
          .from("admin_journal")
          .select("at")
          .eq("action", "Sauvegarde téléchargée")
          .order("at", { ascending: false })
          .limit(1),
      );
      return lignes[0]?.at ?? null;
    },
  });
}

/** Tous les voyages, corbeille comprise ; les plus proches en premier. */
export function useAdminTrips() {
  return useQuery({
    queryKey: ["admin", "voyages"],
    queryFn: () =>
      lire<AdminTrip[]>(
        supabase.from("admin_trips").select().order("departure_at").order("bus_number"),
      ),
    refetchInterval: RELECTURE_MS,
  });
}

/** Passagers d'un voyage, tous statuts confondus, par ordre alphabétique. */
export function useTripPassengers(tripId: string) {
  return useQuery({
    queryKey: ["admin", "passagers", tripId],
    queryFn: () =>
      lire<AdminPassenger[]>(
        supabase.from("admin_passengers").select().eq("trip_id", tripId).order("full_name"),
      ),
    refetchInterval: RELECTURE_MS,
  });
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

/**
 * Une action de l'administration : après réussite, toutes les listes sont relues
 * et un message confirme. L'erreur reste dans `error`, à afficher près du bouton.
 */
export function useAdminAction<V = void, R = unknown>(
  action: (variables: V) => Promise<R>,
  options: { message?: string | ((r: R) => string); onDone?: (r: R) => void } = {},
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: action,
    onSuccess: async (r) => {
      await queryClient.invalidateQueries();
      const { message } = options;
      if (message) toast(typeof message === "function" ? message(r) : message);
      options.onDone?.(r);
    },
  });
}
