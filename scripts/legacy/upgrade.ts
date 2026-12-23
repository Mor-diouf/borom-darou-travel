/**
 * Copie TypeScript, fidèle, de upgrade() de l'ancien site (legacy/app/model.js).
 * Sert à scripts/import-legacy.ts : on lit les anciens voyages EXACTEMENT comme
 * l'ancien site les lisait (format 1 → 2, tarifs 8585 → 8500 et 8080 → 8000).
 * Ne pas « améliorer » ce fichier : sa fidélité est vérifiée par des tests.
 */

export type LegacyOrigin = "Ziguinchor" | "Dakar";

export interface LegacyStop {
  id?: string;
  name?: string;
  fare: number;
}

export interface LegacyHistory {
  amount: number;
  method?: string;
  ref?: string;
  date?: string;
  hour?: string;
  verified?: boolean;
  legacy?: boolean;
  batch?: string;
  deposit?: boolean;
}

export interface LegacyPerson {
  id?: string;
  name?: string;
  phone?: string;
  stop?: string;
  point?: string;
  price?: number;
  paid: number;
  ref?: string;
  history?: LegacyHistory[];
  minimum?: number;
  accepted?: string;
  wait?: boolean;
  timerV2?: boolean;
  until?: number;
  seat?: number | null;
  legacyRoute?: boolean;
  [k: string]: unknown;
}

export interface LegacyTrip {
  id?: string;
  origin: LegacyOrigin;
  format?: number;
  routeV2?: boolean;
  stops: LegacyStop[];
  grids?: Partial<Record<LegacyOrigin, LegacyStop[]>>;
  people: LegacyPerson[];
  deposit?: number;
  board?: string;
  place?: string;
  priorRoute?: unknown;
  [k: string]: unknown;
}

export const LEGACY_CITIES = [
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
];

export const legacyKey = (n: string | undefined): string | undefined =>
  n === "Mbour (Pamécas)" || n === "Mbour (Pamecas)" ? "Mbour" : n;

export function legacyFares(origin: LegacyOrigin): LegacyStop[] {
  const rows = LEGACY_CITIES.slice(1).map((name, i) => ({ name, id: name, fare: i < 7 ? 8000 : 8500 }));
  return origin === "Dakar" ? rows.reverse() : rows;
}

export const legacyDefaults = (o: LegacyOrigin) =>
  o === "Dakar"
    ? { board: "15:30", place: "Bountou Pikine / Station Total" }
    : { board: "17:30", place: "ENTRE-PAVILLON ABC" };

export function legacyRoute(t: LegacyTrip, origin: LegacyOrigin): LegacyTrip {
  const grids: Partial<Record<LegacyOrigin, LegacyStop[]>> = { ...t.grids, [t.origin]: t.stops };
  const g = grids[origin];
  const stops = t.routeV2 && g?.length ? g.map((s) => ({ ...s })) : legacyFares(origin);
  return { ...t, grids: t.routeV2 ? grids : {}, routeV2: true, origin, stops, ...legacyDefaults(origin) };
}

function migrate(t: LegacyTrip): LegacyTrip {
  if (t.routeV2) {
    for (const p of t.people) {
      if (!p.price) p.price = t.stops.find((s) => s.id === legacyKey(p.stop))?.fare || 0;
    }
    for (const grid of [t.stops, ...Object.values(t.grids || {})]) {
      for (const s of grid || []) {
        if (Number(s.fare) === 8585) s.fare = 8500;
        if (Number(s.fare) === 8080) s.fare = 8000;
      }
    }
    return t;
  }
  for (const p of t.people) {
    p.legacyRoute = true;
    if (!p.price) p.price = t.stops.find((s) => s.id === p.stop)?.fare || 0;
  }
  return {
    ...t,
    priorRoute: { stops: t.stops, grids: t.grids },
    routeV2: true,
    grids: {},
    stops: legacyFares(t.origin),
  };
}

export function legacyUpgrade(t: LegacyTrip): LegacyTrip {
  if (t.format === 2) {
    for (const p of t.people) {
      if (!p.minimum) p.minimum = t.deposit || 1500;
      if (p.accepted && !p.wait && !p.timerV2 && !p.paid && p.until) p.until = Date.parse(p.accepted) + 300000;
      if (!p.paid) p.seat = null;
    }
    return migrate(t);
  }
  const data = legacyRoute(t, t.origin);
  const people = t.people.map((p) => {
    const old = t.stops.find((s) => s.id === legacyKey(p.stop));
    return {
      ...p,
      stop: legacyKey(old?.name || p.stop),
      price: old?.fare || 0,
      history: p.paid
        ? [{ amount: p.paid, method: "Wave", ref: p.ref, date: "", legacy: true } as LegacyHistory]
        : [],
    };
  });
  return { ...data, people, format: 2, priorRoute: { stops: t.stops, grids: t.grids } };
}
