import { createFileRoute } from "@tanstack/react-router";
async function handle(request:Request) {
 const {assistantWorkoutTemplates}=await import("@/lib/assistant-templates.server");
 const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
 return assistantWorkoutTemplates(request,supabaseAdmin);
}
export const Route=createFileRoute("/api/public/workout_templates/")({server:{handlers:{GET:({request})=>handle(request),POST:({request})=>handle(request)}}});