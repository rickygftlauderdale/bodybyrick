import type { Nutrients } from "@/lib/food-diary";
import { diaryProgress } from "@/lib/diary-progress";

const format = (value: number) => new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }).format(value);
const macros = [
  { key: "carbs", label: "Carbs", color: "diary-progress-carbs" },
  { key: "fat", label: "Fat", color: "diary-progress-fat" },
  { key: "protein", label: "Protein", color: "diary-progress-protein" },
] as const;

function NutrientTotal({ label, consumed, target, unit, color, large = false }: {
  label: string; consumed: number | null; target: number | null; unit: string; color: string; large?: boolean;
}) {
  const result = diaryProgress(consumed, target);
  const available = result.state !== "unavailable" && consumed !== null;
  const status = result.state === "unavailable" ? "Incomplete total"
    : result.state === "unset" ? "Target unset"
    : `${format(result.difference ?? 0)} ${unit} ${result.state === "over" ? "over target" : "remaining"}`;
  return <div className="flex min-w-0 flex-col">
    <div className={large ? "grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3" : "flex flex-1 flex-col gap-2"}>
      <div className="min-w-0">
        <p className={large ? "font-display text-2xl font-semibold" : "font-semibold"}>{label}</p>
        {!large && <p className="min-h-4 text-xs text-muted-foreground">{label === "Carbs" ? "Total carbs" : <span aria-hidden="true">&nbsp;</span>}</p>}
        <p className="mt-1 break-words tabular-nums leading-tight">
          <span className={!available ? "text-xs font-semibold sm:text-sm" : large ? "font-display text-4xl font-bold" : "font-display text-2xl font-bold"}>{available ? format(consumed) : "Unavailable"}</span>
          <span className="block text-sm text-muted-foreground sm:inline">{available ? ` ${unit} consumed` : ""}</span>
        </p>
        <p className="mt-1 break-words text-sm text-muted-foreground">/ {target === null ? "Unset" : `${format(target)} ${unit}`} daily target</p>
      </div>
      <p className={large ? "max-w-32 text-right text-sm font-medium" : "mt-auto min-h-10 break-words text-xs font-medium"}>{status}</p>
    </div>
    {result.progress === null
      ? <div className="mt-4 h-2 w-full rounded-full bg-diary-track" aria-hidden="true" />
      : <progress className={`diary-progress ${color} mt-4`} value={result.progress} max={100} aria-label={`${label} daily target progress`} aria-valuetext={`${available ? `${format(consumed)} ${unit} consumed; ` : ""}${status}; daily target ${target === null ? "unset" : `${format(target)} ${unit}`}`} />}
  </div>;
}

export function DiaryTotals({ values, targets }: { values: Nutrients; targets: Nutrients | null }) {
  return <section aria-label="Daily totals" className="space-y-3">
    <div className="rounded-lg border border-diary-track bg-diary-surface p-5 text-diary-foreground">
      <NutrientTotal label="Calories" unit="kcal" consumed={values.calories} target={targets?.calories ?? null} color="diary-progress-calories" large />
    </div>
    <div className="grid grid-cols-3 gap-3 rounded-lg border border-diary-track bg-diary-surface p-4 text-diary-foreground sm:gap-6 sm:p-5">
      {macros.map(macro => <NutrientTotal key={macro.key} label={macro.label} unit="g" consumed={values[macro.key]} target={targets?.[macro.key] ?? null} color={macro.color} />)}
    </div>
  </section>;
}