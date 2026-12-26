/** Trajets d'essai, dans l'ordre de l'aller. Communs aux tests SQL et en ligne. */
import type { Direction } from "@/lib/domain/types";

export interface Arret {
  name: string;
  fare: number;
  points?: { name: string; fare?: number; was?: string }[];
  was?: string;
}

const a = (name: string, fare: number, ...points: string[]): Arret => ({
  name,
  fare,
  points: points.map((p) => ({ name: p })),
});

/** Dakar et ses arrêts jusqu'à Ziguinchor. */
export const DAKAR: Arret[] = [
  a("Dakar", 8500, "Bountou Pikine / Station Total", "Poste Thiaroye", "Sédiment", "Diamniadio"),
  a("Mbour", 8500, "Pamecas"),
  a("Sandiara", 8500),
  a("Fatick", 8000),
  a("Kaolack", 8000),
  a("Poste Keur Ayib", 8000),
];

/** Le même trajet dans l'ordre du voyage, comme l'envoie le formulaire. */
export const trajet = (sens: Direction, arrets: Arret[] = DAKAR): Arret[] =>
  sens === "to_campus" ? arrets : [...arrets].reverse();
