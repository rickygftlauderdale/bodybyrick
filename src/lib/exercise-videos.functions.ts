import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { VIDEO_LIMIT, VIDEO_TYPES } from "@/lib/exercise-media";

// Bucket configuration is privileged; uploads themselves still use the browser
// client and owner-scoped storage policies.
export const prepareExerciseVideoUpload = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: coach, error } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "coach" });
    if (error || !coach) throw new Error("Only Coach Rick can upload exercise videos.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const result = await supabaseAdmin.storage.updateBucket("exercise-videos", {
      public: false, fileSizeLimit: VIDEO_LIMIT, allowedMimeTypes: VIDEO_TYPES,
    });
    if (result.error) throw new Error("Couldn't prepare video uploads. Please try again.");
    return { ok: true };
  });