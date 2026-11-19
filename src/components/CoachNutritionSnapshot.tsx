import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { todayISO, fmtDate } from "@/lib/me";
import { nutritionSnapshot } from "@/lib/coach-dashboard";
import { nutrients } from "@/lib/food-diary";

export function CoachNutritionSnapshot({ clientId }: { clientId: string }) {
  const today = todayISO();
  const query = useQuery({ queryKey: ["coach-nutrition-snapshot", clientId, today], refetchOnMount: "always", refetchInterval: 30_000, queryFn: async () => {
    const [entries, last, targets] = await Promise.all([
      supabase.from("food_diary_entries").select("diary_date,calories,protein,carbs,fat").eq("client_id", clientId).eq("diary_date", today),
      supabase.from("food_diary_entries").select("diary_date").eq("client_id", clientId).order("diary_date", { ascending: false }).limit(1),
      supabase.from("food_diary_targets").select("calories,protein,carbs,fat").eq("client_id", clientId).maybeSingle(),
    ]);
    if (entries.error || last.error || targets.error) throw new Error("Could not load nutrition snapshot.");
    return { ...nutritionSnapshot(entries.data ?? [], targets.data, today), lastLog: last.data?.[0]?.diary_date ?? null, targets: targets.data };
  } });
  if (query.isLoading) return <p role="status" className="mb-3 text-sm text-muted-foreground">Loading nutrition…</p>;
  if (query.error) return <p role="alert" className="mb-3 text-sm text-destructive">{query.error.message}</p>;
  const data = query.data;
  if (!data) return null;
  const show = (n: number | null | undefined) => n == null ? "Unavailable" : Number(n.toFixed(1));
  return <div className="mb-3 text-sm"><p>{data.targetsSet ? "Targets set" : "Targets not set"} · {data.lastLog ? `Last diary ${fmtDate(data.lastLog)}` : "No diary yet"}</p>
    {!data.loggedToday ? <p className="text-muted-foreground">No food logged today.</p> : data.targetsSet ? <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1">{nutrients.map(n => <span key={n}>{n === "carbs" ? "Total carbs" : n === "calories" ? "Calories" : n === "protein" ? "Protein" : "Fat"}: {show(data.values[n])} / {data.targets?.[n] == null ? "Unset" : show(data.targets[n])} {n === "calories" ? "kcal" : "g"}</span>)}</p> : <p className="text-muted-foreground">Food logged today · daily targets unset.</p>}
  </div>;
}