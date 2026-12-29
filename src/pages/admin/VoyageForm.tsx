import { FilePlus2 } from "lucide-react";
import { useCallback, useRef, useState, type ReactNode } from "react";
import { Link, useBlocker, useNavigate, useParams, useSearchParams } from "react-router";

import { ActionError, PageHead } from "@/components/admin/parts";
import { RouteEditor } from "@/components/admin/route-editor";
import { TripBand, TripRoute } from "@/components/trips/trip-parts";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card, SectionTitle } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/field";
import { Loaded } from "@/components/ui/loaded";
import { Notice } from "@/components/ui/notice";
import { Sheet } from "@/components/ui/sheet";
import {
  useAdmin,
  useAdminAction,
  useAdminSettings,
  useAdminTrips,
  useAdminUniversities,
  useTripStops,
} from "@/hooks/useAdmin";
import type { AdminTrip, University } from "@/lib/domain/admin-types";
import { nextBusLabel } from "@/lib/domain/admin-view";
import { newPoint, newStop, reversed, routeOf } from "@/lib/domain/route-draft";
import {
  BOARDING,
  draftErrors,
  draftOf,
  tripPayload,
  type DraftErrors,
  type TripDraft,
} from "@/lib/domain/trip-draft";
import type { Direction } from "@/lib/domain/types";
import { adminRpc } from "@/lib/rpc";
import { cn } from "@/lib/utils";

/** Lieux de rendez-vous habituels de l'université, à défaut un champ vide. */
const rendezVous = (u: University) =>
  u.campus_points.length > 0 ? u.campus_points.map((nom) => newPoint(nom)) : [newPoint()];

/** Caravanes proposées comme modèles avant « Voir toutes les caravanes ». */
const MODELES = 6;

/**
 * Nouvelle caravane. Sans rien dans l'adresse, on choisit d'abord comment commencer :
 * - « ?universite=… » : formulaire vide ;
 * - « ?copie=… » : un bus de plus au même départ, seul le numéro du bus change ;
 * - « ?modele=… » : le trajet et les prix d'une autre caravane, pour une autre date.
 */
export function VoyageNouveau() {
  const [params] = useSearchParams();
  const trips = useAdminTrips();
  const universites = useAdminUniversities();
  return (
    <>
      <PageHead title="Nouvelle caravane" />
      <Loaded query={trips}>
        {(liste) => (
          <Loaded query={universites}>
            {(unis) => {
              const autre = liste.find((t) => t.id === params.get("modele"));
              if (autre) {
                return (
                  <AvecTrajet trip={autre} universites={unis}>
                    {(d) => <Formulaire initial={{ ...d, date: "" }} universites={unis} />}
                  </AvecTrajet>
                );
              }
              const modele = liste.find((t) => t.id === params.get("copie"));
              if (modele) {
                const bus = nextBusLabel(
                  liste.filter(
                    (t) =>
                      t.route_id === modele.route_id &&
                      t.direction === modele.direction &&
                      t.departure_at === modele.departure_at,
                  ),
                );
                return (
                  <AvecTrajet trip={modele} universites={unis}>
                    {(d) => <Formulaire initial={{ ...d, bus }} universites={unis} />}
                  </AvecTrajet>
                );
              }
              // Nombre de places proposé : celui de la dernière caravane créée.
              const derniere = [...liste].sort((a, b) =>
                b.created_at.localeCompare(a.created_at),
              )[0];
              const modeles = [...liste]
                .filter((t) => !t.deleted_at)
                .sort((a, b) => b.departure_at.localeCompare(a.departure_at));
              if (!params.has("universite") && modeles.length > 0) {
                return <Depart modeles={modeles} />;
              }
              const universite =
                unis.find((u) => u.id === params.get("universite")) ??
                unis.find((u) => u.is_open) ??
                unis[0]!;
              const initial: TripDraft = {
                universityId: universite.id,
                direction: "to_campus",
                end: newStop(),
                stops: [],
                campus: rendezVous(universite),
                bus: "Bus 1",
                date: "",
                time: "17:30",
                boarding: BOARDING.to_campus,
                closesBefore: "1",
                capacity: String(derniere?.capacity ?? 60),
              };
              return <Formulaire initial={initial} universites={unis} />;
            }}
          </Loaded>
        )}
      </Loaded>
    </>
  );
}

/** Par quoi commencer : une caravane vide, ou une caravane déjà faite. */
function Depart({ modeles }: { modeles: AdminTrip[] }) {
  const [tout, setTout] = useState(false);
  return (
    <div className="space-y-5">
      <Link
        to="?universite="
        className="flex items-center gap-4 rounded-[20px] bg-white p-5 shadow-card transition-transform hover:-translate-y-0.5"
      >
        <FilePlus2 aria-hidden className="size-8 shrink-0 text-orange-700" />
        <span className="leading-snug">
          <strong className="block text-lg font-extrabold">Caravane vide</strong>
          <span className="text-muted-foreground">Vous écrivez le trajet et les prix.</span>
        </span>
      </Link>
      <div className="space-y-1">
        <SectionTitle>Ou réutiliser une caravane</SectionTitle>
        <p className="leading-snug text-muted-foreground">
          Le trajet, les prix, les lieux et les heures sont repris. Il reste la date à choisir, et
          vous pouvez tout modifier. Aucun passager n&apos;est copié.
        </p>
      </div>
      <ul className="grid gap-4 lg:grid-cols-2">
        {(tout ? modeles : modeles.slice(0, MODELES)).map((t) => (
          <li key={t.id}>
            <Link
              to={`?modele=${t.id}`}
              className="block overflow-hidden rounded-[20px] bg-white shadow-card transition-transform hover:-translate-y-0.5"
            >
              <TripBand trip={t} />
              <div className="p-4">
                <TripRoute trip={t} />
              </div>
            </Link>
          </li>
        ))}
      </ul>
      {!tout && modeles.length > MODELES && (
        <Button variant="outline" block onClick={() => setTout(true)}>
          Voir toutes les caravanes ({modeles.length})
        </Button>
      )}
    </div>
  );
}

