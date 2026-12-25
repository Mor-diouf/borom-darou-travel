import { useState, type ReactNode } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";

import { ActionError, PageHead } from "@/components/admin/parts";
import { Button, ButtonAnchor, ButtonLink } from "@/components/ui/button";
import { Card, SectionTitle } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/field";
import { Loaded } from "@/components/ui/loaded";
import { Notice } from "@/components/ui/notice";
import { useAdmin, useAdminAction, useAdminLines, useAdminTrips } from "@/hooks/useAdmin";
import { useSettings } from "@/hooks/useSettings";
import type { AdminTrip, Route, University } from "@/lib/domain/admin-types";
import { nextBusLabel } from "@/lib/domain/admin-view";
import { routeLabel, travelCities } from "@/lib/domain/public-types";
import {
  draftErrors,
  draftOf,
  tripPayload,
  type DraftErrors,
  type TripDraft,
} from "@/lib/domain/trip-draft";
import type { Direction } from "@/lib/domain/types";
import { adminRpc } from "@/lib/rpc";
import { cn } from "@/lib/utils";

interface Lignes {
  universities: University[];
  routes: Route[];
}

/** Heure d'embarquement habituelle de la ligne, dans ce sens. */
const embarquement = (r: Route | undefined, sens: Direction) =>
  (r ? (sens === "to_campus" ? r.boarding_time_to : r.boarding_time_from) : "").slice(0, 5);

/** Nouvelle caravane ; « ?copie=… » reprend tout d'une autre, sauf le numéro du bus. */
export function VoyageNouveau() {
  const [params] = useSearchParams();
  const trips = useAdminTrips();
  const lignes = useAdminLines();
  return (
    <>
      <PageHead title="Nouvelle caravane" />
      <Loaded query={trips}>
        {(liste) => (
          <Loaded query={lignes}>
            {(l) => {
              const modele = liste.find((t) => t.id === params.get("copie"));
              // Lien et capacité proposés : ceux de la dernière caravane créée.
              const derniere = [...liste].sort((a, b) =>
                b.created_at.localeCompare(a.created_at),
              )[0];
              const universite =
                l.universities.find((u) => u.id === params.get("universite")) ??
                l.universities.find((u) => u.is_open) ??
                l.universities[0]!;
              const ligne = l.routes.find((r) => r.university_id === universite.id);
              const initial: TripDraft = modele
                ? {
                    ...draftOf(modele),
                    bus: nextBusLabel(
                      liste.filter(
                        (t) =>
                          t.route_id === modele.route_id &&
                          t.direction === modele.direction &&
                          t.departure_at === modele.departure_at,
                      ),
                    ),
                  }
                : {
                    universityId: universite.id,
                    routeId: ligne?.id ?? "",
                    direction: "to_campus",
                    bus: "Bus 1",
                    date: "",
                    time: "17:30",
                    boarding: embarquement(ligne, "to_campus"),
                    closesBefore: "1",
                    capacity: String(derniere?.capacity ?? 60),
                    paymentUrl: derniere?.payment_url ?? "",
                  };
              return <Formulaire initial={initial} lignes={l} />;
            }}
          </Loaded>
        )}
      </Loaded>
    </>
  );
}

