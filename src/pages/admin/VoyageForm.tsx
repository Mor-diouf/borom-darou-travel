import { useQuery } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";

import { ActionError, Loaded, PageHead } from "@/components/admin/parts";
import { PointsEditor, StopsEditor } from "@/components/admin/route-editor";
import { Button, ButtonAnchor, ButtonLink } from "@/components/ui/button";
import { Card, SectionTitle } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { useAdmin, useAdminAction, useAdminTrips } from "@/hooks/useAdmin";
import type { AdminTrip } from "@/lib/domain/admin-types";
import { nextBusLabel } from "@/lib/domain/admin-view";
import {
  draftErrors,
  draftOf,
  routePayload,
  tripPayload,
  type DraftErrors,
  type TripDraft,
} from "@/lib/domain/trip-draft";
import type { Origin } from "@/lib/domain/types";
import { adminRpc, lire } from "@/lib/rpc";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";

type Route = Pick<TripDraft, "stops" | "points">;
interface StopRow {
  id: string;
  name: string;
  fare: number;
}

/** Arrêts et points : ceux d'un voyage, ou ceux du modèle de ce sens. */
async function lireItineraire(source: { trip: string } | { origin: Origin }): Promise<Route> {
  if ("trip" in source) {
    const [stops, points] = await Promise.all([
      lire<StopRow[]>(
        supabase.from("trip_stops").select().eq("trip_id", source.trip).order("position"),
      ),
      lire<{ id: string; stop_id: string | null; name: string; is_active: boolean }[]>(
        supabase.from("boarding_points").select().eq("trip_id", source.trip).order("position"),
      ),
    ]);
    return {
      stops: stops.map((s) => ({ key: s.id, id: s.id, name: s.name, fare: String(s.fare) })),
      points: points.map((p) => ({
        key: p.id,
        id: p.id,
        stopKey: p.stop_id,
        name: p.name,
        is_active: p.is_active,
      })),
    };
  }
  const [stops, points] = await Promise.all([
    lire<Omit<StopRow, "id">[]>(
      supabase.from("route_template_stops").select().eq("origin", source.origin).order("position"),
    ),
    lire<{ id: number; stop_name: string | null; name: string }[]>(
      supabase.from("route_template_points").select().eq("origin", source.origin).order("position"),
    ),
  ]);
  return {
    stops: stops.map((s) => ({ key: s.name, name: s.name, fare: String(s.fare) })),
    points: points.map((p) => ({
      key: String(p.id),
      stopKey: p.stop_name,
      name: p.name,
      is_active: true,
    })),
  };
}

/** Nouvelle caravane ; « ?copie=… » reprend tout d'une autre, sauf le numéro du bus. */
export function VoyageNouveau() {
  const [params] = useSearchParams();
  const trips = useAdminTrips();
  const copie = params.get("copie");
  const [origin, setOrigin] = useState<Origin>("Ziguinchor");
  const itineraire = useQuery({
    queryKey: ["admin", "itineraire", copie ?? origin],
    queryFn: () => lireItineraire(copie ? { trip: copie } : { origin }),
    staleTime: Infinity,
  });
  return (
    <>
      <PageHead title="Nouvelle caravane" />
      <Loaded query={trips}>
        {(liste) => {
          const modele = liste.find((t) => t.id === copie);
          const sens = modele?.origin ?? origin;
          // Lien et capacité proposés : ceux de la dernière caravane créée.
          const derniere = [...liste].sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
          const depart: Omit<TripDraft, keyof Route> = {
            origin: sens,
            date: "",
            time: sens === "Dakar" ? "17:30" : "19:30",
            boarding: sens === "Dakar" ? "15:30" : "17:30",
            closesBefore: "1",
            capacity: String(derniere?.capacity ?? 60),
            paymentUrl: derniere?.payment_url ?? "",
            ...(modele && draftOf(modele)),
            bus: nextBusLabel(
              modele ? liste.filter((t) => t.departure_at === modele.departure_at) : [],
            ),
          };
          return (
            <Loaded query={itineraire}>
              {(route) => (
                <Formulaire
                  key={sens}
                  initial={{
                    ...depart,
                    // Une copie crée de nouveaux arrêts : les anciens identifiants ne servent pas.
                    stops: route.stops.map(({ key, name, fare }) => ({ key, name, fare })),
                    points: route.points.map((p) => ({ ...p, id: undefined })),
                  }}
                  onOrigin={modele ? undefined : setOrigin}
                />
              )}
            </Loaded>
          );
        }}
      </Loaded>
    </>
  );
}