export function VoyageModifier() {
  const { id = "" } = useParams();
  const trips = useAdminTrips();
  const universites = useAdminUniversities();
  return (
    <>
      <PageHead title="Modifier la caravane" />
      <Loaded query={trips}>
        {(liste) => {
          const trip = liste.find((t) => t.id === id);
          if (!trip) return <Notice tone="warning">Ce voyage est introuvable.</Notice>;
          return (
            <Loaded query={universites}>
              {(unis) => (
                <AvecTrajet trip={trip} universites={unis}>
                  {(d) => <Formulaire trip={trip} initial={d} universites={unis} />}
                </AvecTrajet>
              )}
            </Loaded>
          );
        }}
      </Loaded>
    </>
  );
}

/** Lit le trajet de ce voyage, puis remplit le formulaire. */
function AvecTrajet({
  trip,
  universites,
  children,
}: {
  trip: AdminTrip;
  universites: University[];
  children: (d: TripDraft) => ReactNode;
}) {
  return (
    <Loaded query={useTripStops(trip.id)}>
      {({ stops, points }) => {
        const trajet = routeOf(stops, points, trip.direction);
        // Un aller n'en a pas : ils serviront si on le retourne.
        if (trajet.campus.length === 0) {
          trajet.campus = rendezVous(universites.find((u) => u.id === trip.university_id)!);
        }
        return children(draftOf(trip, trajet));
      }}
    </Loaded>
  );
}

function Formulaire({
  trip,
  initial: donnees,
  universites,
}: {
  /** Voyage modifié ; absent pour une création. */
  trip?: AdminTrip;
  initial: TripDraft;
  universites: University[];
}) {
  const navigate = useNavigate();
  const { isOwner } = useAdmin();
  const reglages = useAdminSettings().data;
  const sansLien = reglages && !reglages.wave_auto && !reglages.wave_link;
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
      Object.fromEntries(
        Object.entries(e).filter(([cle]) =>
          cle === "route" ? !("end" in o || "stops" in o || "campus" in o) : !Object.hasOwn(o, cle),
        ),
      ),
    );
  };

  const universite = universites.find((u) => u.id === d.universityId)!;
  /** Changer de sens retourne le trajet et propose l'heure d'embarquement habituelle. */
  const changerSens = (sens: Direction) => {
    if (sens === d.direction) return;
    champ({ ...reversed(d, sens), boarding: BOARDING[sens] });
  };

  // Quitter la page en pleine saisie demande une confirmation.
  const enregistre = useRef(false);
  const modifie = d !== initial;
  const sortie = useBlocker(useCallback(() => modifie && !enregistre.current, [modifie]));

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
      onDone: (id) => {
        enregistre.current = true;
        void navigate(`/admin/voyages/${id}`, { replace: true });
      },
    },
  );
  const envoyer = (publier: boolean) => {
    const e = draftErrors(d, universite.city, new Date());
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
        <Field label="Université">
          <Select
            value={d.universityId}
            disabled={verrouille}
            onChange={(e) => {
              const u = universites.find((x) => x.id === e.target.value)!;
              champ({ universityId: u.id, campus: rendezVous(u) });
            }}
          >
            {universites.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
                {!u.is_open && " (fermée)"}
              </option>
            ))}
          </Select>
        </Field>
        <div role="group" aria-label="Sens" className="grid grid-cols-2 gap-2">
          {(["to_campus", "from_campus"] as const).map((sens) => (
            <button
              key={sens}
              type="button"
              aria-pressed={d.direction === sens}
              disabled={verrouille}
              onClick={() => changerSens(sens)}
              className={cn(
                "min-h-12 rounded-xl border-2 px-3 py-2 leading-tight font-bold transition-colors",
                d.direction === sens
                  ? "border-navy-900 bg-navy-900 text-white"
                  : "border-navy-900/15 bg-white disabled:opacity-40",
              )}
            >
              {sens === "to_campus" ? "Vers" : "Depuis"} {universite.city}
            </button>
          ))}
        </div>
        {verrouille && (
          <Notice tone="info">
            Des passagers sont inscrits : le départ, l&apos;arrivée et le sens ne changent plus. Ils
            gardent leur prix si vous modifiez les arrêts.
          </Notice>
        )}
        <RouteEditor
          route={d}
          universite={universite}
          verrouille={verrouille}
          erreur={erreurs.route}
          onChange={champ}
        />
        {erreurs.route && (
          <Notice tone="error" role="alert">
            {erreurs.route}
          </Notice>
        )}
      </Bloc>

      <Bloc titre="Bus">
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

      {sansLien && (
        <Notice tone="warning">
          Pour publier une caravane, ajoutez d&apos;abord votre{" "}
          <Link to="/admin/reglages/paiement" className="font-bold underline">
            lien Wave dans les réglages
          </Link>
          .
        </Notice>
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
      <Sheet
        open={sortie.state === "blocked"}
        onClose={() => sortie.reset?.()}
        title="Quitter sans enregistrer ?"
        footer={
          <>
            <Button variant="danger" className="sm:flex-1" onClick={() => sortie.proceed?.()}>
              Oui, tout perdre
            </Button>
            <Button variant="outline" className="sm:flex-1" onClick={() => sortie.reset?.()}>
              Rester ici
            </Button>
          </>
        }
      >
        Cette caravane n&apos;est pas encore enregistrée.
      </Sheet>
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