export function VoyageModifier() {
  const { id = "" } = useParams();
  const trips = useAdminTrips();
  const lignes = useAdminLines();
  return (
    <>
      <PageHead title="Modifier la caravane" />
      <Loaded query={trips}>
        {(liste) => {
          const trip = liste.find((t) => t.id === id);
          if (!trip) return <Notice tone="warning">Ce voyage est introuvable.</Notice>;
          return (
            <Loaded query={lignes}>
              {(l) => <Formulaire trip={trip} initial={draftOf(trip)} lignes={l} />}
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
  lignes: { universities, routes },
}: {
  /** Voyage modifié ; absent pour une création. */
  trip?: AdminTrip;
  initial: TripDraft;
  lignes: Lignes;
}) {
  const navigate = useNavigate();
  const { isOwner } = useAdmin();
  const auto = useSettings().wave_auto;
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

  const universite = universities.find((u) => u.id === d.universityId)!;
  const choix = routes.filter((r) => r.university_id === d.universityId);
  const ligne = routes.find((r) => r.id === d.routeId);
  const tarifs = ligne?.stops.filter((s) => s.fare > 0).length ?? 0;
  /** Changer de ligne ou de sens propose l'heure d'embarquement habituelle. */
  const trajet = (r: Route | undefined, direction: Direction) =>
    champ({ routeId: r?.id ?? "", direction, boarding: embarquement(r, direction) || d.boarding });

  const enregistrer = useAdminAction(
    async (publier: boolean) => {
      if (trip) {
        await adminRpc("admin_update_trip", {
          p_trip_id: trip.id,
          p_version: version,
          p_payload: tripPayload(d),
        });
        return trip.id;
      }
      const r = await adminRpc<{ id: string }>("admin_create_trip", {
        p_payload: { ...tripPayload(d), is_published: publier },
      });
      return r.id;
    },
    {
      message: trip ? "Caravane modifiée" : "Caravane créée",
      onDone: (id) => void navigate(`/admin/voyages/${id}`, { replace: true }),
    },
  );
  const envoyer = (publier: boolean) => {
    const e = draftErrors(d, publier || Boolean(trip?.is_published), !auto, new Date());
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

  // Des passagers inscrits : leurs arrêts dépendent du trajet, qui ne change plus.
  const verrouille = Boolean(trip && trip.pending + trip.confirmed > 0);
  return (
    <form className="space-y-5" onSubmit={(e) => e.preventDefault()}>
      <Bloc titre="Trajet">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Université">
            <Select
              value={d.universityId}
              disabled={verrouille}
              onChange={(e) => {
                const universityId = e.target.value;
                champ({ universityId });
                trajet(
                  routes.find((r) => r.university_id === universityId),
                  d.direction,
                );
              }}
            >
              {universities.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                  {!u.is_open && " (fermée)"}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Trajet" error={erreurs.routeId}>
            <Select
              value={d.routeId}
              disabled={verrouille}
              onChange={(e) =>
                trajet(
                  routes.find((r) => r.id === e.target.value),
                  d.direction,
                )
              }
            >
              {choix.length === 0 && <option value="">Aucun trajet</option>}
              {choix.map((r) => (
                <option key={r.id} value={r.id}>
                  {[...r.cities, universite.city].join(" – ")}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        {ligne && (
          <div role="group" aria-label="Sens" className="grid gap-2 sm:grid-cols-2">
            {(["to_campus", "from_campus"] as const).map((sens) => (
              <button
                key={sens}
                type="button"
                aria-pressed={d.direction === sens}
                disabled={verrouille}
                onClick={() => trajet(ligne, sens)}
                className={cn(
                  "min-h-14 rounded-xl border-2 px-3 py-2 leading-tight font-bold transition-colors",
                  d.direction === sens
                    ? "border-navy-900 bg-navy-900 text-white"
                    : "border-navy-900/15 bg-white disabled:hidden",
                )}
              >
                {routeLabel(travelCities(ligne.cities, universite.city, sens))}
              </button>
            ))}
          </div>
        )}
        {verrouille ? (
          <p className="text-sm text-muted-foreground">
            Des passagers sont inscrits : le trajet ne change plus.
          </p>
        ) : (
          ligne && (
            <Notice tone={tarifs > 0 ? "info" : "warning"}>
              {tarifs > 0
                ? `${tarifs} ${tarifs > 1 ? "arrêts avec leur prix" : "arrêt avec son prix"}. `
                : "Ce trajet n'a pas encore de prix : la caravane ne peut pas être publiée. "}
              <Link to={`/admin/lignes?ligne=${ligne.id}`} className="font-bold underline">
                Arrêts et tarifs
              </Link>
            </Notice>
          )
        )}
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

      {/* Mode automatique : Wave ouvre une page au montant exact, sans lien à saisir. */}
      {!auto && (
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
      )}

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

function Bloc({ titre, children }: { titre: string; children: ReactNode }) {
  return (
    <Card className="space-y-4">
      <SectionTitle>{titre}</SectionTitle>
      {children}
    </Card>
  );
}
