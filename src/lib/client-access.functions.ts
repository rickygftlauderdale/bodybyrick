import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Load-time safety net, scoped to self or the authenticated coach's own clients. */
export const checkClientRemovals = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: coach, error } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "coach" });
    if (error) throw error;
    const { finalizeDueRemovals } = await import("./client-removal.server");
    await finalizeDueRemovals(coach ? { coachId: context.userId } : { clientId: context.userId });
    return { ok: true };
  });