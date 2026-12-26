import { ArrowDown, ArrowUp, MapPin, Plus, Trash2 } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import type { University } from "@/lib/domain/admin-types";
import {
  newPoint,
  newStop,
  type PointDraft,
  type RouteDraft,
  type StopDraft,
} from "@/lib/domain/route-draft";
import { cn } from "@/lib/utils";

const icone =
  "flex size-11 shrink-0 items-center justify-center rounded-lg text-navy-900 hover:bg-sky-100 disabled:opacity-30 [&_svg]:size-5";

/**
 * Le trajet d'une caravane : lieu de départ et lieu d'arrivée, puis les arrêts entre
 * les deux. L'université occupe un bout, l'organisateur écrit le reste.
 */
export function RouteEditor({
  route: d,
  universite: u,
  verrouille,
  onChange,
}: {
  route: RouteDraft;
  universite: University;
  /** Des passagers sont inscrits : les deux bouts ne changent plus. */
  verrouille: boolean;
  onChange: (o: Partial<RouteDraft>) => void;
}) {
  const aller = d.direction === "to_campus";
  const lieu = aller ? "Lieu de montée" : "Lieu de descente";
  const modifier = (i: number, o: Partial<StopDraft>) =>
    onChange({ stops: d.stops.map((s, j) => (j === i ? { ...s, ...o } : s)) });
  const deplacer = (i: number, vers: number) => {
    const suite = [...d.stops];
    suite.splice(vers, 0, ...suite.splice(i, 1));
    onChange({ stops: suite });
  };

  const universite = <Input value={u.city} readOnly className="bg-sky-50 text-muted-foreground" />;
  const bout = (
    <Input
      value={d.end.name}
      maxLength={70}
      placeholder="Exemple : Dakar"
      disabled={verrouille}
      onChange={(e) => onChange({ end: { ...d.end, name: e.target.value } })}
    />
  );

  const carteBout = (
    <Arret
      titre={d.end.name.trim() || (aller ? "Lieu de départ" : "Lieu d'arrivée")}
      role={aller ? "Départ" : "Arrivée"}
      nom={aller ? "départ" : "arrivée"}
      lieu={lieu}
      stop={d.end}
      onChange={(o) => onChange({ end: { ...d.end, ...o } })}
    />
  );
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Lieu de départ">{aller ? bout : universite}</Field>
        <Field label="Lieu d'arrivée">{aller ? universite : bout}</Field>
      </div>

      <div>
        <h3 className="font-bold">Arrêts et prix</h3>
        <p className="text-[15px] leading-snug text-muted-foreground">
          {aller
            ? `Pour chaque lieu : le prix jusqu'à ${u.city}, et où les étudiants montent.`
            : `Pour chaque lieu : le prix depuis ${u.city}, et où les étudiants descendent.`}
        </p>
      </div>
      <ol className="space-y-3">
        {aller ? (
          carteBout
        ) : (
          <Carte titre={u.city} role="Départ">
            <Points
              lieu="Lieu de montée"
              nom="départ"
              points={d.campus}
              onChange={(campus) => onChange({ campus })}
            />
          </Carte>
        )}
        {d.stops.map((s, i) => (
          <Arret
            key={s.key}
            nom={`arrêt ${i + 1}`}
            lieu={lieu}
            stop={s}
            onChange={(o) => modifier(i, o)}
            titre={
              <Input
                aria-label={`Arrêt ${i + 1}`}
                placeholder="Ville ou lieu de l'arrêt"
                value={s.name}
                maxLength={70}
                onChange={(e) => modifier(i, { name: e.target.value })}
              />
            }
            actions={
              <>
                <button
                  type="button"
                  aria-label={`Monter l'arrêt ${i + 1}`}
                  disabled={i === 0}
                  onClick={() => deplacer(i, i - 1)}
                  className={icone}
                >
                  <ArrowUp aria-hidden />
                </button>
                <button
                  type="button"
                  aria-label={`Descendre l'arrêt ${i + 1}`}
                  disabled={i === d.stops.length - 1}
                  onClick={() => deplacer(i, i + 1)}
                  className={icone}
                >
                  <ArrowDown aria-hidden />
                </button>
                <button
                  type="button"
                  aria-label={`Supprimer l'arrêt ${i + 1}`}
                  onClick={() => onChange({ stops: d.stops.filter((_, j) => j !== i) })}
                  className={cn(icone, "text-destructive")}
                >
                  <Trash2 aria-hidden />
                </button>
              </>
            }
          />
        ))}
        <li>
          <Button
            variant="outline"
            block
            className="border-dashed"
            onClick={() => onChange({ stops: [...d.stops, newStop()] })}
          >
            <Plus aria-hidden /> Ajouter un arrêt
          </Button>
        </li>
        {aller ? <Carte titre={u.city} role="Arrivée" /> : carteBout}
      </ol>
    </div>
  );
}

