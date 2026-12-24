import { ArrowDown, ArrowUp, MapPin, Minus, Plus, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox, Input, Select } from "@/components/ui/field";
import type { PointDraft, StopDraft, TripDraft } from "@/lib/domain/trip-draft";
import { uuid } from "@/lib/browser";
import { cn } from "@/lib/utils";

const icone =
  "flex size-11 shrink-0 items-center justify-center rounded-lg text-navy-900 hover:bg-sky-50 disabled:opacity-30 [&_svg]:size-5";

/** Arrêts dans l'ordre de la route, avec leur tarif. 0 F = non desservi. */
export function StopsEditor({
  stops,
  onChange,
}: {
  stops: StopDraft[];
  onChange: (stops: StopDraft[]) => void;
}) {
  const modifier = (i: number, o: Partial<StopDraft>) =>
    onChange(stops.map((s, j) => (j === i ? { ...s, ...o } : s)));
  const deplacer = (i: number, vers: number) => {
    const suite = [...stops];
    suite.splice(vers, 0, ...suite.splice(i, 1));
    onChange(suite);
  };
  const ajuster = (n: number) =>
    onChange(
      stops.map((s) => ({
        ...s,
        fare: Number(s.fare) > 0 ? String(Math.max(0, Number(s.fare) + n)) : s.fare,
      })),
    );
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-auto text-sm font-semibold">Changer tous les tarifs</span>
        <Button variant="outline" size="sm" onClick={() => ajuster(-500)}>
          <Minus aria-hidden /> 500 F
        </Button>
        <Button variant="outline" size="sm" onClick={() => ajuster(500)}>
          <Plus aria-hidden /> 500 F
        </Button>
      </div>
      <ol className="divide-y divide-[#e6eef6] border-y border-[#e6eef6]">
        {stops.map((s, i) => (
          <li key={s.key} className="flex flex-wrap items-center gap-2 py-2.5 sm:flex-nowrap">
            <span className="w-6 text-center text-sm font-bold text-sky-700">{i + 1}</span>
            <Input
              aria-label={`Arrêt ${i + 1}`}
              value={s.name}
              maxLength={70}
              onChange={(e) => modifier(i, { name: e.target.value })}
              className="w-0 min-w-0 flex-1"
            />
            <span className="relative w-26">
              <Input
                aria-label={`Tarif de l'arrêt ${i + 1}`}
                inputMode="numeric"
                value={s.fare}
                maxLength={6}
                onChange={(e) => modifier(i, { fare: e.target.value.replace(/\D/g, "") })}
                className="pr-7 text-right font-bold tabular-nums"
              />
              <span aria-hidden className="absolute top-1/2 right-3 -translate-y-1/2 text-sm">
                F
              </span>
            </span>
            <span className="flex max-sm:w-full max-sm:justify-end">
              <button
                type="button"
                aria-label={`Monter ${s.name}`}
                disabled={i === 0}
                onClick={() => deplacer(i, i - 1)}
                className={icone}
              >
                <ArrowUp aria-hidden />
              </button>
              <button
                type="button"
                aria-label={`Descendre ${s.name}`}
                disabled={i === stops.length - 1}
                onClick={() => deplacer(i, i + 1)}
                className={icone}
              >
                <ArrowDown aria-hidden />
              </button>
              <button
                type="button"
                aria-label={`Supprimer ${s.name}`}
                onClick={() => onChange(stops.filter((_, j) => j !== i))}
                className={cn(icone, "text-destructive")}
              >
                <Trash2 aria-hidden />
              </button>
            </span>
          </li>
        ))}
      </ol>
      <Button
        variant="outline"
        block
        onClick={() =>
          onChange([...stops, { key: uuid(), name: "", fare: stops.at(-1)?.fare ?? "8000" }])
        }
      >
        <Plus aria-hidden /> Ajouter un arrêt
      </Button>
    </div>
  );
}

/** Lieux d'embarquement : communs depuis Ziguinchor, propres à chaque arrêt depuis Dakar. */
export function PointsEditor({
  draft,
  onChange,
}: {
  draft: Pick<TripDraft, "origin" | "stops" | "points">;
  onChange: (points: PointDraft[]) => void;
}) {
  const { origin, stops, points } = draft;
  const modifier = (key: string, o: Partial<PointDraft>) =>
    onChange(points.map((p) => (p.key === key ? { ...p, ...o } : p)));
  return (
    <div className="space-y-3">
      {origin === "Dakar" && (
        <p className="text-sm text-muted-foreground">
          Un arrêt sans point précis garde un point à son propre nom.
        </p>
      )}
      <ul className="space-y-3">
        {points.map((p, i) => (
          <li key={p.key} className="space-y-2 rounded-xl bg-sky-50 p-3">
            <div className="flex items-center gap-2">
              <MapPin aria-hidden className="size-5 shrink-0 text-orange-700" />
              <Input
                aria-label={`Point d'embarquement ${i + 1}`}
                value={p.name}
                maxLength={80}
                onChange={(e) => modifier(p.key, { name: e.target.value })}
                className="w-0 min-w-0 flex-1"
              />
              <button
                type="button"
                aria-label={`Supprimer le point ${p.name}`}
                onClick={() => onChange(points.filter((x) => x.key !== p.key))}
                className={cn(icone, "text-destructive")}
              >
                <Trash2 aria-hidden />
              </button>
            </div>
            {origin === "Dakar" && (
              <Select
                aria-label={`Arrêt du point ${i + 1}`}
                value={p.stopKey ?? ""}
                onChange={(e) => modifier(p.key, { stopKey: e.target.value })}
              >
                {stops.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.name}
                  </option>
                ))}
              </Select>
            )}
            {p.id && (
              <Checkbox
                checked={p.is_active}
                onChange={(e) => modifier(p.key, { is_active: e.target.checked })}
              >
                Proposé aux étudiants
              </Checkbox>
            )}
          </li>
        ))}
      </ul>
      <Button
        variant="outline"
        block
        onClick={() =>
          onChange([
            ...points,
            {
              key: uuid(),
              stopKey: origin === "Dakar" ? (stops[0]?.key ?? null) : null,
              name: "",
              is_active: true,
            },
          ])
        }
      >
        <Plus aria-hidden /> Ajouter un point
      </Button>
    </div>
  );
}
