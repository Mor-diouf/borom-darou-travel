/**
 * Formulaire « Arrêts et tarifs » d'une ligne : valeurs saisies, contrôle, et ce
 * qui part vers admin_save_route. Les arrêts sont dans l'ordre de l'aller.
 */
import type { Route } from "./admin-types";

export interface PointDraft {
  /** Repère dans la page. */
  key: string;
  name: string;
  /** Vide : le tarif de l'arrêt. */
  fare: string;
  /** Nom à l'ouverture : si seul le nom change, les billets déjà émis suivent. */
  was?: string;
}

export interface StopDraft {
  key: string;
  name: string;
  /** Vide ou 0 : à renseigner, l'arrêt n'est pas encore réservable. */
  fare: string;
  points: PointDraft[];
}

export interface RouteDraft {
  /** « Dakar, Mbour » : les villes du nom de la ligne. */
  cities: string;
  stops: StopDraft[];
}

let compteur = 0;
/** Repère unique, pour que React suive chaque ligne quand on les déplace. */
export const newKey = () => `n${++compteur}`;

export function routeDraft(r: Pick<Route, "cities" | "stops">): RouteDraft {
  return {
    cities: r.cities.join(", "),
    stops: r.stops.map((s) => ({
      key: newKey(),
      name: s.name,
      fare: s.fare > 0 ? String(s.fare) : "",
      points: s.points.map((p) => ({
        key: newKey(),
        name: p.name,
        fare: p.fare === null ? "" : String(p.fare),
        was: p.name,
      })),
    })),
  };
}

const TARIF = /^\d{0,6}$/;

export const citiesOf = (d: Pick<RouteDraft, "cities">): string[] =>
  d.cities
    .split(",")
    .map((c) => c.trim())
    .filter(Boolean);

/** Premier problème trouvé, ou null. Le nom de l'arrêt aide à le retrouver. */
export function routeError(d: RouteDraft): string | null {
  if (citiesOf(d).length === 0) return "Indiquez les villes de la ligne.";
  if (d.stops.length === 0) return "Ajoutez au moins un arrêt.";
  const doublon = (noms: string[]) =>
    noms.find((n, i) => noms.findIndex((x) => x.toLowerCase() === n.toLowerCase()) < i);

  const noms = d.stops.map((s) => s.name.trim());
  if (noms.includes("")) return "Un arrêt n'a pas de nom.";
  const deux = doublon(noms);
  if (deux) return `Deux arrêts s'appellent « ${deux} ».`;

  for (const s of d.stops) {
    const nom = s.name.trim();
    if (!TARIF.test(s.fare)) return `${nom} : le tarif n'est pas valable.`;
    const points = s.points.map((p) => p.name.trim());
    if (points.includes("")) return `${nom} : un point d'embarquement n'a pas de nom.`;
    const memes = doublon(points);
    if (memes) return `${nom} : deux points s'appellent « ${memes} ».`;
    if (s.points.some((p) => !TARIF.test(p.fare))) {
      return `${nom} : le tarif d'un point n'est pas valable.`;
    }
    // L'arrêt est fermé tant que son propre tarif manque, quel que soit celui des points.
    if (!Number(s.fare) && s.points.some((p) => Number(p.fare))) {
      return `${nom} : indiquez aussi le tarif de l'arrêt.`;
    }
  }
  return null;
}

export function routePayload(d: RouteDraft) {
  return {
    cities: citiesOf(d),
    stops: d.stops.map((s) => ({
      name: s.name.trim(),
      fare: Number(s.fare),
      points: s.points.map((p) => ({
        name: p.name.trim(),
        fare: Number(p.fare) || null,
        was: p.was,
      })),
    })),
  };
}
