import { ArrowDown, ArrowUp, ChevronDown, MapPin, Minus, Plus, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { newKey, type PointDraft, type StopDraft } from "@/lib/domain/route-draft";
import { cn } from "@/lib/utils";

const icone =
  "flex size-11 shrink-0 items-center justify-center rounded-lg text-navy-900 hover:bg-sky-100 disabled:opacity-30 [&_svg]:size-5";

/** Arrêts d'une ligne dans l'ordre de l'aller, avec leur tarif et leurs points. */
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
  const plus = (tarif: string, n: number) =>
    Number(tarif) > 0 ? String(Math.max(0, Number(tarif) + n)) : tarif;
  const ajuster = (n: number) =>
    onChange(
      stops.map((s) => ({
        ...s,
        fare: plus(s.fare, n),
        points: s.points.map((p) => ({ ...p, fare: plus(p.fare, n) })),
      })),
    );
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-auto text-sm font-semibold max-sm:w-full">Changer tous les tarifs</span>
        <Button variant="outline" size="sm" onClick={() => ajuster(-500)}>
          <Minus aria-hidden /> 500 F
        </Button>
        <Button variant="outline" size="sm" onClick={() => ajuster(500)}>
          <Plus aria-hidden /> 500 F
        </Button>
      </div>
      <ol className="space-y-3">
        {stops.map((s, i) => (
          <li key={s.key} className="space-y-2 rounded-xl bg-sky-50 p-3">
            <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
              <span className="w-6 text-center text-sm font-bold text-sky-700">{i + 1}</span>
              {/* Téléphone : le nom sur toute la largeur, le reste en dessous. */}
              <Input
                aria-label={`Arrêt ${i + 1}`}
                placeholder="Nom de l'arrêt"
                value={s.name}
                maxLength={70}
                onChange={(e) => modifier(i, { name: e.target.value })}
                className="w-0 min-w-0 flex-1 max-sm:basis-[calc(100%-2.5rem)]"
              />
              <FareInput
                label={`Tarif de l'arrêt ${i + 1}`}
                value={s.fare}
                onChange={(fare) => modifier(i, { fare })}
              />
              <span className="ml-auto flex">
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
            </div>
            <Points stop={s} onChange={(points) => modifier(i, { points })} />
          </li>
        ))}
      </ol>
      <Button
        variant="outline"
        block
        className="border-dashed"
        onClick={() => onChange([...stops, { key: newKey(), name: "", fare: "", points: [] }])}
      >
        <Plus aria-hidden /> Ajouter un arrêt
      </Button>
    </div>
  );
}

/** Points d'embarquement d'un arrêt, repliés. Sans point, l'arrêt porte son propre nom. */
function Points({ stop, onChange }: { stop: StopDraft; onChange: (points: PointDraft[]) => void }) {
  const { points } = stop;
  const modifier = (key: string, o: Partial<PointDraft>) =>
    onChange(points.map((p) => (p.key === key ? { ...p, ...o } : p)));
  return (
    <details className="group rounded-lg bg-white">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 text-[15px] font-semibold [&::-webkit-details-marker]:hidden">
        <MapPin aria-hidden className="size-5 shrink-0 text-orange-700" />
        <span className="flex-1">Points d&apos;embarquement et tarifs ({points.length})</span>
        <ChevronDown
          aria-hidden
          className="size-5 shrink-0 text-orange-700 transition-transform group-open:rotate-180"
        />
      </summary>
      <div className="space-y-2 px-3 pb-3">
        {points.map((p, i) => (
          <div key={p.key} className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
            <Input
              aria-label={`Point ${i + 1} de ${stop.name}`}
              placeholder="Lieu précis"
              value={p.name}
              maxLength={80}
              onChange={(e) => modifier(p.key, { name: e.target.value })}
              className="w-0 min-w-0 flex-1 max-sm:basis-full"
            />
            <FareInput
              label={`Tarif du point ${i + 1} de ${stop.name}`}
              value={p.fare}
              placeholder={stop.fare}
              onChange={(fare) => modifier(p.key, { fare })}
            />
            <button
              type="button"
              aria-label={`Supprimer le point ${p.name}`}
              onClick={() => onChange(points.filter((x) => x.key !== p.key))}
              className={cn(icone, "-mx-1 text-destructive max-sm:ml-auto")}
            >
              <Trash2 aria-hidden />
            </button>
          </div>
        ))}
        {points.length > 0 && (
          <p className="text-sm text-muted-foreground">
            Un point sans tarif prend celui de l&apos;arrêt.
          </p>
        )}
        <Button
          variant="outline"
          size="sm"
          block
          onClick={() => onChange([...points, { key: newKey(), name: "", fare: "" }])}
        >
          <Plus aria-hidden /> Ajouter un point d&apos;embarquement
        </Button>
      </div>
    </details>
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
    <span className="relative w-26 shrink-0 max-[359px]:w-20">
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
