/**
 * Trajet d'une caravane, dans l'ordre du voyage : lieu de départ, arrêts, lieu
 * d'arrivée. L'un des deux bouts est toujours l'université ; l'organisateur écrit
 * l'autre, et pour chaque lieu son prix et ses points de montée (ou de descente).
 */
import type { PublicBoardingPoint, PublicStop } from "./public-types";
import type { Direction } from "./types";

export interface PointDraft {
  /** Repère dans la page. */
  key: string;
  name: string;
  /** Vide : le prix de l'arrêt. */
  fare: string;
  /** Nom à l'ouverture : si seul le nom change, les billets déjà émis suivent. */
  was?: string;
}

export interface StopDraft {
  key: string;
  name: string;
  fare: string;
  points: PointDraft[];
  was?: string;
}

export interface RouteDraft {
  universityId: string;
  direction: Direction;
  /** Le bout qui n'est pas l'université : départ à l'aller, arrivée au retour. */
  end: StopDraft;
  /** Entre les deux bouts, dans l'ordre du voyage. */
  stops: StopDraft[];
  /** Au retour : où l'on monte à l'université. */
  campus: PointDraft[];
}

let compteur = 0;
/** Repère unique, pour que React suive chaque ligne quand on les déplace. */
export const newKey = () => `n${++compteur}`;
export const newPoint = (name = ""): PointDraft => ({ key: newKey(), name, fare: "" });
/** Un lieu vide est déjà affiché : on voit tout de suite où écrire. */
export const newStop = (): StopDraft => ({
  key: newKey(),
  name: "",
  fare: "",
  points: [newPoint()],
});

const texte = (fare: number | null) => (fare ? String(fare) : "");

/** Le trajet enregistré d'un voyage. Les arrêts fermés (0 F) ne sont plus proposés. */
export function routeOf(
  stops: Pick<PublicStop, "id" | "position" | "name" | "fare">[],
  points: (PublicBoardingPoint & { is_active: boolean })[],
  direction: Direction,
): Pick<RouteDraft, "end" | "stops" | "campus"> {
  const lieux = (stop: string | null) =>
    points
      .filter((p) => p.stop_id === stop && p.is_active)
      .sort((a, b) => a.position - b.position)
      .map((p) => ({ key: newKey(), name: p.name, fare: texte(p.fare), was: p.name }));
  const tous: StopDraft[] = stops
    .filter((s) => s.fare > 0)
    .sort((a, b) => a.position - b.position)
    .map((s) => {
      const l = lieux(s.id);
      // Un point unique au nom de l'arrêt : la base l'a ajouté, personne ne l'a écrit.
      const aucun = l.length === 0 || (l.length === 1 && l[0]!.name === s.name && !l[0]!.fare);
      return {
        key: newKey(),
        name: s.name,
        fare: texte(s.fare),
        was: s.name,
        points: aucun ? [newPoint()] : l,
      };
    });
  const end = (direction === "to_campus" ? tous.shift() : tous.pop()) ?? newStop();
  return { end, stops: tous, campus: lieux(null) };
}

/** Tous les lieux sauf l'université, dans l'ordre du voyage. */
export const allStops = (d: Pick<RouteDraft, "direction" | "end" | "stops">): StopDraft[] =>
  d.direction === "to_campus" ? [d.end, ...d.stops] : [...d.stops, d.end];

/** Ce qui manque à un arrêt, signalé sur sa ligne quand il est refermé ; ou null. */
export function missing(s: StopDraft): string | null {
  if (!s.name.trim()) return "Nom manquant";
  if (!Number(s.fare)) return "Prix manquant";
  if (s.points.some((p) => !p.name.trim() && Number(p.fare))) return "Lieu sans nom";
  return null;
}

/** Changer de sens : le même trajet, à l'envers. */
export const reversed = <T extends RouteDraft>(d: T, direction: Direction): T =>
  d.direction === direction ? d : { ...d, direction, stops: [...d.stops].reverse() };

/** Premier problème trouvé, ou null. Le nom du lieu aide à le retrouver. */
export function routeError(d: RouteDraft, campus: string): string | null {
  const aller = d.direction === "to_campus";
  if (!d.end.name.trim()) return `Indiquez le lieu ${aller ? "de départ" : "d'arrivée"}.`;
  if (d.stops.some((s) => !s.name.trim())) return "Un arrêt n'a pas de nom.";
  const doublon = (noms: string[]) =>
    noms.find((n, i) => noms.findIndex((x) => x.toLowerCase() === n.toLowerCase()) < i);

  const lieux = allStops(d);
  const deux = doublon([campus, ...lieux.map((s) => s.name.trim())]);
  if (deux) return `« ${deux} » est écrit deux fois dans le trajet.`;
  for (const s of lieux) {
    const nom = s.name.trim();
    if (!Number(s.fare)) return `${nom} : indiquez le prix.`;
    if (s.points.some((p) => !p.name.trim() && Number(p.fare))) {
      return `${nom} : un lieu a un prix, mais pas de nom.`;
    }
  }
  for (const [nom, points] of [
    ...lieux.map((s) => [s.name.trim(), s.points] as const),
    [campus, aller ? [] : d.campus] as const,
  ]) {
    const memes = doublon(points.map((p) => p.name.trim()).filter(Boolean));
    if (memes) return `${nom} : « ${memes} » est écrit deux fois.`;
  }
  return null;
}

/** Ce que lit private.apply_trip_route() dans la base. Les lieux laissés vides sont ignorés. */
export function routePayload(d: RouteDraft) {
  const remplis = (points: PointDraft[]) => points.filter((p) => p.name.trim());
  return {
    university_id: d.universityId,
    direction: d.direction,
    stops: allStops(d).map((s) => ({
      name: s.name.trim(),
      fare: Number(s.fare),
      was: s.was,
      points: remplis(s.points).map((p) => ({
        name: p.name.trim(),
        fare: Number(p.fare) || null,
        was: p.was,
      })),
    })),
    ...(d.direction === "from_campus" && {
      campus_points: remplis(d.campus).map((p) => ({ name: p.name.trim(), was: p.was })),
    }),
  };
}
