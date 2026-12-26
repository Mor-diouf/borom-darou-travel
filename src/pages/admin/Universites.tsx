import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";

import { ActionError, PageHead } from "@/components/admin/parts";
import { Button } from "@/components/ui/button";
import { Card, SectionTitle } from "@/components/ui/card";
import { Checkbox, Input } from "@/components/ui/field";
import { Loaded } from "@/components/ui/loaded";
import { Notice } from "@/components/ui/notice";
import { useAdmin, useAdminAction, useAdminUniversities } from "@/hooks/useAdmin";
import type { University } from "@/lib/domain/admin-types";
import { newPoint } from "@/lib/domain/route-draft";
import { adminRpc } from "@/lib/rpc";

/** Ouvrir ou fermer une université, et ses lieux de rendez-vous habituels. */
export function Universites() {
  const { isOwner } = useAdmin();
  const query = useAdminUniversities();
  if (!isOwner) {
    return <Notice tone="info">Seul le responsable peut modifier les universités.</Notice>;
  }
  return (
    <>
      <PageHead title="Universités" />
      <Loaded query={query}>
        {(universites) => (
          <div className="grid items-start gap-4 lg:grid-cols-2">
            {universites.map((u) => (
              // Après un enregistrement, le formulaire repart de la base.
              <Editeur key={`${u.id}-${JSON.stringify(u.campus_points)}`} universite={u} />
            ))}
          </div>
        )}
      </Loaded>
    </>
  );
}

function Editeur({ universite: u }: { universite: University }) {
  const [points, setPoints] = useState(() => u.campus_points.map((name) => newPoint(name)));
  const enregistrer = useAdminAction(
    (p_payload: object) => adminRpc("admin_save_university", { p_id: u.id, p_payload }),
    { message: "Université enregistrée" },
  );
  return (
    <Card className="space-y-5" role="group" aria-label={u.name}>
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
            Proposés quand vous créez une caravane depuis {u.city}. Vous pouvez les changer pour
            chaque caravane.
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
          <Button variant="outline" onClick={() => setPoints([...points, newPoint()])}>
            <Plus aria-hidden /> Ajouter un lieu
          </Button>
          <Button
            variant="navy"
            disabled={enregistrer.isPending}
            onClick={() =>
              enregistrer.mutate({
                campus_points: points.map((p) => p.name.trim()).filter(Boolean),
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
