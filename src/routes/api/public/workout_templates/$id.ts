import { createFileRoute } from "@tanstack/react-router";
export const Route=createFileRoute("/api/public/workout_templates/$id")({server:{handlers:{GET:async({request,params})=>{
 const {assistantWorkoutTemplates}=await import("@/lib/assistant-templates.server");
 const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
 return assistantWorkoutTemplates(request,supabaseAdmin,params.id);
}}}});