export function VoyageModifier() {
  const { id = "" } = useParams();
  const trips = useAdminTrips();
  const itineraire = useQuery({
    queryKey: ["admin", "itineraire", id],
    queryFn: () => lireItineraire({ trip: id }),
    staleTime: Infinity,
    gcTime: 0, // toujours relu à l'ouverture du formulaire
  });
  return (
    <>
      <PageHead title="Modifier la caravane" />
      <Loaded query={trips}>
        {(liste) => {
          const trip = liste.find((t) => t.id === id);
          if (!trip) return <Notice tone="warning">Ce voyage est introuvable.</Notice>;
          return (
            <Loaded query={itineraire}>
              {(route) => <Formulaire trip={trip} initial={{ ...draftOf(trip), ...route }} />}
            </Loaded>
          );
        }}
      </Loaded>
    </>
  );
}

function Formulaire({
  trip,
  initial: donnees,
  onOrigin,
}: {
  /** Voyage modifié ; absent pour une création. */
  trip?: AdminTrip;
  initial: TripDraft;
  onOrigin?: (o: Origin) => void;
}) {
  const navigate = useNavigate();
  const { isOwner } = useAdmin();
  // Valeurs et version lues à l'OUVERTURE : une relecture de la liste ne les change pas,
  // et la base refuse si un autre admin a enregistré entre-temps.
  const [initial] = useState(donnees);
  const [version] = useState(trip?.version ?? 0);
  const [d, setD] = useState(initial);
  const [erreurs, setErreurs] = useState<DraftErrors>({});
  const champ = (o: Partial<TripDraft>) => {
    setD((x) => ({ ...x, ...o }));
    // Un champ corrigé n'est plus signalé
    setErreurs((e) =>
      Object.fromEntries(Object.entries(e).filter(([cle]) => !Object.hasOwn(o, cle))),
    );
  };

  const enregistrer = useAdminAction(
    async (publier: boolean) => {
      if (!trip) {
        const r = await adminRpc<{ id: string }>("admin_create_trip", {
          p_payload: { ...tripPayload(d), ...routePayload(d), is_published: publier },
        });
        return r.id;
      }
      await modifier(trip.id, version, initial, d);
      return trip.id;
    },
    {
      message: trip ? "Caravane modifiée" : "Caravane créée",
      onDone: (id) => void navigate(`/admin/voyages/${id}`, { replace: true }),
    },
  );
  const envoyer = (publier: boolean) => {
    const e = draftErrors(d, publier || Boolean(trip?.is_published), new Date());
    setErreurs(e);
    if (Object.keys(e).length === 0) return enregistrer.mutate(publier);
    // Le premier champ à corriger est amené sous les yeux
    requestAnimationFrame(() =>
      document.querySelector("[role=alert]")?.scrollIntoView({ block: "center" }),
    );
  };
  if (!isOwner) {
    return <Notice tone="info">Seul le responsable peut créer ou modifier une caravane.</Notice>;
  }

  return (
    <form className="space-y-5" onSubmit={(e) => e.preventDefault()}>
      <Bloc titre="Trajet">
        <div className="grid gap-2 sm:grid-cols-2">
          {(["Ziguinchor", "Dakar"] as const).map((o) => (
            <button
              key={o}
              type="button"
              aria-pressed={d.origin === o}
              disabled={!onOrigin}
              onClick={() => onOrigin?.(o)}
              className={cn(
                "min-h-14 rounded-xl border-2 px-3 font-bold transition-colors",
                d.origin === o
                  ? "border-navy-900 bg-navy-900 text-white"
                  : "border-navy-900/15 bg-white disabled:hidden",
              )}
            >
              {o === "Dakar" ? "Dakar → Ziguinchor" : "Ziguinchor → Dakar"}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Nom du bus" error={erreurs.bus}>
            <Input value={d.bus} maxLength={40} onChange={(e) => champ({ bus: e.target.value })} />
          </Field>
          <Field label="Places" error={erreurs.capacity}>
            <Input
              inputMode="numeric"
              value={d.capacity}
              maxLength={3}
              onChange={(e) => champ({ capacity: e.target.value.replace(/\D/g, "") })}
            />
          </Field>
        </div>
      </Bloc>

      <Bloc titre="Date et heures">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Date du départ" error={erreurs.date}>
            <Input type="date" value={d.date} onChange={(e) => champ({ date: e.target.value })} />
          </Field>
          <Field label="Heure du départ" error={erreurs.time}>
            <Input type="time" value={d.time} onChange={(e) => champ({ time: e.target.value })} />
          </Field>
          <Field label="Heure d'embarquement" error={erreurs.boarding}>
            <Input
              type="time"
              value={d.boarding}
              onChange={(e) => champ({ boarding: e.target.value })}
            />
          </Field>
          <Field label="Fin des inscriptions">
            <Select
              value={d.closesBefore}
              onChange={(e) => champ({ closesBefore: e.target.value })}
            >
              {[...new Set(["1", "2", "4", "6", "12", "24", "48", initial.closesBefore])].map(
                (h) => (
                  <option key={h} value={h}>
                    {Math.round(Number(h) * 10) / 10} h avant le départ
                  </option>
                ),
              )}
            </Select>
          </Field>
        </div>
      </Bloc>

      <Bloc titre="Lien de paiement">
        <Field
          label="Lien Wave de cette caravane"
          error={erreurs.paymentUrl}
          hint={
            trip && trip.pending > 0
              ? "Les étudiants en attente verront aussitôt le nouveau lien."
              : "L'étudiant y est envoyé quand il appuie sur « Réserver et payer »."
          }
        >
          <Input
            type="url"
            inputMode="url"
            placeholder="https://pay.wave.com/…"
            value={d.paymentUrl}
            maxLength={500}
            onChange={(e) => champ({ paymentUrl: e.target.value })}
          />
        </Field>
        {/^https:\/\/\S+$/.test(d.paymentUrl.trim()) && (
          <ButtonAnchor variant="outline" size="sm" href={d.paymentUrl.trim()}>
            Essayer ce lien
          </ButtonAnchor>
        )}
      </Bloc>

      <Bloc titre={d.origin === "Dakar" ? "Lieux de montée et tarifs" : "Arrêts et tarifs"}>
        <StopsEditor
          stops={d.stops}
          onChange={(stops) =>
            champ({
              stops,
              // Un arrêt supprimé emporte ses points de montée
              points: d.points.filter(
                (p) => p.stopKey === null || stops.some((s) => s.key === p.stopKey),
              ),
            })
          }
        />
        <Erreur texte={erreurs.stops} />
      </Bloc>

      <Bloc titre="Points d'embarquement">
        <PointsEditor draft={d} onChange={(points) => champ({ points })} />
        <Erreur texte={erreurs.points} />
      </Bloc>

      <ActionError error={enregistrer.error} />
      <div className="flex flex-col gap-2 sm:flex-row-reverse sm:justify-start">
        <Button size="lg" disabled={enregistrer.isPending} onClick={() => envoyer(!trip)}>
          {enregistrer.isPending ? "Enregistrement…" : trip ? "Enregistrer" : "Créer et publier"}
        </Button>
        {trip ? (
          <ButtonLink to={`/admin/voyages/${trip.id}`} variant="outline" size="lg">
            Annuler
          </ButtonLink>
        ) : (
          <Button
            variant="outline"
            size="lg"
            disabled={enregistrer.isPending}
            onClick={() => envoyer(false)}
          >
            Garder en brouillon
          </Button>
        )}
      </div>
    </form>
  );
}

/** N'envoie que ce qui a changé. Chaque étape renvoie la version attendue par la suivante. */
async function modifier(id: string, version: number, avant: TripDraft, apres: TripDraft) {
  const change = (a: unknown, b: unknown) => JSON.stringify(a) !== JSON.stringify(b);
  let v = version;
  const etape = async (fonction: string, params: object) => {
    const r = await adminRpc<{ version: number }>(fonction, {
      p_trip_id: id,
      p_version: v,
      ...params,
    });
    v = r.version;
  };
  // Itinéraire d'abord : c'est lui que la base peut refuser (arrêt déjà choisi).
  if (change(avant.stops, apres.stops)) {
    await etape("admin_save_stops", {
      p_stops: apres.stops.map((s) => ({ id: s.id, name: s.name.trim(), fare: Number(s.fare) })),
    });
  }
  if (change(avant.points, apres.points)) {
    // Un arrêt ajouté vient de recevoir son identifiant : on le retrouve par son nom.
    const arrets = await lire<StopRow[]>(supabase.from("trip_stops").select().eq("trip_id", id));
    const idArret = (key: string | null) => {
      const nom = apres.stops.find((s) => s.key === key)?.name.trim();
      return arrets.find((s) => s.name === nom)?.id ?? null;
    };
    await etape("admin_save_boarding_points", {
      p_points: apres.points.map((p) => ({
        id: p.id,
        stop_id: idArret(p.stopKey),
        name: p.name.trim(),
        is_active: p.is_active,
      })),
    });
  }
  if (change(tripPayload(avant), tripPayload(apres))) {
    await etape("admin_update_trip", { p_payload: tripPayload(apres) });
  }
}

function Bloc({ titre, children }: { titre: string; children: ReactNode }) {
  return (
    <Card className="space-y-4">
      <SectionTitle>{titre}</SectionTitle>
      {children}
    </Card>
  );
}

function Erreur({ texte }: { texte?: string }) {
  return texte ? (
    <p role="alert" className="text-sm font-semibold text-error">
      {texte}
    </p>
  ) : null;
}