function Carte({
  titre,
  role,
  children,
}: {
  titre: ReactNode;
  /** « Départ » ou « Arrivée ». */
  role?: string;
  children?: ReactNode;
}) {
  return (
    <li className="space-y-3 rounded-xl bg-sky-50 p-3">
      <div className="flex items-center gap-2">
        <MapPin aria-hidden className="size-5 shrink-0 text-orange-700" />
        <div className="min-w-0 flex-1 font-bold wrap-anywhere">{titre}</div>
        {role && <span className="text-sm font-semibold text-muted-foreground">{role}</span>}
      </div>
      {children}
    </li>
  );
}

/** Un lieu du trajet : son prix, et où l'on y monte (ou descend). */
function Arret({
  titre,
  role,
  nom,
  lieu,
  stop,
  actions,
  onChange,
}: {
  titre: ReactNode;
  role?: string;
  /** Pour les lecteurs d'écran : « départ », « arrêt 2 ». */
  nom: string;
  lieu: string;
  stop: StopDraft;
  actions?: ReactNode;
  onChange: (o: Partial<StopDraft>) => void;
}) {
  return (
    <Carte titre={titre} role={role}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[15px] font-semibold">Prix</span>
        <FareInput
          label={`Prix, ${nom}`}
          value={stop.fare}
          onChange={(fare) => onChange({ fare })}
        />
        {actions && <span className="ml-auto flex">{actions}</span>}
      </div>
      <Points
        lieu={lieu}
        nom={nom}
        points={stop.points}
        prix={stop.fare}
        onChange={(points) => onChange({ points })}
      />
    </Carte>
  );
}

/** Lieux précis d'un arrêt. Laissés vides, l'arrêt porte son propre nom. */
function Points({
  lieu,
  nom,
  points,
  prix,
  onChange,
}: {
  lieu: string;
  nom: string;
  points: PointDraft[];
  /** Prix de l'arrêt. Absent : ces lieux n'ont pas de prix (rendez-vous à l'université). */
  prix?: string;
  onChange: (points: PointDraft[]) => void;
}) {
  const modifier = (key: string, o: Partial<PointDraft>) =>
    onChange(points.map((p) => (p.key === key ? { ...p, ...o } : p)));
  return (
    <div className="space-y-2">
      <p className="text-[15px] font-semibold">{lieu}</p>
      {points.map((p, i) => (
        <div key={p.key} className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
          <Input
            aria-label={`${lieu} ${i + 1}, ${nom}`}
            placeholder="Exemple : Gare routière"
            value={p.name}
            maxLength={80}
            onChange={(e) => modifier(p.key, { name: e.target.value })}
            className={cn("w-0 min-w-0 flex-1", prix !== undefined && "max-sm:basis-full")}
          />
          {/* Un prix par lieu ne sert que s'il y en a plusieurs. */}
          {prix !== undefined && (points.length > 1 || p.fare) && (
            <FareInput
              label={`Prix du lieu ${i + 1}, ${nom}`}
              value={p.fare}
              placeholder={prix}
              onChange={(fare) => modifier(p.key, { fare })}
            />
          )}
          {points.length > 1 && (
            <button
              type="button"
              aria-label={`Supprimer le lieu ${i + 1}, ${nom}`}
              onClick={() => onChange(points.filter((x) => x.key !== p.key))}
              className={cn(icone, "-mx-1 text-destructive max-sm:ml-auto")}
            >
              <Trash2 aria-hidden />
            </button>
          )}
        </div>
      ))}
      {prix !== undefined && points.length > 1 && (
        <p className="text-sm text-muted-foreground">
          Un lieu sans prix prend celui de l&apos;arrêt.
        </p>
      )}
      <Button variant="ghost" size="sm" onClick={() => onChange([...points, newPoint()])}>
        <Plus aria-hidden /> Ajouter un {lieu.toLowerCase()}
      </Button>
    </div>
  );
}

function FareInput({
  label,
  value,
  placeholder = "0",
  onChange,
}: {
  label: string;
  value: string;
  placeholder?: string;
  onChange: (fare: string) => void;
}) {
  return (
    <span className="relative w-28 shrink-0">
      <Input
        aria-label={label}
        inputMode="numeric"
        value={value}
        placeholder={placeholder || "0"}
        maxLength={6}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))}
        className="pr-7 text-right font-bold tabular-nums placeholder:font-normal"
      />
      <span aria-hidden className="absolute top-1/2 right-3 -translate-y-1/2 text-sm">
        F
      </span>
    </span>
  );
}
