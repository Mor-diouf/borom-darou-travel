import { Plus, Trash2 } from "lucide-react";
import { useCallback, useRef, useState } from "react";
import { useBlocker, useSearchParams } from "react-router";

import { ActionError, PageHead } from "@/components/admin/parts";
import { StopsEditor } from "@/components/admin/route-editor";
import { Button } from "@/components/ui/button";
import { Card, SectionTitle } from "@/components/ui/card";
import { Checkbox, Field, Input, Select } from "@/components/ui/field";
import { Loaded } from "@/components/ui/loaded";
import { Notice } from "@/components/ui/notice";
import { Sheet } from "@/components/ui/sheet";
import { useAdmin, useAdminAction, useAdminLines } from "@/hooks/useAdmin";
import type { Route, University } from "@/lib/domain/admin-types";
import {
  newKey,
  routeDraft,
  routeError,
  routePayload,
  type PointDraft,
  type RouteDraft,
} from "@/lib/domain/route-draft";
import { adminRpc } from "@/lib/rpc";

const NOUVELLE = "nouvelle";

/** « Arrêts et tarifs » : les trajets de chaque université, leurs arrêts, points et prix. */
export function Lignes() {
  const { isOwner } = useAdmin();
  const query = useAdminLines();
  // L'université et la ligne sont dans l'adresse : on y arrive aussi depuis une caravane.
  const [params, setParams] = useSearchParams();
  if (!isOwner) {
    return <Notice tone="info">Seul le responsable peut modifier les arrêts et les tarifs.</Notice>;
  }
  return (
    <>
      <PageHead title="Arrêts et tarifs" />
      <Loaded query={query}>
        {({ universities, routes }) => {
          const demandee = routes.find((r) => r.id === params.get("ligne"));
          const u =
            universities.find(
              (x) => x.id === (demandee?.university_id ?? params.get("universite")),
            ) ?? universities[0]!;
          const lignes = routes.filter((r) => r.university_id === u.id);
          const ligne =
            params.get("ligne") === NOUVELLE ? undefined : (demandee ?? lignes[0] ?? undefined);
          return (
            <>
              <Card className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Université">
                    <Select
                      value={u.id}
                      onChange={(e) => setParams({ universite: e.target.value })}
                    >
                      {universities.map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.name}
                          {!x.is_open && " (fermée)"}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Trajet">
                    <Select
                      value={ligne?.id ?? NOUVELLE}
                      onChange={(e) => setParams({ universite: u.id, ligne: e.target.value })}
                    >
                      {lignes.map((r) => (
                        <option key={r.id} value={r.id}>
                          {[...r.cities, u.city].join(" – ")}
                        </option>
                      ))}
                      <option value={NOUVELLE}>+ Nouveau trajet</option>
                    </Select>
                  </Field>
                </div>
                <p className="text-[15px] leading-snug text-muted-foreground">
                  Enregistrez les arrêts dans l&apos;ordre de l&apos;aller, vers {u.city}, avec les
                  prix en F CFA. L&apos;enregistrement met à jour les caravanes à venir dans les
                  deux sens : au retour, l&apos;ordre est inversé. Les réservations existantes
                  gardent leur prix et leur paiement.
                </p>
              </Card>
              {/* La version change à chaque enregistrement : le formulaire repart de la base. */}
              <EditeurLigne
                key={ligne ? `${ligne.id}-${ligne.version}` : `${NOUVELLE}-${u.id}`}
                universite={u}
                ligne={ligne}
                onSaved={(id) => setParams({ universite: u.id, ligne: id }, { replace: true })}
                onDeleted={() => setParams({ universite: u.id }, { replace: true })}
              />
              <EditeurUniversite
                key={`${u.id}-${JSON.stringify(u.campus_points)}`}
                universite={u}
              />
            </>
          );
        }}
      </Loaded>
    </>
  );
}

