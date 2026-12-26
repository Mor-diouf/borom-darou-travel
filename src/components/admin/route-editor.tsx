import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  MapPin,
  Plus,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import { useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import type { University } from "@/lib/domain/admin-types";
import { formatMoneyShort } from "@/lib/domain/money";
import {
  allStops,
  missing,
  newPoint,
  newStop,
  type PointDraft,
  type RouteDraft,
  type StopDraft,
} from "@/lib/domain/route-draft";
import { cn } from "@/lib/utils";

const icone =
  "flex size-11 shrink-0 items-center justify-center rounded-lg text-navy-900 hover:bg-sky-100 disabled:opacity-30 [&_svg]:size-5";

/** Repère de la carte « université » au retour, qui n'est pas un arrêt. */
const CAMPUS = "campus";

/** Amène une carte sous les yeux : une autre vient peut-être de se refermer au-dessus. */
const montrer = (cle: string) =>
  requestAnimationFrame(() =>
    document.getElementById(`arret-${cle}`)?.scrollIntoView({ block: "nearest" }),
  );

/**
 * Le trajet d'une caravane : lieu de départ et lieu d'arrivée, puis les arrêts entre
 * les deux. L'université occupe un bout, l'organisateur écrit le reste.
 * Un seul lieu est ouvert à la fois ; les autres tiennent sur une ligne.
 */
export function RouteEditor({
  route: d,
  universite: u,
  verrouille,
  erreur,
  onChange,
}: {
  route: RouteDraft;
  universite: University;
  /** Des passagers sont inscrits : les deux bouts ne changent plus. */
  verrouille: boolean;
  /** Problème trouvé en enregistrant : le lieu à compléter se rouvre. */
  erreur?: string;
  onChange: (o: Partial<RouteDraft>) => void;
}) {
  const aller = d.direction === "to_campus";
  const lieu = aller ? "Lieu de montée" : "Lieu de descente";
  // Nouvelle caravane : le premier lieu à remplir est ouvert. Sinon, tout est refermé.
  const [ouvert, setOuvert] = useState(d.end.name ? null : d.end.key);
  const [erreurVue, setErreurVue] = useState(erreur);
  if (erreur !== erreurVue) {
    setErreurVue(erreur);
    // Même ordre que routeError() : d'abord les noms, puis les prix.
    const aCompleter = d.stops.find((s) => !s.name.trim()) ?? allStops(d).find(missing);
    if (erreur && aCompleter) setOuvert(aCompleter.key);
  }
  const ouvrir = (cle: string) => {
    setOuvert(cle);
    montrer(cle);
  };
  const refermer = (cle: string) => {
    setOuvert(null);
    montrer(cle);
  };
  const pliage = (cle: string) => ({
    id: `arret-${cle}`,
    ouvert: ouvert === cle,
    onOuvrir: () => ouvrir(cle),
    onRefermer: () => refermer(cle),
  });
  const ajouter = () => {
    const s = newStop();
    onChange({ stops: [...d.stops, s] });
    ouvrir(s.key);
  };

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
      {...pliage(d.end.key)}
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
      <ol className="space-y-2">
        {aller ? (
          carteBout
        ) : (
          <Carte
            {...pliage(CAMPUS)}
            titre={u.city}
            role="Départ"
            resume={compter(d.campus, "Lieu de montée")}
          >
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
            {...pliage(s.key)}
            nom={`arrêt ${i + 1}`}
            lieu={lieu}
            stop={s}
            onChange={(o) => modifier(i, o)}
            titre={s.name.trim() || `Arrêt ${i + 1}`}
            champNom={
              <Input
                aria-label={`Arrêt ${i + 1}`}
                autoFocus={!s.name}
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
          <Button variant="outline" block className="border-dashed" onClick={ajouter}>
            <Plus aria-hidden /> Ajouter un arrêt
          </Button>
        </li>
        {aller ? <Carte titre={u.city} role="Arrivée" /> : carteBout}
      </ol>
    </div>
  );
}

/** « 2 lieux de montée », ou rien si aucun n'est écrit. */
function compter(points: PointDraft[], lieu: string): string {
  const n = points.filter((p) => p.name.trim()).length;
  const [mot, ...suite] = lieu.toLowerCase().split(" ");
  return n ? `${n} ${mot}${n > 1 ? "x" : ""} ${suite.join(" ")}` : "";
}

/** Prix affiché sur la ligne : « 8 500 F », ou « dès 8 000 F » s'il change selon le lieu. */
function prixDe(s: StopDraft): string {
  const lieux = s.points.filter((p) => p.name.trim());
  const prix = lieux.length ? lieux.map((p) => Number(p.fare || s.fare)) : [Number(s.fare)];
  const min = Math.min(...prix);
  return `${prix.some((p) => p !== min) ? "dès " : ""}${formatMoneyShort(min)}`;
}

interface Pliage {
  id: string;
  ouvert: boolean;
  onOuvrir: () => void;
  onRefermer: () => void;
}

/** Un lieu du trajet : une ligne quand il est refermé, ses champs quand il est ouvert. */
function Carte({
  id,
  ouvert = false,
  onOuvrir,
  onRefermer,
  titre,
  champNom,
  role,
  resume,
  prix,
  manque,
  children,
}: Partial<Pliage> & {
  titre: string;
  /** Champ du nom, à la place du titre quand la carte est ouverte. */
  champNom?: ReactNode;
  /** « Départ » ou « Arrivée ». */
  role?: string;
  resume?: string;
  prix?: string;
  manque?: string | null;
  children?: ReactNode;
}) {
  const repere = <MapPin aria-hidden className="size-5 shrink-0 text-orange-700" />;
  const details = [role, resume].filter(Boolean).join(" · ");
  const ligne = (
    <>
      {repere}
      <span className="min-w-0 flex-1 leading-tight">
        <span className="block font-bold wrap-anywhere">{titre}</span>
        {details && <span className="text-sm text-muted-foreground">{details}</span>}
      </span>
      {manque ? (
        <span className="flex shrink-0 items-center gap-1 text-sm font-semibold text-destructive">
          <TriangleAlert aria-hidden className="size-4" /> {manque}
        </span>
      ) : (
        prix && <span className="shrink-0 font-bold whitespace-nowrap">{prix}</span>
      )}
    </>
  );
  const cadre = "scroll-my-24 rounded-xl bg-sky-50";
  // L'université à l'arrivée : rien à y écrire.
  if (!onOuvrir) {
    return <li className={cn(cadre, "flex min-h-14 items-center gap-2 px-3 py-2")}>{ligne}</li>;
  }
  if (!ouvert) {
    return (
      <li id={id} className={cadre}>
        <button
          type="button"
          aria-expanded={false}
          onClick={onOuvrir}
          className="flex min-h-14 w-full items-center gap-2 rounded-xl px-3 py-2 text-left transition-colors hover:bg-sky-100"
        >
          {ligne}
          <ChevronDown aria-hidden className="size-5 shrink-0 text-muted-foreground" />
        </button>
      </li>
    );
  }
  return (
    <li id={id} className={cn(cadre, "space-y-3 p-3 ring-2 ring-navy-900/20")}>
      <div className="flex items-center gap-2">
        {repere}
        <div className="min-w-0 flex-1 font-bold wrap-anywhere">{champNom ?? titre}</div>
        {role && <span className="text-sm font-semibold text-muted-foreground">{role}</span>}
        <button
          type="button"
          aria-expanded
          aria-label="Refermer"
          onClick={onRefermer}
          className={cn(icone, "-mr-1.5")}
        >
          <ChevronUp aria-hidden />
        </button>
      </div>
      {children}
      <Button variant="navy" size="sm" block onClick={onRefermer}>
        Terminé
      </Button>
    </li>
  );
}

/** Un lieu du trajet : son prix, et où l'on y monte (ou descend). */
function Arret({
  nom,
  lieu,
  stop,
  actions,
  onChange,
  ...carte
}: Pliage & {
  titre: string;
  champNom?: ReactNode;
  role?: string;
  /** Pour les lecteurs d'écran : « départ », « arrêt 2 ». */
  nom: string;
  lieu: string;
  stop: StopDraft;
  actions?: ReactNode;
  onChange: (o: Partial<StopDraft>) => void;
}) {
  return (
    <Carte
      {...carte}
      resume={compter(stop.points, lieu)}
      prix={prixDe(stop)}
      manque={missing(stop)}
    >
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
