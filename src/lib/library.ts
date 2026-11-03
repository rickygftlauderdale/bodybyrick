import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
export type Exercise = Tables<"exercises">;
export const libraryQuery = queryOptions({
  queryKey: ["exercise-library"],
  queryFn: async () => {
    const [exercises, alternates] = await Promise.all([
      supabase.from("exercises").select("*").order("created_at", { ascending: false }),
      supabase.from("exercise_alternates").select("*"),
    ]);
    if (exercises.error) throw exercises.error;
    if (alternates.error) throw alternates.error;
    return { exercises: exercises.data, alternates: alternates.data };
  },
});