function EditeurLigne({
  universite,
  ligne,
  onSaved,
  onDeleted,
}: {
  universite: University;
  /** Absente : nouveau trajet. */
  ligne?: Route;
  onSaved: (id: string) => void;
  onDeleted: () => void;
}) {
  const [initial] = useState<RouteDraft>(() => routeDraft(ligne ?? { cities: [], stops: [] }));
  const [d, setD] = useState(initial);
  const [erreur, setErreur] = useState<string | null>(null);
  const [suppression, setSuppression] = useState(false);
  const modifie = d !== initial;

  // Quitter la page avec des changements non enregistrés demande une confirmation.
  const enregistre = useRef(false);
  const sortie = useBlocker(useCallback(() => modifie && !enregistre.current, [modifie]));

  const enregistrer = useAdminAction(
    () =>
      adminRpc<{ id: string; trips: number }>("admin_save_route", {
        p_route_id: ligne?.id ?? null,
        p_version: ligne?.version ?? null,
        p_payload: { university_id: universite.id, ...routePayload(d) },
      }),
    {
      message: (r) =>
        r.trips === 0
          ? "Trajet enregistré"
          : `Trajet enregistré, ${r.trips > 1 ? `${r.trips} caravanes mises` : "1 caravane mise"} à jour`,
      onDone: (r) => {
        enregistre.current = true;
        onSaved(r.id);
      },
    },
  );
  const supprimer = useAdminAction(
    () => adminRpc("admin_delete_route", { p_route_id: ligne?.id }),
    {
      message: "Trajet supprimé",
      onDone: () => {
        enregistre.current = true;
        onDeleted();
      },
    },
  );
  const envoyer = () => {
    const e = routeError(d);
    setErreur(e);
    if (!e) enregistrer.mutate();
  };
  const sansTarif = d.stops.filter((s) => s.name.trim() && !Number(s.fare)).length;

  return (
    <Card className="space-y-5">
      <Field
        label="Villes du trajet, dans l'ordre"
        hint={`Séparées par des virgules, sans ${universite.city} : Dakar, Mbour`}
      >
        <Input
          value={d.cities}
          maxLength={200}
          onChange={(e) => setD({ ...d, cities: e.target.value })}
        />
      </Field>
      {sansTarif > 0 && (
        <Notice tone="warning">
          {sansTarif > 1 ? `${sansTarif} arrêts n'ont` : "1 arrêt n'a"} pas encore de prix : les
          étudiants ne {sansTarif > 1 ? "les" : "le"} voient pas.
        </Notice>
      )}
      <StopsEditor stops={d.stops} onChange={(stops) => setD({ ...d, stops })} />
      {erreur && (
        <Notice tone="error" role="alert">
          {erreur}
        </Notice>
      )}
      <ActionError error={enregistrer.error ?? supprimer.error} />
      <div className="flex flex-col gap-2 sm:flex-row-reverse">
        <Button size="lg" disabled={!modifie || enregistrer.isPending} onClick={envoyer}>
          {enregistrer.isPending ? "Enregistrement…" : "Enregistrer le trajet"}
        </Button>
        {ligne && (
          <Button
            variant="ghost"
            size="lg"
            className="text-destructive"
            onClick={() => setSuppression(true)}
          >
            Supprimer ce trajet
          </Button>
        )}
      </div>

      <Sheet
        open={suppression}
        onClose={() => setSuppression(false)}
        title="Supprimer ce trajet ?"
        footer={
          <Button
            variant="danger"
            block
            disabled={supprimer.isPending}
            onClick={() => {
              setSuppression(false);
              supprimer.mutate();
            }}
          >
            Oui, supprimer
          </Button>
        }
      >
        Ses arrêts et ses tarifs sont effacés. Un trajet qui a déjà servi à une caravane ne peut pas
        être supprimé.
      </Sheet>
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
        Les changements de ce trajet ne sont pas encore enregistrés.
      </Sheet>
    </Card>
  );
}

/** Ouvrir ou fermer une université, et ses lieux de rendez-vous au retour. */
function EditeurUniversite({ universite: u }: { universite: University }) {
  const [points, setPoints] = useState<Pick<PointDraft, "key" | "name" | "was">[]>(() =>
    u.campus_points.map((name) => ({ key: newKey(), name, was: name })),
  );
  const enregistrer = useAdminAction(
    (p_payload: object) => adminRpc("admin_save_university", { p_id: u.id, p_payload }),
    { message: "Université enregistrée" },
  );
  return (
    <Card className="space-y-5">
      <div>
        <SectionTitle>{u.name}</SectionTitle>
        <p className="text-muted-foreground">{u.short_name}</p>
      </div>
      <Checkbox
        checked={u.is_open}
        disabled={enregistrer.isPending}
        onChange={(e) => enregistrer.mutate({ is_open: e.target.checked })}
      >
        <strong>Réservations ouvertes</strong>
        <span className="block text-[15px] text-muted-foreground">
          Sinon, l&apos;université est affichée « indisponible pour l&apos;instant ».
        </span>
      </Checkbox>
      <div className="space-y-3">
        <div>
          <h3 className="font-bold">Rendez-vous au retour</h3>
          <p className="text-[15px] text-muted-foreground">
            Où les étudiants montent à {u.city}. Sans lieu précis : « {u.name} ».
          </p>
        </div>
        {points.map((p, i) => (
          <div key={p.key} className="flex items-center gap-2">
            <Input
              aria-label={`Lieu de rendez-vous ${i + 1}`}
              value={p.name}
              maxLength={80}
              onChange={(e) =>
                setPoints(points.map((x) => (x.key === p.key ? { ...x, name: e.target.value } : x)))
              }
            />
            <button
              type="button"
              aria-label={`Supprimer ${p.name}`}
              onClick={() => setPoints(points.filter((x) => x.key !== p.key))}
              className="flex size-11 shrink-0 items-center justify-center rounded-lg text-destructive hover:bg-sky-50"
            >
              <Trash2 aria-hidden className="size-5" />
            </button>
          </div>
        ))}
        <div className="grid gap-2 sm:grid-cols-2">
          <Button
            variant="outline"
            onClick={() => setPoints([...points, { key: newKey(), name: "" }])}
          >
            <Plus aria-hidden /> Ajouter un lieu
          </Button>
          <Button
            variant="navy"
            disabled={enregistrer.isPending}
            onClick={() =>
              enregistrer.mutate({
                campus_points: points
                  .filter((p) => p.name.trim())
                  .map(({ name, was }) => ({ name: name.trim(), was })),
              })
            }
          >
            Enregistrer les lieux
          </Button>
        </div>
      </div>
      <ActionError error={enregistrer.error} />
    </Card>
  );
}
