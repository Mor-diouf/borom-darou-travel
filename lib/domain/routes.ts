/**
 * Itinéraires par défaut (ARCHITECTURE §4.5). Copie exacte des données de la
 * migration 0009 : ce module sert aux tests et aux valeurs proposées dans les
 * formulaires ; la base reste la référence (modèles modifiables par l'owner).
 */
import type { Origin } from "./types";

/** Villes de Ziguinchor à Dakar, dans l'ordre de la route (ancien model.cities). */
export const CITIES = [
  "Ziguinchor",
  "Poste Keur Ayib",
  "Nioro du Rip",
  "Ndoffane",
  "Kaolack",
  "Fatick",
  "Niongolor",
  "Diouroup",
  "Keur Martin",
  "Tattaguine",
  "Ndiosmone",
  "Thiadiaye",
  "Sandiara",
  "Louly",
  "Keur Balla",
  "Mbour",
  "Dakar",
] as const;

export interface TemplateStop {
  position: number;
  name: string;
  fare: number;
}

export interface TemplatePoint {
  /** null = point au départ de l'origine (voyages depuis Ziguinchor). */
  stopName: string | null;
  position: number;
  name: string;
}

export const ZIGUINCHOR_PLACE = "ENTRE-PAVILLON ABC";
export const DAKAR_POINTS = ["Bountou Pikine / Station Total", "Sédiment", "Diamniadio"] as const;
export const MBOUR_POINT = "Pamecas";

/** Arrêts par défaut : 8 000 F pour les 7 premiers après Ziguinchor, 8 500 F ensuite ; inversés depuis Dakar. */
export function templateStops(origin: Origin): TemplateStop[] {
  const rows = CITIES.slice(1).map((name, i) => ({ name, fare: i < 7 ? 8000 : 8500 }));
  const ordered = origin === "Dakar" ? [...rows].reverse() : rows;
  return ordered.map((r, i) => ({ position: i + 1, ...r }));
}

export function templatePoints(origin: Origin): TemplatePoint[] {
  if (origin === "Ziguinchor") return [{ stopName: null, position: 1, name: ZIGUINCHOR_PLACE }];
  return [
    ...DAKAR_POINTS.map((name, i) => ({ stopName: "Dakar", position: i + 1, name })),
    { stopName: "Mbour", position: 1, name: MBOUR_POINT },
  ];
}

export function routeDefaults(origin: Origin): { boardingTime: string; place: string } {
  return origin === "Dakar"
    ? { boardingTime: "15:30", place: DAKAR_POINTS[0] }
    : { boardingTime: "17:30", place: ZIGUINCHOR_PLACE };
}

/** Destination d'un passager : l'arrêt depuis Ziguinchor ; Ziguinchor au retour. */
export function destinationOf(origin: Origin, stopName: string): string {
  return origin === "Dakar" ? "Ziguinchor" : stopName;
}

/**
 * Points d'embarquement proposés pour un arrêt.
 * Depuis Ziguinchor : les points de départ (stopName null).
 * Depuis Dakar : les points déclarés pour cet arrêt, sinon le nom de l'arrêt.
 */
export function pointsForStop(origin: Origin, stopName: string, points: TemplatePoint[]): string[] {
  if (origin === "Ziguinchor") {
    return points.filter((p) => p.stopName === null).map((p) => p.name);
  }
  const own = points
    .filter((p) => p.stopName === stopName)
    .sort((a, b) => a.position - b.position)
    .map((p) => p.name);
  return own.length ? own : [stopName];
}

/** Ordre de passage dans les listes admin : position de l'arrêt × 100 + position du point. */
export function boardingOrder(stopPosition: number, pointPosition: number): number {
  return stopPosition * 100 + pointPosition;
}
